<div align="center">

# 🧬 GenomixAI

### From a DNA change to protein structure, in one report

An AI agent that investigates a single DNA variant with **Evo2**, **ClinVar**, **Ensembl VEP**, **AlphaFold** and **AlphaMissense**, then explains the evidence in plain language.

[![GitHub stars](https://img.shields.io/github/stars/GeneralSubhra/variant-analysis-evo2?style=social)](https://github.com/GeneralSubhra/variant-analysis-evo2/stargazers)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![Google ADK](https://img.shields.io/badge/Google%20ADK-Gemini-4285F4?logo=google&logoColor=white)
![Modal](https://img.shields.io/badge/GPU-Modal%20H100-7FEE64)

[How to use](#how-to-use) · [Features](#key-features) · [Architecture](#architecture) · [Getting started](#getting-started) · [Limitations](#limitations)

<a href="docs/demo.mp4"><img src="docs/demo.gif" alt="GenomixAI demo: searching BRCA1, investigating chr17:43106487 A>C and reading the agent report with the 3D protein structure" width="100%"></a>

<sub>Real run on BRCA1 <code>chr17:43106487 A&gt;C</code>.</sub>

</div>

> [!IMPORTANT]
> GenomixAI is a research prototype. It is **not a clinical diagnostic tool**, and its predictions must not be used for medical decisions.

## What it does

Interpreting a genomic variant means combining sequence context with biological and clinical evidence that lives in different tools and databases. GenomixAI puts that evidence in one place.

You enter one DNA variant. An agent built with **Google ADK** and **Gemini** then:

1. maps the variant to its gene and protein change (**Ensembl VEP**),
2. scores the DNA change with **Evo2**, a genomic language model running on a GPU,
3. retrieves the clinical classifications recorded at that position (**NCBI ClinVar**),
4. fetches the predicted protein structure and its confidence (**AlphaFold DB**) and the predicted effect of the amino-acid change (**AlphaMissense**),
5. writes one report that says where the sources agree or disagree.

The app shows the evidence side by side and highlights the affected residue in an interactive 3D structure.

## How to use

### 1. Search for a gene

Type a gene symbol or name, or click one of the example genes (**BRCA1**, **TP53**, **CFTR**, **EGFR**). You can also switch to **Browse Chromosomes**, and pick the genome assembly in the top right of the search box.

![GenomixAI home screen with gene search](docs/screenshots/home.png)

Pick the gene from the results.

<p align="center"><img src="docs/screenshots/search.png" alt="Search results for BRCA1" width="70%"></p>

### 2. Open the gene page

The gene page has two tools at the top:

- **Variant Analysis** gives a quick Evo2 score for a position and a new base.
- **Investigate variant** runs the full agent and produces the report.

![BRCA1 gene page with the Variant Analysis and Investigate variant panels](docs/screenshots/gene-page.png)

### 3. Browse known ClinVar variants

Below the tools is the list of variants that ClinVar records for the gene, with their type and clinical significance. Single-nucleotide variants have an **Analyze with Evo2** button, so you can compare the model's prediction with the ClinVar classification.

![Known ClinVar variants for BRCA1 with Analyze with Evo2 buttons](docs/screenshots/known-variants.png)

### 4. Look at the reference sequence

The sequence viewer loads up to 10,000 bp of the reference genome. Drag the slider or type start and end coordinates, then hover a base to see its position.

![Gene sequence viewer showing colour-coded bases](docs/screenshots/sequence.png)

### 5. Investigate a variant

In **Investigate variant**, enter a position and the alternative base, then click **Investigate with agent**. To reproduce the example, use position `43106487` and alternative `C` on BRCA1.

The agent consults Ensembl VEP, Evo2, ClinVar and AlphaFold + AlphaMissense. The first Evo2 call after a period of inactivity starts a GPU container, so it can take a few minutes.

![The agent consulting its four evidence sources](docs/screenshots/investigating.png)

### 6. Read the report

Three cards give the verdict from each line of evidence: DNA (Evo2), clinical (ClinVar) and protein (AlphaMissense). A short summary follows, and the AlphaFold structure is coloured by confidence (pLDDT) with the variant residue marked.

![Agent report with verdict cards, summary and 3D protein structure](docs/screenshots/report.png)

The structure viewer is interactive. Rotate and zoom to see the residue in context.

![Close-up of residue 61 highlighted in the AlphaFold structure](docs/screenshots/structure.png)

The full report explains each source in turn, including which ClinVar record matches the exact base change.

![Full report with sequence, clinical and protein sections](docs/screenshots/full-report.png)

<details>
<summary><b>Agent tool calls</b>: every number in the report can be checked against the raw tool results</summary>
<br>

![Raw results of the agent's tool calls](docs/screenshots/tool-trace.png)

In this run the first Ensembl VEP request failed and the agent retried it, so the trace shows five calls for four tools.

</details>

## Key Features

- 🤖 **Variant Investigator agent**: a Google ADK agent on Gemini that calls four evidence tools and explains where they agree or disagree
- 🧬 **Evo2 variant scoring**: delta-likelihood score with a pathogenic/benign call and confidence
- ⚖️ **ClinVar comparison**: known variants for a gene, each scoreable with Evo2 and compared with its clinical classification
- 🧩 **3D protein structure**: AlphaFold model coloured by confidence (pLDDT) with the variant residue highlighted
- 📊 **AlphaMissense**: predicted pathogenicity of the amino-acid change
- 🔎 **Gene and chromosome exploration**: gene search, chromosome browsing, reference sequence viewer
- 🌍 **Reference genome support**: hg38 and hg19, with sequence from the UCSC Genome Browser API
- ⚡ **Serverless GPU inference**: Evo2 runs on an NVIDIA H100 through Modal
- 🔍 **Traceable output**: the full tool trace is returned with every report

## Architecture

```mermaid
flowchart TD
    UI["Next.js UI<br/>React + TypeScript"]
    AGENT["Agent service<br/>FastAPI + Google ADK + Gemini"]
    EVO2["Evo2<br/>Modal GPU, H100"]
    VEP["Ensembl VEP"]
    CLINVAR["NCBI ClinVar"]
    AF["AlphaFold DB<br/>AlphaMissense"]
    PUB["NCBI and UCSC public APIs"]

    UI -- "Investigate with agent" --> AGENT
    UI -- "quick Evo2 score" --> EVO2
    UI -- "gene, sequence and ClinVar lookups" --> PUB
    AGENT --> VEP
    AGENT --> EVO2
    AGENT --> CLINVAR
    AGENT --> AF
```

- The **frontend** calls the Evo2 endpoint directly for a quick score, and public NCBI / UCSC APIs for gene, sequence and ClinVar data.
- The **agent service** exposes one endpoint, `POST /investigate`. Gemini decides which tools to call; every number in the report comes from a tool result, and the full tool trace is returned alongside the report.

## The Variant Investigator agent

| Tool | Source | What it returns |
|------|--------|-----------------|
| `map_variant_to_protein` | Ensembl VEP REST | Gene, consequence, canonical transcript, protein position and amino-acid change |
| `score_variant_evo2` | Evo2 on Modal | Delta-likelihood score, prediction, confidence |
| `lookup_clinvar` | NCBI E-utilities | ClinVar records at the exact position |
| `get_structure_evidence` | AlphaFold DB | Model file, pLDDT at the residue, AlphaMissense score and class |

Request and response:

```
POST http://localhost:8001/investigate
{"chromosome": "chr17", "position": 43106487, "alternative": "C", "genome": "hg38"}

→ {"report": "...", "steps": [{"tool": "...", "args": {...}, "result": {...}}, ...]}
```

### Example

`chr17:43106487 A>C` (hg38) is BRCA1 `c.181T>G`, `p.Cys61Gly`. This is the variant shown in the demo and screenshots.

| Evidence | Result |
|----------|--------|
| Evo2 | Likely pathogenic (delta score −0.0092) |
| ClinVar | Pathogenic (variation 17661) |
| AlphaMissense | Likely pathogenic (0.9904) |
| AlphaFold | Residue 61 modelled with pLDDT 87.56 (confident) |

These values were returned by the live services at the time of writing and can change as the underlying databases are updated.

## Technical Stack

| Layer | Tools |
|-------|-------|
| Agent | Python 3.12, Google ADK (Agent Development Kit), Gemini, FastAPI |
| Model inference | Evo2 (`evo2_7b`) on Modal serverless GPUs |
| Evidence sources | NCBI ClinVar and E-utilities, Ensembl VEP REST API, AlphaFold Protein Structure Database, AlphaMissense, UCSC Genome API |
| Frontend | Next.js 15, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, 3Dmol.js |

## Getting Started

The app has three parts: the Evo2 endpoint on Modal, the agent service, and the frontend.

### Clone

```bash
git clone https://github.com/GeneralSubhra/variant-analysis-evo2
cd variant-analysis-evo2
```

### Quick start with Docker

To try the agent without a GPU you need only Docker and a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

```bash
cp backend/.env.example backend/.env      # set GOOGLE_API_KEY
# Windows: copy backend\.env.example backend\.env

docker compose --env-file backend/.env up --build
```

Open http://localhost:3000. This starts the agent service and the frontend. With `EVO2_ENDPOINT` left empty, the agent still gathers the ClinVar, Ensembl VEP, AlphaFold and AlphaMissense evidence and reports the Evo2 step as unavailable. To add Evo2 scoring, deploy it with step 1 below, put the URL in `backend/.env` as `EVO2_ENDPOINT`, and run the same command again.

The remaining steps set up each part by hand.

### 1. Evo2 backend (Modal)

Requires a [Modal](https://modal.com) account. H100 GPUs need a payment method on the account.

```bash
cd backend

uv venv --python 3.12
source .venv/bin/activate
# Windows:
# .venv\Scripts\activate

uv pip install -r requirements.txt modal

modal setup
modal deploy main.py
```

`modal deploy` prints the URL of `Evo2Model.analyze_single_variant`. You need it in the next two steps. Use `modal run main.py` instead for a one-off test call.

### 2. Agent service (Google ADK)

Requires a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

```bash
cd backend
uv pip install -r requirements-agent.txt

cp .env.example .env
# Windows: copy .env.example .env
```

Set these in `backend/.env`:

| Variable | Value |
|----------|-------|
| `GOOGLE_API_KEY` | Your Gemini API key |
| `EVO2_ENDPOINT` | The Evo2 URL from step 1 |
| `GEMINI_MODEL` | Optional. Defaults to `gemini-3.8-flash` |

Start the service:

```bash
uvicorn variant_agent.server:app --port 8001 --env-file .env
```

If `EVO2_ENDPOINT` is not set, the agent still runs and reports the Evo2 step as unavailable.

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Set these in `frontend/.env`:

| Variable | Value |
|----------|-------|
| `NEXT_PUBLIC_ANALYZE_SINGLE_VARIANT_BASE_URL` | The Evo2 URL from step 1 |
| `NEXT_PUBLIC_AGENT_ENDPOINT` | `http://localhost:8001/investigate` |

The frontend runs at:

```
http://localhost:3000
```

Then follow [How to use](#how-to-use): click **BRCA1**, open the BRCA1 gene, and in **Investigate variant** enter position `43106487` and alternative `C`.

### Tests

```bash
cd backend
python -m pytest test_variant_agent.py -q
```

The tests call the live Ensembl, ClinVar and AlphaFold services and replace Gemini with a scripted model, so no API key is needed.

## Project Structure

```
backend/
  main.py                 Evo2 inference on Modal (H100), BRCA1 calibration analysis
  local_main.py           Local variant of the BRCA1 analysis
  requirements.txt        Dependencies for the Modal GPU image
  variant_agent/
    agent.py              ADK agent definition and its four tools
    server.py             FastAPI app exposing POST /investigate
  requirements-agent.txt  Dependencies for the agent service
  test_variant_agent.py   Tool and endpoint tests
  benchmark.py            Evo2 benchmark: build a ClinVar manifest, score it, report metrics
  benchmarks/             Frozen manifests, scores and reports
frontend/
  src/app/page.tsx        Home screen: gene search and chromosome browsing
  src/components/         Gene viewer, variant analysis, investigator panel, 3D structure viewer
  src/utils/              API clients for UCSC, NCBI, Evo2 and the agent
docs/
  demo.gif, demo.mp4      Demo recording
  screenshots/            Images used in this README
  social-preview.png      Image for link previews (upload in the repository settings)
docker-compose.yml        Runs the agent service and the frontend together
CONTRIBUTING.md           How to run, test and contribute
```

## Limitations

- **Single-nucleotide variants only.** Insertions, deletions and multi-base changes are not scored.
- **Evo2 threshold is calibrated on one gene.** The pathogenic/benign cut-off and the confidence value come from a 500-variant subset of the BRCA1 saturation genome editing dataset (Findlay et al., 2018). They are not validated for other genes.
- **The agent accepts hg38 and hg19 only, and protein mapping is hg38 only.** An hg19 variant gets Evo2 and ClinVar evidence but no structure step.
- **ClinVar lookups are by position.** Several records can exist at one position for different base changes; the agent is instructed to say which one matches.
- **AlphaFold structures are predictions.** Low pLDDT regions are unreliable, and the model shows the reference protein, not the mutated one.
- **The report is written by a language model.** It is constrained to tool results, but the wording should be checked against the evidence shown beside it.

## Evaluation & Research

The project is intended as an **applied research and engineering prototype** rather than a clinically validated predictor.

A reproducible evaluation should:

1. **Define the prediction target first.** Specify the variant classes, label source, genome build, and intended interpretation before choosing metrics.
2. **Prevent data leakage.** Keep duplicate records and variants from the same locus or related samples in the same split where appropriate. Prefer chromosome-, gene-, or locus-aware holdouts when they match the intended generalization claim.
3. **Record provenance.** Store dataset versions, ClinVar review status and access date, genome build, model/checkpoint identifier, inference settings, and preprocessing version.
4. **Compare against baselines.** Include simple sequence or annotation-based baselines alongside Evo2, and compare against ClinVar labels only with clear acknowledgement that ClinVar is an evidence database, not an infallible ground truth.
5. **Report discrimination and calibration.** Use AUROC and AUPRC for suitable binary tasks, class-wise precision/recall/F1 for imbalanced labels, and calibration metrics or reliability plots when output probabilities are interpreted as confidence.
6. **Measure operational cost.** Track latency, GPU type, memory use, throughput, and cost per evaluated variant.
7. **Publish error analysis.** Report performance by variant class and data subgroup, confidence intervals where feasible, and representative failure cases.

Suggested experiment artifacts include a versioned dataset manifest, fixed split definitions, model configuration, machine-readable metrics, and a short report describing limitations. Do not tune on the final held-out test set.

### Benchmark suite

`backend/benchmark.py` runs Evo2 against ClinVar germline classifications in three steps:

```bash
cd backend
python benchmark.py build     # freeze a labelled manifest from ClinVar (already committed; no GPU)
python benchmark.py run       # score it with the deployed Evo2 endpoint (GPU cost, resumable)
python benchmark.py report    # write metrics.json and report.md
```

- **Dataset.** `benchmarks/clinvar_snv_v1.csv` holds 300 single-nucleotide variants on hg38: 25 pathogenic or likely pathogenic and 25 benign or likely benign for each of BRCA1, BRCA2, TP53, CFTR, MLH1 and PTEN. Only records with a review status of two stars or more are used. `clinvar_snv_v1.meta.json` records the access date, sampling seed, label definitions and the file's sha256; `report` refuses to run if the manifest no longer matches it.
- **Scoring.** `run` reads `EVO2_ENDPOINT` (from the environment or `backend/.env`), checks each returned reference base against the manifest, and appends to `clinvar_snv_v1.scores.jsonl`, so an interrupted run continues where it stopped. Use `--limit 5` for a trial run.
- **Metrics.** AUROC and AUPRC with bootstrap 95% confidence intervals, plus accuracy, precision, recall, specificity and F1 at the deployed threshold. Results are split into BRCA1 (where the threshold was fitted) against held-out genes, by gene and by molecular consequence. The report also shows how often calls are right at each displayed confidence level, per-variant latency, and the most confident errors.

Build a different set with `--name`, `--genes`, `--per-class` and `--seed`. Baseline model comparisons are not included yet.

### Result: `clinvar_snv_v1`

![Evo2 AUROC per gene against ClinVar labels, with 95% bootstrap intervals](backend/benchmarks/clinvar_snv_v1.auroc.svg)

Run on 2026-12-13 with `evo2_7b` and an 8,192 bp window. Evo2 was not trained on these labels, and the only thing this repo fitted (the pathogenic/benign threshold) was fitted on BRCA1, so the other five genes are held out.

| Set | Variants | AUROC (95% CI) | AUPRC | Accuracy at the deployed threshold |
|---|---:|---:|---:|---:|
| Five held-out genes (BRCA2, TP53, CFTR, MLH1, PTEN) | 250 | 0.981 (0.963 to 0.995) | 0.981 | 0.96 |
| BRCA1, where the threshold was fitted | 50 | 0.954 (0.896 to 0.997) | 0.948 | 0.90 |
| Held-out genes, missense variants only | 56 | 0.841 (0.604 to 1.000) | 0.963 | 0.95 |

How to read it:

- **The headline number is helped by the mix of variant types.** 91 of the 150 pathogenic variants are nonsense or splice-site changes, and 131 of the 150 benign ones are synonymous or intronic. Telling those apart is the easy part of the task.
- **The missense row is the harder test, and it is not settled.** It has 48 pathogenic but only 8 benign variants, so the interval runs from 0.60 to 1.00. A larger missense-only set is the next benchmark to build.
- **The samples are small.** Each gene has 50 variants, so per-gene intervals are wide.
- **Latency.** Median 2.2 s per variant on a warm H100 (24 s for the first call after a cold start); the 300 variants took about 12 minutes.

The full breakdown by gene and consequence, the confidence check and the most confident errors are in [`backend/benchmarks/clinvar_snv_v1.report.md`](backend/benchmarks/clinvar_snv_v1.report.md). The scores are committed, so `python benchmark.py report` reproduces every number without a GPU. A PNG of the chart is at [`docs/benchmark-auroc.png`](docs/benchmark-auroc.png).

**No clinical performance claims are made by this repository.** Any future results should be independently validated before consideration for clinical use.

## Roadmap

- [x] Add reproducible benchmark suite
- [ ] Add baseline model comparisons
- [ ] Add automated evaluation pipeline
- [ ] Add latency / cost benchmarks
- [ ] Expand variant classes and genomic regions
- [ ] Improve uncertainty and calibration analysis

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to run the project, what to check before a pull request and what to include in a bug report. The [roadmap](#roadmap) lists the work that would help most.

If GenomixAI is useful to you, a ⭐ on the repository helps other people find it. To cite it, use the "Cite this repository" button on GitHub, which reads [CITATION.cff](CITATION.cff).

## References

- Evo2 paper: https://www.science.org/doi/10.1126/science.ado9336
- Evo2 implementation: https://github.com/ArcInstitute/evo2
- Google Agent Development Kit: https://google.github.io/adk-docs/
- AlphaFold Protein Structure Database: https://alphafold.ebi.ac.uk/
- AlphaMissense: https://www.science.org/doi/10.1126/science.adg7492
- Ensembl REST API: https://rest.ensembl.org/
- ClinVar: https://www.ncbi.nlm.nih.gov/clinvar/
- UCSC Genome Browser: https://genome.ucsc.edu/
- BRCA1 saturation genome editing (Findlay et al., 2018): https://www.nature.com/articles/s41586-018-0461-z

## License

Apache License 2.0. See [LICENSE](LICENSE).
