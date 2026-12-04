import csv
import io
import os
from functools import lru_cache

import requests
from google.adk.agents import Agent

DEFAULT_MODEL = "gemini-3.8-flash"


def _post_modal(tool: str, url: str, payload: dict, timeout: int) -> dict:
    # Error strings go to Gemini, so they never include the Modal URL/host or the exception text.
    try:
        r = requests.post(url, json=payload, timeout=timeout)
    except requests.Timeout:
        return {"error": f"{tool} request timed out"}
    except requests.RequestException:
        return {"error": f"{tool} endpoint unreachable"}
    try:
        data = r.json()
    except ValueError:
        data = None
    if not r.ok:
        detail = data.get("detail") if isinstance(data, dict) else None
        suffix = f": {str(detail)[:200]}" if detail else ""
        return {"error": f"{tool} request failed (HTTP {r.status_code}){suffix}"}
    if not isinstance(data, dict):
        return {"error": f"{tool} returned an invalid response"}
    return data


def score_variant_evo2(chromosome: str, position: int, alternative: str, genome: str) -> dict:
    """Score a single-nucleotide variant with the Evo2 DNA language model.

    Args:
        chromosome: Chromosome name, e.g. "chr17".
        position: 1-based genomic position of the variant.
        alternative: Alternative base (A, C, G or T).
        genome: Genome assembly, e.g. "hg38".

    Returns:
        Evo2 result with reference, delta_score, prediction and classification_confidence, or {"error": ...}.
    """
    url = os.environ.get("EVO2_ENDPOINT")
    if not url:
        return {"error": "Evo2 endpoint not configured"}
    payload = {"variant_position": position, "alternative": alternative, "genome": genome, "chromosome": chromosome}
    return _post_modal("Evo2", url, payload, 600)


def lookup_clinvar(chromosome: str, position: int, genome: str) -> dict:
    """Look up ClinVar records located at exactly this genomic position.

    Args:
        chromosome: Chromosome name, e.g. "chr17".
        position: 1-based genomic position.
        genome: Genome assembly, "hg38" or "hg19".

    Returns:
        {"count": total records, "variants": up to 5 records with clinvar_id, title, classification, variation_type}, or {"error": ...}.
    """
    field = "chrpos37" if genome == "hg19" else "chrpos38"
    base = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"
    try:
        search = requests.get(f"{base}/esearch.fcgi", timeout=30, params={
            "db": "clinvar", "retmode": "json", "retmax": 5,
            "term": f"{chromosome.removeprefix('chr')}[chromosome] AND {position}:{position}[{field}]",
        })
        search.raise_for_status()
        result = search.json()["esearchresult"]
        ids = result["idlist"]
        if not ids:
            return {"count": 0, "variants": []}
        summary = requests.get(f"{base}/esummary.fcgi", timeout=30,
                               params={"db": "clinvar", "retmode": "json", "id": ",".join(ids)})
        summary.raise_for_status()
        data = summary.json()["result"]
        return {"count": int(result["count"]), "variants": [{
            "clinvar_id": uid,
            "title": data[uid].get("title"),
            "classification": (data[uid].get("germline_classification") or {}).get("description") or "Unknown",
            "variation_type": data[uid].get("obj_type") or "Unknown",
        } for uid in data["uids"]]}
    except Exception as e:
        return {"error": f"ClinVar lookup failed: {e}"}


def map_variant_to_protein(chromosome: str, position: int, alternative: str, genome: str) -> dict:
    """Map a variant to its gene and protein change on the canonical transcript using Ensembl VEP.

    Args:
        chromosome: Chromosome name, e.g. "chr17".
        position: 1-based genomic position.
        alternative: Alternative base (A, C, G or T).
        genome: Genome assembly; only "hg38" is supported.

    Returns:
        {"gene_symbol", "consequence", "transcript_id", "protein_position", "ref_aa", "alt_aa", "uniprot"};
        protein fields are null when the variant is not coding; for a synonymous variant ref_aa equals alt_aa.
        Or {"error": ...}.
    """
    # ponytail: hg38 only; https://grch37.rest.ensembl.org serves the same endpoint if hg19 is ever needed.
    if genome != "hg38":
        return {"error": "protein mapping supports hg38 only"}
    chrom = chromosome.removeprefix("chr")
    try:
        r = requests.get(
            f"https://rest.ensembl.org/vep/human/region/{chrom}:{position}-{position}:1/{alternative}",
            params={"content-type": "application/json", "uniprot": 1, "canonical": 1}, timeout=60)
        body = r.json()
        # VEP answers 400 {"error": "... matches reference ..."} when alt == ref; check allele_string too.
        if isinstance(body, dict) and "matches reference" in str(body.get("error")):
            return {"error": "alternative allele equals the reference base"}
        r.raise_for_status()
        hit = body[0]
        ref, _, alt = hit.get("allele_string", "").partition("/")
        if ref and ref == alt:
            return {"error": "alternative allele equals the reference base"}
        t = next((t for t in hit.get("transcript_consequences", []) if t.get("canonical") == 1), {})
        aa = t.get("amino_acids", "")
        # Synonymous variants report a single amino acid ("C") instead of "C/G".
        ref_aa, alt_aa = aa.split("/") if "/" in aa else (aa or None, aa or None)
        has_protein = t.get("protein_start") is not None and alt_aa is not None
        return {
            "gene_symbol": t.get("gene_symbol"),
            "consequence": ",".join(t["consequence_terms"]) if t else hit.get("most_severe_consequence"),
            "transcript_id": t.get("transcript_id"),
            "protein_position": t.get("protein_start") if has_protein else None,
            "ref_aa": ref_aa if has_protein else None,
            "alt_aa": alt_aa if has_protein else None,
            "uniprot": t["swissprot"][0].split(".")[0] if t.get("swissprot") else None,
        }
    except Exception as e:
        return {"error": f"Ensembl VEP lookup failed: {e}"}


