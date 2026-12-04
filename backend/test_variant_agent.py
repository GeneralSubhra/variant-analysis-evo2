from fastapi.testclient import TestClient
from google.adk.models import BaseLlm, LlmResponse
from google.genai import types

from variant_agent import agent
from variant_agent.server import app

# Demo variant: BRCA1 c.181T>G p.Cys61Gly (RING domain), GRCh38 chr17:43106487 A>C.


def test_vep_intronic():
    r = agent.map_variant_to_protein("chr17", 43119628, "G", "hg38")
    assert r["gene_symbol"] == "BRCA1" and "intron_variant" in r["consequence"]
    assert r["protein_position"] is None and r["ref_aa"] is None and r["alt_aa"] is None


def test_vep_missense():
    r = agent.map_variant_to_protein("chr17", 43106487, "C", "hg38")
    assert r == {"gene_symbol": "BRCA1", "consequence": "missense_variant", "transcript_id": "ENST00000357654",
                 "protein_position": 61, "ref_aa": "C", "alt_aa": "G", "uniprot": "P38398"}


def test_vep_synonymous_and_reference_allele():
    r = agent.map_variant_to_protein("chr17", 43106485, "G", "hg38")
    assert r["consequence"] == "synonymous_variant" and r["protein_position"] == 61 and r["ref_aa"] == r["alt_aa"] == "C"
    assert "error" in agent.map_variant_to_protein("chr17", 43106485, "A", "hg38")


def test_structure_evidence():
    r = agent.get_structure_evidence("P38398", 61, "C", "G")
    assert r["residue"] == 61 and type(r["residue"]) is int and r["change"] == "C61G"
    assert r["entry_id"] == "AF-P38398-F1" and r["model_url"].endswith(".pdb")
    assert 0 < r["plddt"] <= 100 and r["alphamissense_class"] == "LPath" and r["alphamissense_score"] > 0.9


def test_endpoint_errors_hide_url(monkeypatch):
    monkeypatch.setenv("EVO2_ENDPOINT", "http://127.0.0.1:9/x")
    monkeypatch.setenv("CELLGEMMA_ENDPOINT", "http://127.0.0.1:9/x")
    for r in (agent.score_variant_evo2("chr17", 43106487, "C", "hg38"), agent.predict_knockdown_cellgemma("BRCA1")):
        assert "127.0.0.1" not in r["error"] and "http" not in r["error"]


class ScriptedLlm(BaseLlm):
    """Calls map_variant_to_protein once, then answers with fixed text (empty text if final == "")."""

    final: str = "Overall: scripted report."

    async def generate_content_async(self, llm_request, stream=False):
        answered = any(p.function_response for c in llm_request.contents for p in (c.parts or []))
        part = types.Part(text=self.final) if answered else types.Part(
            function_call=types.FunctionCall(name="map_variant_to_protein", args={
                "chromosome": "chr17", "position": 43119628, "alternative": "G", "genome": "hg38"}))
        yield LlmResponse(content=types.Content(role="model", parts=[part]))


def test_investigate_endpoint(monkeypatch):
    monkeypatch.setattr(agent.root_agent, "model", ScriptedLlm(model="scripted"))
    client = TestClient(app)
    res = client.post("/investigate", json={"chromosome": "chr17", "position": 43119628, "alternative": "G",
                                            "genome": "hg38"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["report"] == "Overall: scripted report."
    assert [s["tool"] for s in body["steps"]] == ["map_variant_to_protein"]
    assert body["steps"][0]["args"]["position"] == 43119628
    assert body["steps"][0]["result"]["gene_symbol"] == "BRCA1"

    bad = client.post("/investigate", json={"chromosome": "17", "position": -1, "alternative": "N"})
    assert bad.status_code == 422 and isinstance(bad.json()["detail"], str)
    bad = client.post("/investigate", json={"chromosome": "chr17", "position": 1, "alternative": "A", "genome": "hg18"})
    assert bad.status_code == 422 and isinstance(bad.json()["detail"], str)

    monkeypatch.setattr(agent.root_agent, "model", ScriptedLlm(model="scripted", final=""))
    empty = client.post("/investigate", json={"chromosome": "chr17", "position": 43119628, "alternative": "G"})
    assert empty.status_code == 502 and isinstance(empty.json()["detail"], str)
