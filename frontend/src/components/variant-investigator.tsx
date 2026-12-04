"use client";

import { useEffect, useState } from "react";
import { Bot, ExternalLink, LoaderCircle } from "lucide-react";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import StructureViewer from "./structure-viewer";
import {
  investigateVariant,
  type AgentStep,
  type InvestigateResult,
} from "~/utils/agent-api";
import { getClassificationColorClasses } from "~/utils/coloring-utils";

type Data = Record<string, unknown>;

const TOOL_LABELS: Record<string, string> = {
  score_variant_evo2: "Evo2 sequence score",
  lookup_clinvar: "ClinVar",
  map_variant_to_protein: "Protein mapping (Ensembl VEP)",
  get_structure_evidence: "AlphaFold structure + AlphaMissense",
  predict_knockdown_cellgemma: "CellGemma knockdown",
};

const SOURCES = [
  "Ensembl VEP",
  "ClinVar",
  "Evo2",
  "AlphaFold + AlphaMissense",
  "CellGemma",
];

const ALPHAMISSENSE_CLASSES: Record<string, string> = {
  LPath: "Likely pathogenic",
  LBen: "Likely benign",
  Amb: "Ambiguous",
};

const REPORT_SECTIONS = [
  "Sequence (Evo2):",
  "Clinical (ClinVar):",
  "Protein (AlphaFold/AlphaMissense):",
  "Cell (CellGemma):",
  "Overall:",
];

const NEUTRAL = "bg-[#e9eeea]/60 text-[#3c4f3d]";

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "n/a";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value as string | number | boolean);
}

function ResultValue({ value }: { value: unknown }) {
  if (!Array.isArray(value)) return <>{formatValue(value)}</>;
  if (value.length === 0) return <>none</>;
  if (value.every((item) => typeof item !== "object" || item === null)) {
    return <>{value.map(formatValue).join(", ")}</>;
  }
  return (
    <ul className="space-y-0.5">
      {value.slice(0, 5).map((item, i) => (
        <li key={i}>
          {Object.values(item as Record<string, unknown>)
            .map(formatValue)
            .join(" · ")}
        </li>
      ))}
      {value.length > 5 && (
        <li className="text-[#3c4f3d]/50">+{value.length - 5} more</li>
      )}
    </ul>
  );
}

// null = the agent never called this tool.
function findResult(steps: AgentStep[], tool: string): Data | null {
  const step = steps.find((s) => s.tool === tool);
  return step ? ((step.result as Data | null) ?? {}) : null;
}

const str = (d: Data | null, key: string) => {
  const v = d?.[key];
  return typeof v === "string" ? v : undefined;
};
const num = (d: Data | null, key: string) => {
  const v = d?.[key];
  return typeof v === "number" ? v : undefined;
};
const strings = (d: Data | null, key: string) => {
  const v = d?.[key];
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string")
    : [];
};
const failure = (d: Data | null) =>
  d === null ? "The agent did not call this tool" : str(d, "error");

function plddtBand(plddt: number) {
  if (plddt > 90) return "Very high";
  if (plddt > 70) return "Confident";
  if (plddt > 50) return "Low";
  return "Very low";
}

function parseReport(report: string) {
  const cut = report.indexOf("Research and education use only");
  const text = cut >= 0 ? report.slice(0, cut) : report;
  const hits = REPORT_SECTIONS.map((label) => ({ label, at: text.indexOf(label) }))
    .filter((h) => h.at >= 0)
    .sort((a, b) => a.at - b.at);
  const sections = hits.map((h, i) => ({
    title: h.label.slice(0, -1),
    body: text.slice(h.at + h.label.length, hits[i + 1]?.at ?? text.length).trim(),
  }));
  return {
    overall: sections.find((s) => s.title === "Overall")?.body ?? text.trim(),
    others: sections.filter((s) => s.title !== "Overall"),
    disclaimer: cut >= 0 ? report.slice(cut).trim() : null,
  };
}

