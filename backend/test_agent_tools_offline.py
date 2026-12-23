"""Offline unit tests for the variant agent tools.

These tests mock every HTTP call, so they run without network access,
API keys, or a GPU. They complement test_variant_agent.py, which calls
the live Ensembl, ClinVar and AlphaFold services.

Run with:  python -m pytest test_agent_tools_offline.py -q
"""

import os
import sys
import types
import unittest
from unittest.mock import patch

import requests

# agent.py builds a google-adk Agent at import time. Stub it so these
# tests only need `requests`, not the full ADK stack.
if "google.adk.agents" not in sys.modules:
    try:
        import google.adk.agents  # noqa: F401
    except ImportError:
        google = types.ModuleType("google")
        adk = types.ModuleType("google.adk")
        agents = types.ModuleType("google.adk.agents")

        class _Agent:
            def __init__(self, **kwargs):
                self.__dict__.update(kwargs)

        agents.Agent = _Agent
        google.adk = adk
        adk.agents = agents
        sys.modules.setdefault("google", google)
        sys.modules["google.adk"] = adk
        sys.modules["google.adk.agents"] = agents

from variant_agent import agent  # noqa: E402


class FakeResponse:
    """Minimal stand-in for requests.Response."""
    def __init__(self, payload, status_code=200):
        self._payload = payload
        self.status_code = status_code
        self.ok = status_code < 400

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload

    def raise_for_status(self):
        if not self.ok:
            raise requests.HTTPError(f"HTTP {self.status_code}")


class TestScoreVariantEvo2(unittest.TestCase):
    """score_variant_evo2: error handling and pass-through of the endpoint's result."""
    def test_missing_endpoint_is_an_error_not_a_crash(self):
        with patch.dict(os.environ, {}, clear=True):
            result = agent.score_variant_evo2("chr17", 43106487, "C", "hg38")
        self.assertEqual(result, {"error": "Evo2 endpoint not configured"})

    def test_timeout_error_hides_endpoint_url(self):
        with patch.dict(os.environ, {"EVO2_ENDPOINT": "https://secret.example/run"}), \
                patch.object(agent.requests, "post", side_effect=requests.Timeout):
            result = agent.score_variant_evo2("chr17", 43106487, "C", "hg38")
        self.assertIn("timed out", result["error"])
        self.assertNotIn("secret.example", result["error"])

    def test_http_error_reports_status_and_detail(self):
        fake = FakeResponse({"detail": "bad variant"}, status_code=422)
        with patch.dict(os.environ, {"EVO2_ENDPOINT": "https://example/run"}), \
                patch.object(agent.requests, "post", return_value=fake):
            result = agent.score_variant_evo2("chr17", 43106487, "C", "hg38")
        self.assertIn("HTTP 422", result["error"])
        self.assertIn("bad variant", result["error"])

    def test_successful_score_is_returned_as_is(self):
        payload = {"reference": "A", "delta_score": -0.0092, "prediction": "pathogenic"}
        with patch.dict(os.environ, {"EVO2_ENDPOINT": "https://example/run"}), \
                patch.object(agent.requests, "post", return_value=FakeResponse(payload)):
            result = agent.score_variant_evo2("chr17", 43106487, "C", "hg38")
        self.assertEqual(result, payload)


class TestLookupClinvar(unittest.TestCase):
    """lookup_clinvar: result mapping and failures."""
    def test_no_records_returns_empty(self):
        fake = FakeResponse({"esearchresult": {"count": "0", "idlist": []}})
        with patch.object(agent.requests, "get", return_value=fake):
            result = agent.lookup_clinvar("chr17", 43106487, "hg38")
        self.assertEqual(result, {"count": 0, "variants": []})

    def test_records_are_mapped_to_report_fields(self):
        """ClinVar summary records are reduced to the fields the report uses."""
        search = FakeResponse({"esearchresult": {"count": "1", "idlist": ["17661"]}})
        summary = FakeResponse({"result": {"uids": ["17661"], "17661": {
            "title": "NM_007294.4(BRCA1):c.181T>G (p.Cys61Gly)",
            "germline_classification": {"description": "Pathogenic"},
            "obj_type": "single nucleotide variant",
        }}})
        with patch.object(agent.requests, "get", side_effect=[search, summary]):
            result = agent.lookup_clinvar("chr17", 43106487, "hg38")
        self.assertEqual(result["count"], 1)
        self.assertEqual(result["variants"][0]["classification"], "Pathogenic")
        self.assertEqual(result["variants"][0]["clinvar_id"], "17661")

    def test_network_failure_returns_error(self):
        with patch.object(agent.requests, "get", side_effect=requests.ConnectionError("down")):
            result = agent.lookup_clinvar("chr17", 43106487, "hg38")
        self.assertIn("ClinVar lookup failed", result["error"])


