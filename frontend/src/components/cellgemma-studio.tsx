"use client";

import { useState } from "react";
import { Activity, LoaderCircle } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import {
  predictCellPerturbation,
  type CellGemmaResult,
} from "~/utils/cellgemma-api";

const DRUG_DATASETS = [
  { id: "tahoe", label: "Tahoe (single-cell drug screen)" },
  { id: "emeraldbay", label: "EmeraldBay (single-cell drug screen)" },
  { id: "sciplex", label: "SciPlex (single-cell drug screen)" },
  { id: "l1000", label: "LINCS L1000 (bulk drug screen)" },
];

const KNOCKDOWN_DATASETS = [
  { id: "k562", label: "K562 CRISPRi" },
  { id: "hepg2", label: "HepG2 CRISPRi" },
  { id: "jurkat", label: "Jurkat CRISPRi" },
  { id: "rpe1", label: "RPE1 CRISPRi" },
  { id: "vcc", label: "VCC CRISPR screen" },
];

function parseExpressionCsv(contents: string): Record<string, number> {
  const values: Record<string, number> = {};
  const rows = contents.split(/\r?\n/).filter((row) => row.trim());

  for (const [index, row] of rows.entries()) {
    const columns = row.split(/[\t,]/).map((column) => column.trim());
    if (index === 0 && /^(gene|gene_symbol|symbol)$/i.test(columns[0] ?? "")) {
      continue;
    }
    const gene = columns[0]?.toUpperCase();
    const expression = Number(columns[1]);
    if (!gene || !Number.isFinite(expression) || expression < 0) {
      throw new Error(`Invalid gene-expression value on row ${index + 1}`);
    }
    if (gene in values) {
      throw new Error(`Duplicate gene symbol on row ${index + 1}: ${gene}`);
    }
    values[gene] = expression;
  }

  if (Object.keys(values).length < 50) {
    throw new Error("Paste at least 50 gene-expression rows for a custom profile");
  }
  return values;
}