function Tile({
  caption,
  value,
  detail,
  tone,
  error,
}: {
  caption: string;
  value?: string;
  detail?: string;
  tone?: string;
  error?: string;
}) {
  if (error !== undefined) {
    return (
      <div className="rounded-md bg-[#e9eeea]/40 p-3 text-[#3c4f3d]/60">
        <div className="text-[10px] font-medium tracking-wide uppercase">{caption}</div>
        <div className="mt-1 text-base font-semibold">Not available</div>
        <div className="mt-1 text-[11px] break-words">{error}</div>
      </div>
    );
  }
  return (
    <div
      className={`rounded-md p-3 ${tone ? getClassificationColorClasses(tone) : NEUTRAL}`}
    >
      <div className="text-[10px] font-medium tracking-wide uppercase opacity-70">
        {caption}
      </div>
      <div className="mt-1 text-base font-semibold">{value}</div>
      {detail && <div className="mt-1 text-xs opacity-80">{detail}</div>}
    </div>
  );
}

function Results({ result }: { result: InvestigateResult }) {
  const steps = result.steps ?? [];
  const evo2 = findResult(steps, "score_variant_evo2");
  const clinvar = findResult(steps, "lookup_clinvar");
  const mapping = findResult(steps, "map_variant_to_protein");
  const structure = findResult(steps, "get_structure_evidence");
  const cell = findResult(steps, "predict_knockdown_cellgemma");
  const report = parseReport(result.report ?? "");

  // Evo2
  const evo2Error = failure(evo2);
  const delta = num(evo2, "delta_score");
  const confidence = num(evo2, "classification_confidence");
  const evo2Prediction = str(evo2, "prediction") ?? "Unknown";
  const evo2Detail = [
    delta !== undefined && `Δ score ${delta.toFixed(4).replace("-", "−")}`,
    confidence !== undefined && `confidence ${Math.round(confidence * 100)}%`,
  ]
    .filter(Boolean)
    .join(" · ");

  // ClinVar
  const clinvarError = failure(clinvar);
  const clinvarCount = num(clinvar, "count") ?? 0;
  const clinvarRecords = Array.isArray(clinvar?.variants)
    ? (clinvar.variants as Data[])
    : [];
  const clinvarClasses = [
    ...new Set(
      clinvarRecords
        .map((v) => str(v, "classification"))
        .filter((c): c is string => !!c),
    ),
  ].join(" / ");

  // Protein: mapping says whether there is a protein change, structure has AlphaMissense.
  const mappingOk = mapping !== null && !failure(mapping);
  const notProteinChanging = mappingOk && num(mapping, "protein_position") === undefined;
  const proteinError = notProteinChanging
    ? undefined
    : (failure(structure) ?? undefined);
  const refAa = str(mapping, "ref_aa");
  const altAa = str(mapping, "alt_aa");
  const proteinPosition = num(mapping, "protein_position");
  const change =
    str(structure, "change") ??
    (refAa && altAa && proteinPosition !== undefined
      ? `${refAa}${proteinPosition}${altAa}`
      : undefined);
  const amScore = num(structure, "alphamissense_score");
  const amClassCode = str(structure, "alphamissense_class");
  const amClass = amClassCode
    ? (ALPHAMISSENSE_CLASSES[amClassCode] ?? amClassCode)
    : "No AlphaMissense score";
  const consequence = str(mapping, "consequence")?.replace(/_/g, " ");

  // Structure
  const modelUrl = str(structure, "model_url");
  const residue = num(structure, "residue");
  const uniprot = str(structure, "uniprot") ?? str(mapping, "uniprot");
  const plddt = num(structure, "plddt");
  const meanPlddt = num(structure, "mean_plddt");
  const facts: Array<[string, string | undefined]> = [
    ["Gene", str(mapping, "gene_symbol")],
    ["Protein change", change && `p.${change}`],
    ["Consequence", consequence],
    ["Transcript", str(mapping, "transcript_id")],
    [
      "AlphaFold confidence at residue",
      plddt !== undefined ? `${plddt.toFixed(1)} (${plddtBand(plddt)})` : undefined,
    ],
    ["Mean pLDDT", meanPlddt?.toFixed(1)],
  ];

  // CellGemma
  const cellError = cell !== null ? str(cell, "error") : undefined;
  const cellGene = str(cell, "target_gene") ?? str(mapping, "gene_symbol") ?? "the gene";

  return (
    <div className="mt-6 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile
          caption="DNA · Evo2"
          value={evo2Prediction}
          detail={evo2Detail}
          tone={evo2Prediction}
          error={evo2Error}
        />
        <Tile
          caption="Clinical · ClinVar"
          value={
            clinvarCount > 0
              ? clinvarClasses || "Unclassified"
              : "No records at this position"
          }
          detail={`${clinvarCount} record${clinvarCount === 1 ? "" : "s"} at this position`}
          tone={clinvarCount > 0 ? clinvarClasses : undefined}
          error={clinvarError}
        />
        {notProteinChanging ? (
          <Tile
            caption="Protein · AlphaMissense"
            value="Not a protein-changing variant"
            detail={consequence}
          />
        ) : (
          <Tile
            caption="Protein · AlphaMissense"
            value={amClass}
            detail={[
              amScore !== undefined && `score ${amScore.toFixed(3)}`,
              change && `p.${change}`,
            ]
              .filter(Boolean)
              .join(" · ")}
            tone={amClassCode ? amClass : undefined}
            error={proteinError}
          />
        )}
      </div>

      <div className="rounded-md border-l-4 border-[#3c4f3d] bg-[#e9eeea]/60 p-4">
        <h4 className="mb-1 text-xs font-medium tracking-wide text-[#3c4f3d]/70 uppercase">
          Summary
        </h4>
        <p className="text-sm leading-relaxed whitespace-pre-wrap text-[#3c4f3d]">
          {report.overall}
        </p>
      </div>

      {modelUrl && residue !== undefined && (
        <div className="grid gap-4 rounded-md border border-[#3c4f3d]/10 p-4 md:grid-cols-[3fr_2fr]">
          <StructureViewer
            modelUrl={modelUrl}
            residue={residue}
            label={change ? `p.${change}` : `Residue ${residue}`}
          />
          <div>
            <h4 className="mb-3 text-sm font-medium text-[#3c4f3d]">
              Protein structure
            </h4>
            <dl className="space-y-2 text-xs">
              {facts
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[#3c4f3d]/60">{label}</dt>
                    <dd className="font-medium text-[#3c4f3d]">{value}</dd>
                  </div>
                ))}
            </dl>
            {uniprot && (
              <a
                href={`https://alphafold.ebi.ac.uk/entry/${encodeURIComponent(uniprot)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center gap-1 text-xs text-[#3c4f3d] underline hover:text-[#3c4f3d]/70"
              >
                Open in AlphaFold DB
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      )}

      {cell !== null && (
        <div className="rounded-md border border-[#3c4f3d]/10 p-4">
          <h4 className="text-sm font-medium text-[#3c4f3d]">
            Cell response · CellGemma
          </h4>
          {cellError !== undefined ? (
            <p className="mt-1 text-xs text-[#3c4f3d]/50">
              Not available: {cellError}
            </p>
          ) : (
            <>
              <p className="mt-1 mb-3 text-xs text-[#3c4f3d]/70">
                Predicted response to complete loss of {cellGene}, not to this
                specific variant
                {str(cell, "dataset") && ` · dataset ${str(cell, "dataset")}`}
              </p>
              {(
                [
                  ["Up-regulated", "upregulated", "bg-green-50 text-green-800"],
                  ["Down-regulated", "downregulated", "bg-red-50 text-red-800"],
                ] as const
              ).map(([label, key, chip]) => (
                <div key={key} className="mb-2">
                  <div className="mb-1 text-xs text-[#3c4f3d]/70">{label}</div>
                  <div className="flex flex-wrap gap-1">
                    {strings(cell, key)
                      .slice(0, 10)
                      .map((gene) => (
                        <span
                          key={gene}
                          className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${chip}`}
                        >
                          {gene}
                        </span>
                      ))}
                    {strings(cell, key).length === 0 && (
                      <span className="text-xs text-[#3c4f3d]/50">none</span>
                    )}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {(report.others.length > 0 || report.disclaimer) && (
        <div className="rounded-md border border-[#3c4f3d]/10 bg-[#e9eeea]/30 p-4">
          <h4 className="mb-3 text-sm font-medium text-[#3c4f3d]">Full report</h4>
          <div className="space-y-3">
            {report.others.map((section) => (
              <div key={section.title}>
                <h5 className="text-xs font-medium text-[#3c4f3d]">
                  {section.title}
                </h5>
                <p className="text-xs leading-relaxed whitespace-pre-wrap text-[#3c4f3d]/80">
                  {section.body}
                </p>
              </div>
            ))}
          </div>
          {report.disclaimer && (
            <p className="mt-3 text-[10px] text-[#3c4f3d]/50">{report.disclaimer}</p>
          )}
        </div>
      )}

      <details className="rounded-md border border-[#3c4f3d]/10 p-3">
        <summary className="cursor-pointer text-xs font-medium text-[#3c4f3d]">
          Agent tool calls ({steps.length})
        </summary>
        <div className="mt-3 space-y-3">
          {steps.map((step, i) => {
            const data = (step.result as Data | null) ?? {};
            return (
              <div
                key={i}
                className="rounded-md border border-[#3c4f3d]/10 bg-[#e9eeea]/30 p-3"
              >
                <h4 className="mb-2 text-sm font-medium text-[#3c4f3d]">
                  {i + 1}. {TOOL_LABELS[step.tool] ?? step.tool}
                </h4>
                {"error" in data ? (
                  <p className="text-xs text-[#3c4f3d]/50">
                    not available: {formatValue(data.error)}
                  </p>
                ) : (
                  <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-xs">
                    {Object.entries(data).map(([key, value]) => (
                      <div key={key} className="contents">
                        <dt className="text-[#3c4f3d]/70">{key}</dt>
                        <dd className="break-all text-[#3c4f3d]">
                          <ResultValue value={value} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
}

export default function VariantInvestigator({
  chromosome,
  genomeId,
  sequencePosition,
}: {
  chromosome: string;
  genomeId: string;
  sequencePosition: number | null;
}) {
  const [position, setPosition] = useState("");
  const [alternative, setAlternative] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InvestigateResult | null>(null);

  useEffect(() => {
    if (sequencePosition) setPosition(String(sequencePosition));
  }, [sequencePosition]);

  const handleInvestigate = async () => {
    const pos = parseInt(position);
    if (isNaN(pos)) {
      setError("Please enter a valid position number");
      return;
    }
    if (!/^[ATGC]$/.test(alternative)) {
      setError("Nucleotides must be A, C, G or T");
      return;
    }

    setIsRunning(true);
    setError(null);
    setResult(null);
    try {
      setResult(
        await investigateVariant({
          chromosome,
          position: pos,
          alternative,
          genome: genomeId,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Variant investigation failed");
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <Card className="gap-0 border-none bg-white py-0 shadow-sm">
      <CardHeader className="pt-4 pb-2">
        <CardTitle className="text-sm font-normal text-[#3c4f3d]/70">
          Investigate variant
        </CardTitle>
      </CardHeader>
      <CardContent className="pb-4">
        <p className="mb-4 text-xs text-[#3c4f3d]/80">
          A Google ADK agent combines Evo2, ClinVar, Ensembl VEP, AlphaFold,
          AlphaMissense and CellGemma into one report for {chromosome}.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="mb-1 block text-xs text-[#3c4f3d]/70">
              Position
            </label>
            <Input
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              className="h-8 w-32 border-[#3c4f3d]/10 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#3c4f3d]/70">
              Alternative (variant)
            </label>
            <Input
              value={alternative}
              onChange={(e) => setAlternative(e.target.value.toUpperCase())}
              className="h-8 w-32 border-[#3c4f3d]/10 text-xs"
              placeholder="e.g., T"
              maxLength={1}
            />
          </div>
          <Button
            disabled={isRunning}
            onClick={handleInvestigate}
            className="h-8 cursor-pointer bg-[#3c4f3d] text-xs text-white hover:bg-[#3c4f3d]/90"
          >
            {isRunning ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                Investigating…
              </>
            ) : (
              <>
                <Bot aria-hidden="true" />
                Investigate with agent
              </>
            )}
          </Button>
        </div>
        {isRunning && (
          <div className="mt-4 rounded-md bg-[#e9eeea]/40 p-3">
            <p className="mb-2 text-xs font-medium text-[#3c4f3d]">
              The agent is consulting:
            </p>
            <ul className="grid gap-1 text-xs text-[#3c4f3d]/80 sm:grid-cols-2">
              {SOURCES.map((source) => (
                <li key={source} className="flex items-center gap-2">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#3c4f3d]" />
                  {source}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-[#3c4f3d]/60">
              This can take a few minutes while the GPU models cold-start.
            </p>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-md bg-red-50 p-3 text-xs text-red-600">
            {error}
          </div>
        )}

        {result && <Results result={result} />}
      </CardContent>
    </Card>
  );
}
