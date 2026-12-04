import { env } from "~/env";

export interface CellGemmaRequest {
  perturbation_type: "drug" | "knockdown";
  dataset: string;
  sample_index: number;
  baseline_expression?: Record<string, number>;
  target_gene?: string;
  drug_name?: string;
  drug_smiles?: string;
  concentration_um?: number;
}

export interface CellGemmaResult {
  model: string;
  dataset: string;
  perturbation_type: "drug" | "knockdown";
  sample_index: number;
  baseline_source: "bundled" | "custom";
  generated_genes: string;
  upregulated: string[];
  downregulated: string[];
  top_expression_changes: Array<{
    gene: string;
    log_fold_change: number;
    predicted_expression: number;
  }>;
}

export async function predictCellPerturbation(
  payload: CellGemmaRequest,
): Promise<CellGemmaResult> {
  const endpoint = env.NEXT_PUBLIC_CELLGEMMA_ENDPOINT;
  if (!endpoint) {
    throw new Error(
      "CellGemma is not deployed yet. Set NEXT_PUBLIC_CELLGEMMA_ENDPOINT to the Modal prediction URL.",
    );
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let message = await response.text();
    try {
      const error = JSON.parse(message) as { detail?: string };
      message = error.detail ?? message;
    } catch {
      // Keep the response text when the server did not return JSON.
    }
    throw new Error(message || "CellGemma prediction failed");
  }

  return (await response.json()) as CellGemmaResult;
}
