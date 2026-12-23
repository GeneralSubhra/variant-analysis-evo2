"""Reproducible Evo2 benchmark on ClinVar single-nucleotide variants.

    python benchmark.py build     freeze a labelled variant manifest from ClinVar (no GPU)
    python benchmark.py run       score the manifest with the Evo2 endpoint (GPU cost, resumable)
    python benchmark.py report    write metrics.json and report.md from manifest + scores

The manifest is committed, so `run` and `report` always see the same variants.
`report` is a pure function of the manifest and the scores file.
"""
import argparse
import csv
import hashlib
import json
import os
import random
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

HERE = Path(__file__).parent
DATA = HERE / "benchmarks"
EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"

# BRCA1 is the gene the deployed threshold was calibrated on; the others are held out.
CALIBRATION_GENE = "BRCA1"
DEFAULT_GENES = ["BRCA1", "BRCA2", "TP53", "CFTR", "MLH1", "PTEN"]

# label -> (ClinVar search properties, accepted germline classifications)
LABELS = {
    1: ("clinsig_pathogenic[prop] OR clinsig_likely_pathogenic[prop]",
        {"Pathogenic", "Likely pathogenic", "Pathogenic/Likely pathogenic"}),
    0: ("clinsig_benign[prop] OR clinsig_likely_benign[prop]",
        {"Benign", "Likely benign", "Benign/Likely benign"}),
}
# Two stars and above: single-submitter and conflicting records are left out.
REVIEW_STATUSES = {
    "criteria provided, multiple submitters, no conflicts",
    "reviewed by expert panel",
    "practice guideline",
}
FIELDS = ["clinvar_id", "gene", "chromosome", "position", "reference", "alternative",
          "label", "classification", "review_status", "consequence"]


def paths(name: str) -> dict:
    return {k: DATA / f"{name}.{ext}" for k, ext in [
        ("manifest", "csv"), ("meta", "meta.json"), ("scores", "scores.jsonl"),
        ("metrics", "metrics.json"), ("report", "report.md"), ("chart", "auroc.svg")]}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


# ---------------------------------------------------------------- build

def _eutils(endpoint: str, **params) -> dict:
    """Call an NCBI E-utilities ClinVar endpoint, retrying on 429 and 5xx."""
    # NCBI allows 3 requests/second without an API key.
    for attempt in range(4):
        time.sleep(0.4 * (attempt + 1))
        r = requests.get(f"{EUTILS}/{endpoint}.fcgi", params={"db": "clinvar", "retmode": "json", **params}, timeout=60)
        if r.status_code != 429 and r.status_code < 500:
            r.raise_for_status()
            return r.json()
    r.raise_for_status()
    raise RuntimeError(f"NCBI {endpoint} kept failing")


def _to_row(uid: str, rec: dict, gene: str, label: int) -> dict | None:
    """One manifest row, or None when the record is not a clean, well-reviewed SNV of this gene."""
    germline = rec.get("germline_classification") or {}
    variation = (rec.get("variation_set") or [{}])[0]
    loc = next((l for l in variation.get("variation_loc", []) if l.get("assembly_name") == "GRCh38"), None)
    # canonical_spdi "NC_000017.11:43106486:A:C": 0-based position, alleles on the forward strand.
    spdi = (variation.get("canonical_spdi") or "").split(":")
    if (germline.get("description") not in LABELS[label][1]
            or germline.get("review_status") not in REVIEW_STATUSES
            or gene not in [g.get("symbol") for g in rec.get("genes", [])]
            or loc is None or len(spdi) != 4
            or spdi[2] not in list("ACGT") or spdi[3] not in list("ACGT")
            or str(int(spdi[1]) + 1) != loc.get("start")):
        return None
    return {
        "clinvar_id": uid,
        "gene": gene,
        "chromosome": "chrM" if loc["chr"] == "MT" else f"chr{loc['chr']}",
        "position": int(loc["start"]),
        "reference": spdi[2],
        "alternative": spdi[3],
        "label": label,
        "classification": germline["description"],
        "review_status": germline["review_status"],
        "consequence": (rec.get("molecular_consequence_list") or ["unknown"])[0],
    }


