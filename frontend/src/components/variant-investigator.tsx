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
import { EVO2_CALIBRATION_NOTE } from "~/utils/genome-api";

type Data = Record<string, unknown>;

const TOOL_LABELS: Record<string, string> = {
  score_variant_evo2: "Evo2 sequence score",
  lookup_clinvar: "ClinVar",
  map_variant_to_protein: "Protein mapping (Ensembl VEP)",
  get_structure_evidence: "AlphaFold structure + AlphaMissense",
};

const SOURCES = [
  "Ensembl VEP",
  "ClinVar",
  "Evo2",
  "AlphaFold + AlphaMissense",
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
  "Overall:",
];

const NEUTRAL = "bg-brand-soft text-ink";

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "n/a";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value); // tool results are JSON, so anything else is an object or array
}

/** Renders one value from a tool result, expanding arrays. */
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
        <li className="text-ink/75">+{value.length - 5} more</li>
      )}
    </ul>
  );
}

// null = the agent never called this tool.
function findResult(steps: AgentStep[], tool: string): Data | null {
  const step = steps.find((s) => s.tool === tool);
  return step ? (step.result ?? {}) : null;
}

const str = (d: Data | null, key: string) => {
  const v = d?.[key];
  return typeof v === "string" ? v : undefined;
};
const num = (d: Data | null, key: string) => {
  const v = d?.[key];
  return typeof v === "number" ? v : undefined;
};
const failure = (d: Data | null) =>
  (d === null ? "The agent did not call this tool" : str(d, "error"));

function plddtBand(plddt: number) {
  if (plddt > 90) return "Very high";
  if (plddt > 70) return "Confident";
  if (plddt > 50) return "Low";
  return "Very low";
}

/** Splits the agent's report into its labelled sections and drops the trailing disclaimer. */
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

/** Summary tile for one piece of evidence, or the error that replaced it. */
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
      <div className="rounded-lg border border-dashed border-ink/20 bg-brand-soft/60 p-4 text-ink/75">
        <div className="text-xs font-medium tracking-wide uppercase">{caption}</div>
        <div className="mt-1.5 text-base font-semibold">Not available</div>
        <div className="mt-1 text-xs break-words">{error}</div>
      </div>
    );
  }
  return (
    <div
      className={`rounded-lg p-4 ${tone ? getClassificationColorClasses(tone) : NEUTRAL}`}
    >
      <div className="text-xs font-medium tracking-wide uppercase opacity-70">
        {caption}
      </div>
      <div className="mt-1.5 text-base leading-snug font-semibold">{value}</div>
      {detail && <div className="mt-1 text-xs tabular-nums opacity-80">{detail}</div>}
    </div>
  );
}

