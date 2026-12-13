# Evo2 benchmark: clinvar_snv_v1

Evo2 (`evo2_7b`, 8192 bp window) scored against ClinVar germline classifications.
Positive = pathogenic or likely pathogenic, negative = benign or likely benign, review status of two stars or more.
ClinVar is an evidence database, not ground truth. Research use only; no clinical performance claim.

- Manifest: `clinvar_snv_v1.csv`, sha256 `36718b3f0ff6311c…`, built 2026-12-13T08:44:32+00:00 (hg38)
- Scored: 300 of 300 variants, 2026-12-13T08:48:37+00:00 to 2026-12-13T08:59:59+00:00
- AUROC 0.9776 (95% CI [0.9621, 0.9912]), AUPRC 0.9761 (95% CI [0.9567, 0.9919])

The pathogenic/benign call uses the deployed threshold, which was fitted on BRCA1 only.
AUROC and AUPRC do not depend on it.

![AUROC per gene](clinvar_snv_v1.auroc.svg)

## Overall and held-out

| Group | n | positives | auroc | auprc | accuracy | precision | recall | specificity | f1 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| All variants | 300 | 150 | 0.9776 | 0.9761 | 0.95 | 0.953 | 0.9467 | 0.9533 | 0.9498 |
| BRCA1 (threshold fitted here) | 50 | 25 | 0.9536 | 0.9478 | 0.9 | 0.9167 | 0.88 | 0.92 | 0.898 |
| held-out genes | 250 | 125 | 0.9812 | 0.9806 | 0.96 | 0.96 | 0.96 | 0.96 | 0.96 |

## By gene

| Group | n | positives | auroc | auprc | accuracy | precision | recall | specificity | f1 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| BRCA1 | 50 | 25 | 0.9536 | 0.9478 | 0.9 | 0.9167 | 0.88 | 0.92 | 0.898 |
| BRCA2 | 50 | 25 | 0.9952 | 0.9954 | 0.94 | 0.9583 | 0.92 | 0.96 | 0.9388 |
| CFTR | 50 | 25 | 0.9776 | 0.9847 | 0.96 | 0.96 | 0.96 | 0.96 | 0.96 |
| MLH1 | 50 | 25 | 0.944 | 0.9484 | 0.94 | 0.9583 | 0.92 | 0.96 | 0.9388 |
| PTEN | 50 | 25 | 0.9984 | 0.9985 | 0.98 | 0.9615 | 1.0 | 0.96 | 0.9804 |
| TP53 | 50 | 25 | 0.976 | 0.9666 | 0.98 | 0.9615 | 1.0 | 0.96 | 0.9804 |

## By molecular consequence

Pathogenic and benign SNVs differ in consequence mix (nonsense and splice against synonymous and intronic),
which makes the overall task easier than it looks. The missense row is the harder comparison.

| Group | n | positives | auroc | auprc | accuracy | precision | recall | specificity | f1 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 prime UTR variant | 2 | 0 | n/a | n/a | 0.5 | 0.0 | n/a | 0.5 | 0.0 |
| 5 prime UTR variant | 5 | 0 | n/a | n/a | 1.0 | n/a | n/a | 1.0 | n/a |
| intron variant | 44 | 6 | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 |
| missense variant | 63 | 51 | 0.8382 | 0.949 | 0.9206 | 0.9259 | 0.9804 | 0.6667 | 0.9524 |
| nonsense | 62 | 62 | n/a | 1.0 | 0.9194 | 1.0 | 0.9194 | n/a | 0.958 |
| splice acceptor variant | 16 | 16 | n/a | 1.0 | 0.9375 | 1.0 | 0.9375 | n/a | 0.9677 |
| splice donor variant | 13 | 13 | n/a | 1.0 | 1.0 | 1.0 | 1.0 | n/a | 1.0 |
| synonymous variant | 95 | 2 | 0.7742 | 0.5227 | 0.9684 | 0.3333 | 0.5 | 0.9785 | 0.4 |

## Is the confidence value informative?

Share of pathogenic/benign calls that match ClinVar, by the confidence the app displays.

| Confidence | n | Calls correct |
|---|---:|---:|
| 0.0-0.2 | 16 | 0.8125 |
| 0.2-0.4 | 22 | 0.8182 |
| 0.4-0.6 | 44 | 0.9318 |
| 0.6-0.8 | 35 | 0.9714 |
| 0.8-1.0 | 183 | 0.9781 |

## Latency per variant (endpoint round trip)

Median 2.222 s, p95 2.401 s, max 24.471 s (includes any cold start), total 694.8 s.

## Most confident errors

| ClinVar | Gene | Variant | ClinVar class | Consequence | Evo2 call | Delta | Confidence |
|---|---|---|---|---|---|---:|---:|
| [37621](https://www.ncbi.nlm.nih.gov/clinvar/variation/37621) | BRCA1 | chr17:43067691 A>G | Benign | missense variant | Likely pathogenic | -0.002940 | 1.00 |
| [90391](https://www.ncbi.nlm.nih.gov/clinvar/variation/90391) | MLH1 | chr3:37017560 C>G | Likely benign | missense variant | Likely pathogenic | -0.003922 | 1.00 |
| [141159](https://www.ncbi.nlm.nih.gov/clinvar/variation/141159) | TP53 | chr17:7670706 G>A | Likely benign | missense variant | Likely pathogenic | -0.003869 | 1.00 |
| [495896](https://www.ncbi.nlm.nih.gov/clinvar/variation/495896) | CFTR | chr7:117559465 C>A | Pathogenic/Likely pathogenic | missense variant | Likely benign | -0.000151 | 0.85 |
| [89616](https://www.ncbi.nlm.nih.gov/clinvar/variation/89616) | MLH1 | chr3:37020463 G>A | Pathogenic | synonymous variant | Likely benign | -0.000318 | 0.67 |
| [37421](https://www.ncbi.nlm.nih.gov/clinvar/variation/37421) | BRCA1 | chr17:43106514 G>A | Benign | missense variant | Likely pathogenic | -0.001741 | 0.54 |
| [55213](https://www.ncbi.nlm.nih.gov/clinvar/variation/55213) | BRCA1 | chr17:43074522 C>T | Pathogenic | splice acceptor variant | Likely benign | -0.000522 | 0.44 |
| [89765](https://www.ncbi.nlm.nih.gov/clinvar/variation/89765) | MLH1 | chr3:37028923 G>T | Pathogenic | nonsense | Likely benign | -0.000557 | 0.40 |
| [301463](https://www.ncbi.nlm.nih.gov/clinvar/variation/301463) | PTEN | chr10:87966988 T>C | Benign | 3 prime UTR variant | Likely pathogenic | -0.001349 | 0.28 |
| [51274](https://www.ncbi.nlm.nih.gov/clinvar/variation/51274) | BRCA2 | chr13:32336731 C>A | Pathogenic | nonsense | Likely benign | -0.000667 | 0.28 |