@lru_cache(maxsize=32)
def _get_json(url: str):
    r = requests.get(url, timeout=60)
    r.raise_for_status()
    return r.json()


@lru_cache(maxsize=32)
def _get_text(url: str) -> str:
    r = requests.get(url, timeout=60)
    r.raise_for_status()
    return r.text


def get_structure_evidence(uniprot: str, protein_position: int, ref_aa: str, alt_aa: str) -> dict:
    """Get AlphaFold structure confidence and the AlphaMissense score for a missense change.

    Args:
        uniprot: UniProt accession without version, e.g. "P38398".
        protein_position: 1-based residue number of the change.
        ref_aa: Reference amino acid, one-letter code.
        alt_aa: Alternative amino acid, one-letter code.

    Returns:
        {"uniprot", "entry_id", "model_url", "residue" (int position), "change" (e.g. "C61G"), "plddt", "mean_plddt",
        "alphamissense_score", "alphamissense_class"}, or {"error": ...}.
        alphamissense_class codes: LPath = likely pathogenic, LBen = likely benign, Amb = ambiguous.
    """
    try:
        protein_position = int(protein_position)
        entries = _get_json(f"https://alphafold.ebi.ac.uk/api/prediction/{uniprot}")
        entry = next((e for e in entries if e.get("uniprotAccession") == uniprot), None)
        if entry is None:
            return {"error": f"No AlphaFold entry for {uniprot}"}
        conf = _get_json(entry["plddtDocUrl"])
        plddt = dict(zip(conf["residueNumber"], conf["confidenceScore"])).get(protein_position)
        am_score = am_class = None
        if entry.get("amAnnotationsUrl"):
            key = f"{ref_aa}{protein_position}{alt_aa}"
            row = next((row for row in csv.DictReader(io.StringIO(_get_text(entry["amAnnotationsUrl"])))
                        if row["protein_variant"] == key), None)
            if row:
                am_score, am_class = float(row["am_pathogenicity"]), row["am_class"]
        return {
            "uniprot": uniprot,
            "entry_id": entry["entryId"],
            "model_url": entry["pdbUrl"],
            "residue": protein_position,
            "change": f"{ref_aa}{protein_position}{alt_aa}",
            "plddt": plddt,
            "mean_plddt": entry.get("globalMetricValue"),
            "alphamissense_score": am_score,
            "alphamissense_class": am_class,
        }
    except Exception as e:
        return {"error": f"AlphaFold lookup failed: {e}"}


def predict_knockdown_cellgemma(target_gene: str, dataset: str = "k562") -> dict:
    """Predict the expression response to a CRISPR knockdown of a gene with CellGemma.

    Args:
        target_gene: Gene symbol to knock down, e.g. "BRCA1".
        dataset: Cell-line dataset: one of "hepg2", "jurkat", "k562", "rpe1", "vcc".

    Returns:
        {"dataset", "target_gene", "upregulated", "downregulated", "top_expression_changes"} (first 10 of each), or {"error": ...}.
    """
    url = os.environ.get("CELLGEMMA_ENDPOINT")
    if not url:
        return {"error": "CellGemma endpoint not configured"}
    data = _post_modal("CellGemma", url, {
        "perturbation_type": "knockdown", "dataset": dataset, "sample_index": 0, "target_gene": target_gene}, 900)
    if "error" in data:
        return data
    return {
        "dataset": data.get("dataset", dataset),
        "target_gene": target_gene,
        "upregulated": data.get("upregulated", [])[:10],
        "downregulated": data.get("downregulated", [])[:10],
        "top_expression_changes": data.get("top_expression_changes", [])[:10],
    }


INSTRUCTION = """You investigate one human DNA variant using tools.

For every variant, call map_variant_to_protein, lookup_clinvar and score_variant_evo2.
Call get_structure_evidence only when map_variant_to_protein returned a uniprot accession, a protein_position, and ref_aa and alt_aa that differ (equal means a synonymous variant: say so).
Call predict_knockdown_cellgemma for the mapped gene_symbol (if there is one). Describe its result as an approximation of complete loss of the gene, not of this specific variant.

Rules:
- Never state a number or classification that did not come from a tool result.
- Say plainly when a tool returned an error, or when the variant is non-coding.
- ClinVar records at the position may describe other alleles; say which one matches the requested change, if any.

Finish with a short plain-text report, no markdown, with these labelled sections in order:
Sequence (Evo2):
Clinical (ClinVar):
Protein (AlphaFold/AlphaMissense):
Cell (CellGemma):
Overall:
End with exactly this line: Research and education use only, not clinical advice."""

root_agent = Agent(
    name="variant_investigator",
    model=os.environ.get("GEMINI_MODEL", DEFAULT_MODEL),
    instruction=INSTRUCTION,
    tools=[score_variant_evo2, lookup_clinvar, map_variant_to_protein, get_structure_evidence,
           predict_knockdown_cellgemma],
)