/** Evidence tiles, tool steps and written report for a finished investigation. */
function Results({ result }: { result: InvestigateResult }) {
  const steps = result.steps ?? [];
  const evo2 = findResult(steps, "score_variant_evo2");
  const clinvar = findResult(steps, "lookup_clinvar");
  const mapping = findResult(steps, "map_variant_to_protein");
  const structure = findResult(steps, "get_structure_evidence");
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
        .filter((c): c is string => Boolean(c)),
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

  return (
    <div className="mt-6 space-y-5">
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
      {!evo2Error && <p className="text-xs text-ink/75">{EVO2_CALIBRATION_NOTE}</p>}

      <div className="rounded-lg border-l-4 border-brand bg-brand-soft p-4 sm:p-5">
        <h4 className="field-label mb-1.5">
          Summary
        </h4>
        <p className="text-sm leading-relaxed whitespace-pre-wrap text-ink">
          {report.overall}
        </p>
      </div>

      {modelUrl && residue !== undefined && (
        <div className="grid gap-5 rounded-lg border border-ink/10 p-4 sm:p-5 md:grid-cols-[3fr_2fr]">
          <StructureViewer
            modelUrl={modelUrl}
            residue={residue}
            label={change ? `p.${change}` : `Residue ${residue}`}
          />
          <div>
            <h4 className="mb-3 text-sm font-semibold text-ink-strong">
              Protein structure
            </h4>
            <dl className="space-y-3 text-sm">
              {facts
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label}>
                    <dt className="field-label">{label}</dt>
                    <dd className="mt-0.5 font-medium text-ink-strong tabular-nums">{value}</dd>
                  </div>
                ))}
            </dl>
            {uniprot && (
              <a
                href={`https://alphafold.ebi.ac.uk/entry/${encodeURIComponent(uniprot)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center gap-1 rounded-sm text-sm font-medium text-brand underline underline-offset-4 outline-none hover:text-brand-hover focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                Open in AlphaFold DB
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      )}

      {(report.others.length > 0 || report.disclaimer) && (
        <div className="rounded-lg border border-ink/10 bg-page p-4 sm:p-5">
          <h4 className="mb-3 text-sm font-semibold text-ink-strong">Full report</h4>
          <div className="space-y-4">
            {report.others.map((section) => (
              <div key={section.title}>
                <h5 className="field-label mb-1">
                  {section.title}
                </h5>
                <p className="text-sm leading-relaxed whitespace-pre-wrap text-ink">
                  {section.body}
                </p>
              </div>
            ))}
          </div>
          {report.disclaimer && (
            <p className="mt-4 text-xs text-ink/75">{report.disclaimer}</p>
          )}
        </div>
      )}

      <details className="rounded-lg border border-ink/10 px-4 py-3">
        <summary className="cursor-pointer rounded-sm text-sm font-medium text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          Agent tool calls ({steps.length})
        </summary>
        <div className="mt-3 space-y-3">
          {steps.map((step, i) => {
            const data = (step.result as Data | null) ?? {};
            return (
              <div
                key={i}
                className="rounded-lg border border-ink/10 bg-page p-3"
              >
                <h4 className="mb-2 text-sm font-semibold text-ink-strong">
                  {i + 1}. {TOOL_LABELS[step.tool] ?? step.tool}
                </h4>
                {"error" in data ? (
                  <p className="text-xs text-ink/75">
                    not available: {formatValue(data.error)}
                  </p>
                ) : (
                  <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-xs">
                    {Object.entries(data).map(([key, value]) => (
                      <div key={key} className="contents">
                        <dt className="font-mono text-ink/75">{key}</dt>
                        <dd className="break-all text-ink">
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

/** Form that sends a variant to the agent and shows the resulting report. */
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

  /** Validates the inputs and runs the agent investigation. */
  const handleInvestigate = async () => {
    const pos = parseInt(position, 10);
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
    <Card className="relative overflow-hidden border-brand/20 shadow-[0_1px_2px_rgb(28_21_51/0.06),0_16px_40px_-12px_rgb(76_0_255/0.32)]">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand to-brand-pink" aria-hidden="true" />
      <CardHeader>
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
            <Bot className="size-5" aria-hidden="true" />
          </span>
          <CardTitle className="text-lg">
            Investigate variant
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <p className="mb-5 text-sm text-ink/80">
          A Google ADK agent combines Evo2, ClinVar, Ensembl VEP, AlphaFold and
          AlphaMissense into one report for <span className="font-mono">{chromosome}</span>.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="field-label mb-1.5 block">
              Position
            </label>
            <Input
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              className="w-36 font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="field-label mb-1.5 block">
              Alternative (variant)
            </label>
            <Input
              value={alternative}
              onChange={(e) => setAlternative(e.target.value.toUpperCase())}
              className="w-36 font-mono"
              placeholder="e.g., T"
              maxLength={1}
            />
          </div>
          <Button
            disabled={isRunning}
            onClick={handleInvestigate}
            className="cursor-pointer bg-gradient-to-r from-brand to-brand-pink px-5 text-white hover:from-brand-hover hover:to-brand-pink/90"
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
          <div className="mt-5 rounded-lg border border-brand/15 bg-brand/[0.03] p-4">
            <p className="mb-2 text-sm font-medium text-ink-strong">
              The agent is consulting:
            </p>
            <ul className="grid gap-1.5 text-sm text-ink sm:grid-cols-2">
              {SOURCES.map((source) => (
                <li key={source} className="flex items-center gap-2">
                  <span className="size-2 rounded-full bg-brand motion-safe:animate-pulse" />
                  {source}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink/75">
              This can take a few minutes while the GPU models cold-start.
            </p>
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {result && <Results result={result} />}
      </CardContent>
    </Card>
  );
}