class TestMapVariantToProtein(unittest.TestCase):
    """map_variant_to_protein: input validation and VEP mapping."""
    def test_hg19_is_rejected_without_network(self):
        with patch.object(agent.requests, "get") as mock_get:
            result = agent.map_variant_to_protein("chr17", 43106487, "C", "hg19")
        self.assertIn("hg38 only", result["error"])
        mock_get.assert_not_called()

    def test_missense_variant_is_mapped(self):
        """A VEP missense consequence is mapped to gene, protein and residue."""
        body = [{
            "allele_string": "A/C",
            "most_severe_consequence": "missense_variant",
            "transcript_consequences": [{
                "canonical": 1,
                "gene_symbol": "BRCA1",
                "consequence_terms": ["missense_variant"],
                "transcript_id": "ENST00000357654",
                "protein_start": 61,
                "amino_acids": "C/G",
                "swissprot": ["P38398.2"],
            }],
        }]
        with patch.object(agent.requests, "get", return_value=FakeResponse(body)):
            result = agent.map_variant_to_protein("chr17", 43106487, "C", "hg38")
        self.assertEqual(result, {
            "gene_symbol": "BRCA1",
            "consequence": "missense_variant",
            "transcript_id": "ENST00000357654",
            "protein_position": 61,
            "ref_aa": "C",
            "alt_aa": "G",
            "uniprot": "P38398",
        })

    def test_reference_allele_is_an_error(self):
        body = {"error": "allele C matches reference allele"}
        with patch.object(agent.requests, "get", return_value=FakeResponse(body, status_code=400)):
            result = agent.map_variant_to_protein("chr17", 43106487, "A", "hg38")
        self.assertIn("reference base", result["error"])


class TestStructureEvidence(unittest.TestCase):
    """get_structure_evidence with mocked AlphaFold data."""
    def test_missing_alphafold_entry_is_an_error(self):
        with patch.object(agent, "_get_json", return_value=[]):
            result = agent.get_structure_evidence("P00000", 61, "C", "G")
        self.assertIn("No AlphaFold entry", result["error"])

    def test_plddt_and_alphamissense_are_combined(self):
        """pLDDT and AlphaMissense values for the residue come back in one result."""
        entry = {
            "uniprotAccession": "P38398",
            "entryId": "AF-P38398-F1",
            "pdbUrl": "https://example/AF-P38398-F1.pdb",
            "plddtDocUrl": "https://example/plddt.json",
            "amAnnotationsUrl": "https://example/am.csv",
            "globalMetricValue": 74.5,
        }
        conf = {"residueNumber": [60, 61, 62], "confidenceScore": [80.0, 87.56, 90.0]}
        csv_text = "protein_variant,am_pathogenicity,am_class\nC61G,0.9904,LPath\n"

        def fake_get_json(url):
            return [entry] if "prediction" in url else conf

        with patch.object(agent, "_get_json", side_effect=fake_get_json), \
                patch.object(agent, "_get_text", return_value=csv_text):
            result = agent.get_structure_evidence("P38398", 61, "C", "G")
        self.assertEqual(result["change"], "C61G")
        self.assertEqual(result["plddt"], 87.56)
        self.assertEqual(result["alphamissense_score"], 0.9904)
        self.assertEqual(result["alphamissense_class"], "LPath")


if __name__ == "__main__":
    unittest.main()