def build(args) -> None:
    """Sample ClinVar SNVs per gene and class and freeze them as the benchmark manifest."""
    p = paths(args.name)
    if p["manifest"].exists() and not args.force:
        raise SystemExit(f"{p['manifest']} exists. A frozen manifest is the point; use a new --name, or --force.")
    rows, seen = [], set()
    for gene in args.genes:
        for label, (props, _) in LABELS.items():
            term = f'{gene}[gene] AND "single nucleotide variant"[Type of variation] AND ({props})'
            ids = sorted(_eutils("esearch", term=term, retmax=10000)["esearchresult"]["idlist"], key=int)
            random.Random(f"{args.seed}:{gene}:{label}").shuffle(ids)
            picked = []
            for i in range(0, len(ids), 100):
                result = _eutils("esummary", id=",".join(ids[i:i + 100]))["result"]
                for uid in ids[i:i + 100]:
                    row = _to_row(uid, result.get(uid, {}), gene, label)
                    if row and uid not in seen and len(picked) < args.per_class:
                        seen.add(uid)
                        picked.append(row)
                if len(picked) == args.per_class:
                    break
            print(f"{gene} label={label}: {len(picked)} of {len(ids)} candidates")
            rows += picked
    rows.sort(key=lambda r: (r["gene"], r["position"], r["alternative"]))

    DATA.mkdir(exist_ok=True)
    with p["manifest"].open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    p["meta"].write_text(json.dumps({
        "name": args.name,
        "created_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "NCBI ClinVar via E-utilities (esearch + esummary)",
        "genome": "hg38",
        "genes": args.genes,
        "per_class_per_gene": args.per_class,
        "seed": args.seed,
        "positive_label": sorted(LABELS[1][1]),
        "negative_label": sorted(LABELS[0][1]),
        "review_statuses": sorted(REVIEW_STATUSES),
        "variants": len(rows),
        "positives": sum(r["label"] for r in rows),
        "sha256": sha256(p["manifest"]),
    }, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(rows)} variants to {p['manifest']}")


# ---------------------------------------------------------------- run

def load_manifest(name: str) -> list[dict]:
    with paths(name)["manifest"].open(newline="", encoding="utf-8") as f:
        return [{**r, "position": int(r["position"]), "label": int(r["label"])} for r in csv.DictReader(f)]


def load_scores(name: str) -> dict:
    path = paths(name)["scores"]
    if not path.exists():
        return {}
    return {s["clinvar_id"]: s for s in map(json.loads, path.read_text(encoding="utf-8").splitlines())}


def _endpoint(arg: str | None) -> str:
    """Resolve the Evo2 URL from --endpoint, the environment or backend/.env."""
    url = arg or os.environ.get("EVO2_ENDPOINT")
    env = HERE / ".env"
    if not url and env.exists():  # same variable the agent service reads
        for line in env.read_text(encoding="utf-8").splitlines():
            if line.startswith("EVO2_ENDPOINT="):
                url = line.split("=", 1)[1].strip().strip("\"'")
    if not url:
        raise SystemExit("Set EVO2_ENDPOINT (or pass --endpoint) to the deployed Evo2 URL.")
    return url


def run(args) -> None:
    """Score every manifest variant that has no score yet, appending results as they arrive."""
    url = _endpoint(args.endpoint)
    done = load_scores(args.name)
    todo = [v for v in load_manifest(args.name) if v["clinvar_id"] not in done][:args.limit]
    print(f"{len(done)} already scored, scoring {len(todo)} now")
    # ponytail: one request at a time. The endpoint allows 3 containers; add a thread pool if runtime matters.
    with paths(args.name)["scores"].open("a", encoding="utf-8") as out:
        for i, v in enumerate(todo, 1):
            started = time.perf_counter()
            try:
                r = requests.post(url, timeout=900, json={
                    "variant_position": v["position"], "alternative": v["alternative"],
                    "genome": "hg38", "chromosome": v["chromosome"]})
                r.raise_for_status()
                result = r.json()
                if result["reference"] != v["reference"]:
                    raise ValueError(f"reference is {result['reference']}, manifest says {v['reference']}")
            except Exception as e:  # not written, so the next run retries it
                print(f"[{i}/{len(todo)}] {v['clinvar_id']} failed: {type(e).__name__}: {str(e)[:200]}")
                continue
            out.write(json.dumps({
                "clinvar_id": v["clinvar_id"],
                "delta_score": result["delta_score"],
                "prediction": result["prediction"],
                "classification_confidence": result["classification_confidence"],
                "latency_s": round(time.perf_counter() - started, 3),
                "scored_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }) + "\n")
            out.flush()
            print(f"[{i}/{len(todo)}] {v['gene']} {v['chromosome']}:{v['position']} {v['reference']}>{v['alternative']} "
                  f"delta={result['delta_score']:+.6f} {result['prediction']}")


# ---------------------------------------------------------------- metrics

def auroc(labels: list[int], scores: list[float]) -> float | None:
    """Area under the ROC curve from average ranks (ties count half). None with one class."""
    n, n_pos = len(labels), sum(labels)
    if n_pos in (0, n):
        return None
    order = sorted(range(n), key=scores.__getitem__)
    rank_sum, i = 0.0, 0
    while i < n:
        j = i
        while j + 1 < n and scores[order[j + 1]] == scores[order[i]]:
            j += 1
        rank_sum += sum(labels[order[k]] for k in range(i, j + 1)) * ((i + j) / 2 + 1)
        i = j + 1
    return (rank_sum - n_pos * (n_pos + 1) / 2) / (n_pos * (n - n_pos))


def average_precision(labels: list[int], scores: list[float]) -> float | None:
    """Area under the precision-recall curve, stepwise over distinct scores (as scikit-learn)."""
    n_pos = sum(labels)
    if n_pos == 0:
        return None
    pairs = sorted(zip(scores, labels), reverse=True)
    ap, tp, prev_recall, i = 0.0, 0, 0.0, 0
    while i < len(pairs):
        j = i
        while j < len(pairs) and pairs[j][0] == pairs[i][0]:
            tp += pairs[j][1]
            j += 1
        ap += (tp / n_pos - prev_recall) * tp / j
        prev_recall, i = tp / n_pos, j
    return ap


def bootstrap_ci(metric, labels, scores, resamples=1000, seed=0) -> list[float] | None:
    """95% bootstrap confidence interval for a metric, or None when too few resamples are valid."""
    rng, n, values = random.Random(seed), len(labels), []
    for _ in range(resamples):
        idx = [rng.randrange(n) for _ in range(n)]
        value = metric([labels[i] for i in idx], [scores[i] for i in idx])
        if value is not None:
            values.append(value)
    if len(values) < resamples / 2:
        return None
    values.sort()
    return [round(values[int(0.025 * len(values))], 4), round(values[int(0.975 * len(values)) - 1], 4)]


def summarize(rows: list[dict], ci: bool = False) -> dict:
    """rows carry label (1 = pathogenic), delta_score and prediction."""
    labels = [r["label"] for r in rows]
    scores = [-r["delta_score"] for r in rows]  # a more negative delta is more pathogenic
    calls = [int("pathogenic" in r["prediction"].lower()) for r in rows]
    tp = sum(c and l for c, l in zip(calls, labels))
    fp = sum(c and not l for c, l in zip(calls, labels))
    fn = sum(l and not c for c, l in zip(calls, labels))
    tn = len(rows) - tp - fp - fn
    ratio = lambda a, b: round(a / b, 4) if b else None
    rounded = lambda x: None if x is None else round(x, 4)
    out = {
        "n": len(rows), "positives": sum(labels), "negatives": len(rows) - sum(labels),
        "auroc": rounded(auroc(labels, scores)),
        "auprc": rounded(average_precision(labels, scores)),
        "accuracy": ratio(tp + tn, len(rows)),
        "precision": ratio(tp, tp + fp), "recall": ratio(tp, tp + fn), "specificity": ratio(tn, tn + fp),
        "f1": ratio(2 * tp, 2 * tp + fp + fn),
        "confusion": {"tp": tp, "fp": fp, "tn": tn, "fn": fn},
    }
    if ci:
        out["auroc_ci95"] = bootstrap_ci(auroc, labels, scores)
        out["auprc_ci95"] = bootstrap_ci(average_precision, labels, scores)
    return out


# ---------------------------------------------------------------- report

def _table(groups: dict) -> str:
    cols = ["n", "positives", "auroc", "auprc", "accuracy", "precision", "recall", "specificity", "f1"]
    fmt = lambda v: "n/a" if v is None else str(v)
    lines = ["| Group | " + " | ".join(cols) + " |", "|---|" + "---:|" * len(cols)]
    lines += [f"| {name} | " + " | ".join(fmt(m[c]) for c in cols) + " |" for name, m in groups.items()]
    return "\n".join(lines)


def report(args) -> None:
    """Compute the benchmark metrics from the scores and write the report."""
    p = paths(args.name)
    meta = json.loads(p["meta"].read_text(encoding="utf-8"))
    if sha256(p["manifest"]) != meta["sha256"]:
        raise SystemExit("The manifest no longer matches the sha256 in its meta file. Rebuild under a new --name.")
    scores = load_scores(args.name)
    manifest = load_manifest(args.name)
    rows = [{**v, **scores[v["clinvar_id"]]} for v in manifest if v["clinvar_id"] in scores]
    if not rows:
        raise SystemExit("No scores yet. Run `python benchmark.py run` first.")

    def by(key, ci=False) -> dict:
        return {k: summarize([r for r in rows if key(r) == k], ci) for k in sorted({key(r) for r in rows})}

    for r in rows:
        r["correct"] = ("pathogenic" in r["prediction"].lower()) == bool(r["label"])
    bins = {}
    for lo in (0.0, 0.2, 0.4, 0.6, 0.8):
        members = [r for r in rows if lo <= min(r["classification_confidence"], 0.9999) < lo + 0.2]
        bins[f"{lo:.1f}-{lo + 0.2:.1f}"] = {
            "n": len(members), "call_accuracy": round(sum(r["correct"] for r in members) / len(members), 4) if members else None}
    latencies = sorted(r["latency_s"] for r in rows)
    wrong = sorted((r for r in rows if not r["correct"]), key=lambda r: -r["classification_confidence"])[:10]

    metrics = {
        "benchmark": args.name,
        "manifest_sha256": meta["sha256"],
        "manifest_created_utc": meta["created_utc"],
        "genome": meta["genome"],
        # Not reported by the endpoint: these are the values in backend/main.py.
        "model": "evo2_7b", "window_bp": 8192, "gpu": "H100 (Modal)",
        "scored_utc": [min(r["scored_utc"] for r in rows), max(r["scored_utc"] for r in rows)],
        "variants_in_manifest": len(manifest),
        "variants_scored": len(rows),
        "overall": summarize(rows, ci=True),
        "calibration_gene_vs_held_out": by(lambda r: f"{CALIBRATION_GENE} (threshold fitted here)" if r["gene"] == CALIBRATION_GENE else "held-out genes", ci=True),
        "by_gene": by(lambda r: r["gene"], ci=True),
        # Same consequence class on both sides, so the model cannot lean on nonsense-vs-synonymous.
        "held_out_missense": summarize([r for r in rows if r["gene"] != CALIBRATION_GENE and r["consequence"] == "missense variant"], ci=True),
        "by_consequence": by(lambda r: r["consequence"]),
        "confidence_bins": bins,
        "latency_s": {
            "median": round(statistics.median(latencies), 3),
            "p95": latencies[int(0.95 * (len(latencies) - 1))],
            "max": latencies[-1],
            "total": round(sum(latencies), 1),
        },
        "most_confident_errors": [{k: r[k] for k in ("clinvar_id", "gene", "chromosome", "position", "reference", "alternative",
                                                     "classification", "consequence", "prediction", "delta_score",
                                                     "classification_confidence")} for r in wrong],
    }
    p["metrics"].write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")
    chart(metrics, p["chart"])

    o, lat = metrics["overall"], metrics["latency_s"]
    md = f"""# Evo2 benchmark: {args.name}

Evo2 (`evo2_7b`, {metrics['window_bp']} bp window) scored against ClinVar germline classifications.
Positive = pathogenic or likely pathogenic, negative = benign or likely benign, review status of two stars or more.
ClinVar is an evidence database, not ground truth. Research use only; no clinical performance claim.

- Manifest: `{p['manifest'].name}`, sha256 `{meta['sha256'][:16]}…`, built {meta['created_utc']} ({meta['genome']})
- Scored: {len(rows)} of {len(manifest)} variants, {metrics['scored_utc'][0]} to {metrics['scored_utc'][1]}
- AUROC {o['auroc']} (95% CI {o['auroc_ci95']}), AUPRC {o['auprc']} (95% CI {o['auprc_ci95']})

The pathogenic/benign call uses the deployed threshold, which was fitted on BRCA1 only.
AUROC and AUPRC do not depend on it.

![AUROC per gene]({p['chart'].name})

## Overall and held-out

{_table({'All variants': o, **metrics['calibration_gene_vs_held_out']})}

## By gene

{_table(metrics['by_gene'])}

## By molecular consequence

Pathogenic and benign SNVs differ in consequence mix (nonsense and splice against synonymous and intronic),
which makes the overall task easier than it looks. The missense row is the harder comparison.

{_table(metrics['by_consequence'])}

## Is the confidence value informative?

Share of pathogenic/benign calls that match ClinVar, by the confidence the app displays.

| Confidence | n | Calls correct |
|---|---:|---:|
""" + "\n".join(f"| {k} | {b['n']} | {'n/a' if b['call_accuracy'] is None else b['call_accuracy']} |" for k, b in bins.items()) + f"""

## Latency per variant (endpoint round trip)

Median {lat['median']} s, p95 {lat['p95']} s, max {lat['max']} s (includes any cold start), total {lat['total']} s.

## Most confident errors

| ClinVar | Gene | Variant | ClinVar class | Consequence | Evo2 call | Delta | Confidence |
|---|---|---|---|---|---|---:|---:|
""" + "\n".join(
        f"| [{r['clinvar_id']}](https://www.ncbi.nlm.nih.gov/clinvar/variation/{r['clinvar_id']}) | {r['gene']} | "
        f"{r['chromosome']}:{r['position']} {r['reference']}>{r['alternative']} | {r['classification']} | {r['consequence']} | "
        f"{r['prediction']} | {r['delta_score']:.6f} | {r['classification_confidence']:.2f} |" for r in wrong) + "\n"
    p["report"].write_text(md, encoding="utf-8")
    print(f"Wrote {p['metrics']}, {p['report']} and {p['chart']}")
    print(f"AUROC {o['auroc']}  AUPRC {o['auprc']}  accuracy {o['accuracy']}  (n={o['n']})")


def chart(metrics: dict, path: Path) -> None:
    """AUROC per gene with its 95% interval, as a dependency-free SVG (light and dark)."""
    held_out = metrics["calibration_gene_vs_held_out"]["held-out genes"]
    genes = {g: m for g, m in metrics["by_gene"].items() if g != CALIBRATION_GENE}
    rows = [("Held-out genes, pooled", held_out, "accent", 0)]
    rows += [(g, m, "accent", 0) for g, m in genes.items()]
    rows += [("Held-out, missense only", metrics["held_out_missense"], "accent", 14)]
    if CALIBRATION_GENE in metrics["by_gene"]:
        rows += [(f"{CALIBRATION_GENE} (threshold fitted here)", metrics["by_gene"][CALIBRATION_GENE], "muted", 14)]
    rows = [r for r in rows if r[1]["auroc"] is not None]
    if held_out["auroc"] is None:
        return  # not enough scored variants yet to draw anything

    width, x0, x1, top, row_h = 720, 300, 630, 92, 34
    lows = [(m.get("auroc_ci95") or [m["auroc"]])[0] for _, m, _, _ in rows]
    lo = min(0.5, int(min(lows) * 10) / 10)  # the axis always reaches chance
    x = lambda v: round(x0 + (v - lo) / (1 - lo) * (x1 - x0), 1)

    body, y = [], top
    for label, m, tone, gap in rows:
        y += gap
        cy = y + row_h / 2
        ci = m.get("auroc_ci95")
        tip = (f"{label}: AUROC {m['auroc']}" + (f" (95% interval {ci[0]} to {ci[1]})" if ci else "")
               + f", {m['positives']} pathogenic and {m['negatives']} benign variants")
        body.append(
            f'<g><title>{tip}</title><rect x="0" y="{y}" width="{width}" height="{row_h}" fill="transparent"/>'
            f'<text class="ink" x="24" y="{cy + 4.5}" font-size="13">{label}</text>'
            f'<text class="ink2" x="{x0 - 18}" y="{cy + 4.5}" font-size="12" text-anchor="end">n = {m["n"]}</text>'
            + (f'<line class="{tone}-stroke" x1="{x(ci[0])}" x2="{x(ci[1])}" y1="{cy}" y2="{cy}" stroke-width="2" stroke-linecap="round"/>' if ci else "")
            + f'<circle class="{tone}-fill" cx="{x(m["auroc"])}" cy="{cy}" r="5" stroke="var(--surface)" stroke-width="2"/>'
            f'<text class="ink num" x="{x1 + 16}" y="{cy + 4.5}" font-size="13" font-weight="600">{m["auroc"]:.3f}</text></g>')
        y += row_h
    bottom = y + 6
    ticks = [round(lo + i / 10, 1) for i in range(round((1 - lo) * 10) + 1)]
    grid = "".join(f'<line class="grid" x1="{x(t)}" x2="{x(t)}" y1="{top - 6}" y2="{bottom}"/>'
                   f'<text class="ink2 num" x="{x(t)}" y="{bottom + 16}" font-size="11" text-anchor="middle">{t:.1f}</text>' for t in ticks)
    height = bottom + 128
    path.write_text(f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img" aria-labelledby="t d">
<title id="t">Evo2 AUROC against ClinVar labels, per gene</title>
<desc id="d">{"; ".join(f"{label}: {m['auroc']}" for label, m, _, _ in rows)}. Chance is 0.5.</desc>
<style>
svg {{ --surface:#ffffff; --ink:#191919; --ink2:#666666; --grid:#e7e7e7; --accent:#257de0; --muted:#8a8a8a;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }}
@media (prefers-color-scheme: dark) {{
  svg {{ --surface:#191919; --ink:#efefef; --ink2:#9c9c9c; --grid:#303030; --accent:#338ced; --muted:#7a7a7a; }}
}}
.ink {{ fill: var(--ink); }} .ink2 {{ fill: var(--ink2); }} .num {{ font-variant-numeric: tabular-nums; }}
.grid {{ stroke: var(--grid); stroke-width: 1; }}
.accent-fill {{ fill: var(--accent); }} .accent-stroke {{ stroke: var(--accent); }}
.muted-fill {{ fill: var(--muted); }} .muted-stroke {{ stroke: var(--muted); }}
</style>
<rect width="{width}" height="{height}" rx="8" fill="var(--surface)"/>
<text class="ink" x="24" y="38" font-size="17" font-weight="600">Evo2 reaches AUROC {held_out['auroc']:.2f} on {len(genes)} genes it was not tuned on</text>
<text class="ink2" x="24" y="60" font-size="12.5">Pathogenic against benign ClinVar single-nucleotide variants: {held_out['n']} held out, {metrics['variants_scored']} in total</text>
{grid}
<line x1="{x(0.5)}" x2="{x(0.5)}" y1="{top - 6}" y2="{bottom}" stroke="var(--ink2)" stroke-width="1.5" stroke-dasharray="6 4"/>
<text class="ink2" x="{x(0.5) + 6}" y="{top - 10}" font-size="11">chance, 0.5</text>
{"".join(body)}
<text class="ink2" x="{(x0 + x1) / 2}" y="{bottom + 38}" font-size="12" text-anchor="middle">AUROC (1.0 = every pathogenic variant ranked above every benign one)</text>
<text class="ink2" x="24" y="{bottom + 64}" font-size="11">Most pathogenic variants here are nonsense or splice, and most benign ones synonymous or intronic.</text>
<text class="ink2" x="24" y="{bottom + 80}" font-size="11">The missense row compares like with like: it is the harder test, and its interval is wide.</text>
<text class="ink2" x="24" y="{bottom + 96}" font-size="11">Dots: AUROC. Lines: 95% bootstrap interval. Labels: ClinVar germline classification, review status of two stars or more.</text>
<text class="ink2" x="24" y="{bottom + 112}" font-size="11">Model evo2_7b, {metrics['window_bp']:,} bp window, no training on these labels. Manifest {metrics['benchmark']}, sha256 {metrics['manifest_sha256'][:12]}.</text>
</svg>
""", encoding="utf-8")


def main(argv=None) -> None:
    """Command-line entry point: build, run or report."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["build", "run", "report"])
    parser.add_argument("--name", default="clinvar_snv_v1", help="benchmark name (file prefix in benchmarks/)")
    parser.add_argument("--genes", nargs="+", default=DEFAULT_GENES, help="build: gene symbols")
    parser.add_argument("--per-class", type=int, default=25, help="build: variants per gene and class")
    parser.add_argument("--seed", type=int, default=0, help="build: sampling seed")
    parser.add_argument("--force", action="store_true", help="build: overwrite an existing manifest")
    parser.add_argument("--endpoint", help="run: Evo2 URL (default: EVO2_ENDPOINT)")
    parser.add_argument("--limit", type=int, help="run: score at most this many variants")
    args = parser.parse_args(argv)
    {"build": build, "run": run, "report": report}[args.command](args)


if __name__ == "__main__":
    main()