export default function CellGemmaStudio() {
  const [perturbationType, setPerturbationType] = useState<"knockdown" | "drug">("knockdown");
  const [dataset, setDataset] = useState("k562");
  const [targetGene, setTargetGene] = useState("");
  const [drugName, setDrugName] = useState("");
  const [drugSmiles, setDrugSmiles] = useState("");
  const [concentration, setConcentration] = useState("0.5");
  const [profileMode, setProfileMode] = useState<"bundled" | "custom">("bundled");
  const [expressionCsv, setExpressionCsv] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CellGemmaResult | null>(null);

  const datasets = perturbationType === "drug" ? DRUG_DATASETS : KNOCKDOWN_DATASETS;

  const handleTypeChange = (value: "knockdown" | "drug") => {
    setPerturbationType(value);
    setDataset(value === "drug" ? "tahoe" : "k562");
    setResult(null);
    setError(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await predictCellPerturbation({
        perturbation_type: perturbationType,
        dataset,
        sample_index: 0,
        ...(profileMode === "custom"
          ? { baseline_expression: parseExpressionCsv(expressionCsv) }
          : {}),
        ...(perturbationType === "knockdown"
          ? { target_gene: targetGene.trim().toUpperCase() }
          : {
              drug_name: drugName.trim(),
              drug_smiles: drugSmiles.trim(),
              concentration_um: Number(concentration),
            }),
      });
      setResult(response);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "CellGemma prediction failed",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="gap-0 border-none bg-white py-0 shadow-sm">
        <CardHeader className="pt-5 pb-3">
          <CardTitle className="text-base font-medium text-[#3c4f3d]">
            CellGemma Perturbation Analysis
          </CardTitle>
          <p className="mt-1 text-xs text-[#3c4f3d]/70">
            Run the google/cellgemma-e4b checkpoint to predict transcriptional
            responses to a drug or CRISPR gene knockdown.
          </p>
        </CardHeader>
        <CardContent className="pb-5">
          <p className="mb-4 rounded-md bg-[#e9eeea]/70 px-3 py-2 text-xs leading-relaxed text-[#3c4f3d]/80">
            Predictions use the selected dataset’s bundled control-cell profile
            (sample 0) by default, or a custom expression profile, with the
            matching expression decoder. These are research predictions, not
            predictions for the DNA variant selected in the genome browser.
          </p>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[#3c4f3d]/80">
                Perturbation
                <select
                  value={perturbationType}
                  onChange={(event) =>
                    handleTypeChange(event.target.value as "knockdown" | "drug")
                  }
                  className="mt-1 block h-9 w-full rounded-md border border-[#3c4f3d]/20 bg-white px-3 text-sm font-normal text-[#3c4f3d]"
                >
                  <option value="knockdown">Gene knockdown</option>
                  <option value="drug">Drug treatment</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-[#3c4f3d]/80">
                Matched dataset / decoder
                <select
                  value={dataset}
                  onChange={(event) => setDataset(event.target.value)}
                  className="mt-1 block h-9 w-full rounded-md border border-[#3c4f3d]/20 bg-white px-3 text-sm font-normal text-[#3c4f3d]"
                >
                  {datasets.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-[#3c4f3d]/80">
                Baseline expression profile
              </legend>
              <div className="flex flex-wrap gap-4 text-xs text-[#3c4f3d]">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="profileMode"
                    value="bundled"
                    checked={profileMode === "bundled"}
                    onChange={() => setProfileMode("bundled")}
                  />
                  Bundled control sample
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="profileMode"
                    value="custom"
                    checked={profileMode === "custom"}
                    onChange={() => setProfileMode("custom")}
                  />
                  Paste my profile
                </label>
              </div>
              {profileMode === "custom" && (
                <div>
                  <textarea
                    value={expressionCsv}
                    onChange={(event) => setExpressionCsv(event.target.value)}
                    placeholder={"gene,expression\nACTB,4.83\nGAPDH,5.12\n..."}
                    required
                    rows={6}
                    className="block w-full rounded-md border border-[#3c4f3d]/20 bg-white px-3 py-2 font-mono text-xs text-[#3c4f3d] placeholder:text-[#3c4f3d]/40"
                  />
                  <p className="mt-1 text-xs leading-relaxed text-[#3c4f3d]/65">
                    Paste CSV or tab-separated gene symbols and expression values. Values must
                    already be pseudobulked, protein-coding, library-size normalized, and log1p
                    transformed for the selected dataset. Include at least 50 matching genes.
                  </p>
                </div>
              )}
            </fieldset>

            {perturbationType === "knockdown" ? (
              <label className="block text-xs font-medium text-[#3c4f3d]/80">
                Target gene symbol
                <Input
                  value={targetGene}
                  onChange={(event) => setTargetGene(event.target.value.toUpperCase())}
                  placeholder="e.g. MYC"
                  required
                  className="mt-1 h-9 border-[#3c4f3d]/20 text-sm font-normal"
                />
              </label>
            ) : (
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-xs font-medium text-[#3c4f3d]/80">
                  Drug name
                  <Input
                    value={drugName}
                    onChange={(event) => setDrugName(event.target.value)}
                    placeholder="e.g. Panobinostat"
                    required
                    className="mt-1 h-9 border-[#3c4f3d]/20 text-sm font-normal"
                  />
                </label>
                <label className="block text-xs font-medium text-[#3c4f3d]/80 sm:col-span-2">
                  SMILES
                  <Input
                    value={drugSmiles}
                    onChange={(event) => setDrugSmiles(event.target.value)}
                    placeholder="Drug SMILES string"
                    required
                    className="mt-1 h-9 border-[#3c4f3d]/20 font-mono text-sm font-normal"
                  />
                </label>
                <label className="block text-xs font-medium text-[#3c4f3d]/80">
                  Concentration (µM)
                  <Input
                    type="number"
                    min="0.000001"
                    step="any"
                    value={concentration}
                    onChange={(event) => setConcentration(event.target.value)}
                    required
                    className="mt-1 h-9 border-[#3c4f3d]/20 text-sm font-normal"
                  />
                </label>
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading}
              className="bg-[#3c4f3d] text-white hover:bg-[#3c4f3d]/90"
            >
              {isLoading ? (
                <>
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                  Generating prediction…
                </>
              ) : (
                <>
                  <Activity aria-hidden="true" />
                  Predict cell response
                </>
              )}
            </Button>
          </form>
          {error && (
            <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
        </CardContent>
      </Card>

      {result && (
        <Card className="gap-0 border-none bg-white py-0 shadow-sm">
          <CardHeader className="pt-5 pb-3">
            <CardTitle className="text-base font-medium text-[#3c4f3d]">
              Predicted response
            </CardTitle>
            <p className="text-xs text-[#3c4f3d]/70">
              {result.model} · {result.dataset} decoder · {result.baseline_source === "custom" ? "custom expression profile" : `bundled control sample ${result.sample_index}`}
            </p>
          </CardHeader>
          <CardContent className="space-y-4 pb-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md bg-green-50 p-3">
                <p className="mb-2 text-xs font-semibold text-green-800">Predicted upregulated genes</p>
                <p className="break-words font-mono text-xs leading-relaxed text-green-900">
                  {result.upregulated.join(" · ") || "No genes returned"}
                </p>
              </div>
              <div className="rounded-md bg-red-50 p-3">
                <p className="mb-2 text-xs font-semibold text-red-800">Predicted downregulated genes</p>
                <p className="break-words font-mono text-xs leading-relaxed text-red-900">
                  {result.downregulated.join(" · ") || "No genes returned"}
                </p>
              </div>
            </div>
            <div className="overflow-x-auto rounded-md border border-[#3c4f3d]/10">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#e9eeea]/70 text-[#3c4f3d]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Gene</th>
                    <th className="px-3 py-2 font-semibold">Predicted log-fold change</th>
                    <th className="px-3 py-2 font-semibold">Predicted expression</th>
                  </tr>
                </thead>
                <tbody>
                  {result.top_expression_changes.map((change) => (
                    <tr key={change.gene} className="border-t border-[#3c4f3d]/10">
                      <td className="px-3 py-2 font-mono font-medium">{change.gene}</td>
                      <td className="px-3 py-2">{change.log_fold_change.toFixed(4)}</td>
                      <td className="px-3 py-2">{change.predicted_expression.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <details className="rounded-md border border-[#3c4f3d]/10 p-3">
              <summary className="cursor-pointer text-xs font-medium text-[#3c4f3d]">
                Raw CellGemma gene-token output
              </summary>
              <p className="mt-2 break-words font-mono text-xs leading-relaxed text-[#3c4f3d]/80">
                {result.generated_genes || "No gene tokens returned"}
              </p>
            </details>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
