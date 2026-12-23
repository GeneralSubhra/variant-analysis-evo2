import { EVO2_CALIBRATION_NOTE, type ClinvarVariant } from "~/utils/genome-api";
import { Button } from "./ui/button";
import { Check, ExternalLink, Shield, X } from "lucide-react";
import {
    getClassificationColorClasses,
    getNucleotideColorClass,
} from "~/utils/coloring-utils";

/** Modal that compares a variant's ClinVar classification with its Evo2 prediction. */
export function VariantComparisonModal({
    comparisonVariant,
    onClose,
}: {
    comparisonVariant: ClinvarVariant | null;
    onClose: () => void;
}) {
    if (!comparisonVariant?.evo2Result) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-strong/40 p-4 backdrop-blur-sm">
            <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-2xl">
                {/* Modal header */}
                <div className="border-b border-ink/10 p-5">
                    <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold text-ink-strong">
                            Variant Analysis Comparison
                        </h3>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={onClose}
                            aria-label="Close"
                            className="size-8 cursor-pointer p-0 text-ink/75 hover:bg-brand-soft hover:text-ink-strong"
                        >
                            <X className="size-4" />
                        </Button>
                    </div>
                </div>

                {/* Modal content */}
                <div className="p-5">
                    {comparisonVariant.evo2Result && (
                        <div className="space-y-6">
                            <div className="rounded-lg border border-ink/10 bg-page p-4">
                                <h4 className="mb-3 text-sm font-semibold text-ink-strong">
                                    Variant Information
                                </h4>
                                <div className="grid gap-4 md:grid-cols-2">
                                    <div>
                                        <div className="space-y-2">
                                            <div className="flex">
                                                <span className="w-28 shrink-0 text-sm text-ink/75">
                                                    Position:
                                                </span>
                                                <span className="font-mono text-sm tabular-nums">
                                                    {comparisonVariant.location}
                                                </span>
                                            </div>
                                            <div className="flex">
                                                <span className="w-28 shrink-0 text-sm text-ink/75">
                                                    Type:
                                                </span>
                                                <span className="text-sm">
                                                    {comparisonVariant.variation_type}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    <div>
                                        <div className="space-y-2">
                                            <div className="flex">
                                                <span className="w-28 shrink-0 text-sm text-ink/75">
                                                    Variant:
                                                </span>
                                                <span className="font-mono text-sm">
                                                    {(() => {
                                                        const ref = comparisonVariant.reference;
                                                        const alt = comparisonVariant.alternative;
                                                        if (ref && alt) {
                                                            return (
                                                                <>
                                                                    <span
                                                                        className={getNucleotideColorClass(ref)}
                                                                    >
                                                                        {ref}
                                                                    </span>
                                                                    <span>{">"}</span>
                                                                    <span
                                                                        className={getNucleotideColorClass(alt)}
                                                                    >
                                                                        {alt}
                                                                    </span>
                                                                </>
                                                            );
                                                        }
                                                        return comparisonVariant.title;
                                                    })()}
                                                </span>
                                            </div>
                                            <div className="flex items-center">
                                                <span className="w-28 shrink-0 text-sm text-ink/75">
                                                    ClinVar ID:
                                                </span>
                                                <a
                                                    href={`https://www.ncbi.nlm.nih.gov/clinvar/variation/${comparisonVariant.clinvar_id}`}
                                                    className="font-mono text-sm text-brand underline underline-offset-4 hover:text-brand-hover"
                                                    target="_blank" rel="noopener noreferrer"
                                                >
                                                    {comparisonVariant.clinvar_id}
                                                </a>
                                                <ExternalLink className="ml-1 inline-block size-3 text-brand" />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Variant results */}
                            <div>
                                <h4 className="mb-3 text-sm font-semibold text-ink-strong">
                                    Analysis Comparison
                                </h4>
                                <div className="rounded-lg border border-ink/10 bg-white p-4">
                                    <div className="grid gap-4 md:grid-cols-2">
                                        {/* ClinVar Assesment */}
                                        <div className="rounded-lg bg-page p-4">
                                            <h5 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-strong">
                                                <span className="flex size-5 items-center justify-center rounded-full bg-ink/10">
                                                    <span className="size-3 rounded-full bg-ink"></span>
                                                </span>
                                                ClinVar Assessment
                                            </h5>
                                            <div className="mt-2">
                                                <div
                                                    className={`w-fit rounded-md px-2 py-1 text-xs font-medium ${getClassificationColorClasses(comparisonVariant.classification)}`}
                                                >
                                                    {comparisonVariant.classification ||
                                                        "Unknown significance"}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Evo2 Prediction */}
                                        <div className="rounded-lg bg-page p-4">
                                            <h5 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-strong">
                                                <span className="flex size-5 items-center justify-center rounded-full bg-ink/10">
                                                    <span className="size-3 rounded-full bg-[#de8246]"></span>
                                                </span>
                                                Evo2 Prediction
                                            </h5>
                                            <div className="mt-2">
                                                <div
                                                    className={`flex w-fit items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${getClassificationColorClasses(comparisonVariant.evo2Result.prediction)}`}
                                                >
                                                    <Shield className="size-3" />
                                                    {comparisonVariant.evo2Result.prediction}
                                                </div>
                                            </div>
                                            {/* Delta score */}
                                            <div className="mt-3">
                                                <div className="field-label mb-1">
                                                    Delta Likelihood Score:
                                                </div>
                                                <div className="font-mono text-base font-semibold tabular-nums">
                                                    {comparisonVariant.evo2Result.delta_score.toFixed(6)}
                                                </div>
                                                <div className="text-xs text-ink/75">
                                                    {comparisonVariant.evo2Result.delta_score < 0
                                                        ? "Negative score indicates loss of function"
                                                        : "Positive score indicated gain/neutral function"}
                                                </div>
                                            </div>
                                            {/* Confidence bar */}
                                            <div className="mt-3">
                                                <div className="field-label mb-1">
                                                    Confidence:
                                                </div>
                                                <div className="mt-1 h-2 w-full rounded-full bg-ink/10">
                                                    <div
                                                        className={`h-2 rounded-full ${comparisonVariant.evo2Result.prediction.includes("pathogenic") ? "bg-red-600" : "bg-green-600"}`}
                                                        style={{
                                                            width: `${Math.min(100, comparisonVariant.evo2Result.classification_confidence * 100)}%`,
                                                        }}
                                                    ></div>
                                                </div>
                                                <div className="mt-1 text-right font-mono text-xs text-ink/75 tabular-nums">
                                                    {Math.round(
                                                        comparisonVariant.evo2Result
                                                            .classification_confidence * 100,
                                                    )}
                                                    %
                                                </div>
                                            </div>
                                            <p className="mt-3 text-xs text-ink/75">
                                                {EVO2_CALIBRATION_NOTE}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Assesment Agreement */}
                                    <div className="mt-4 rounded-lg border border-ink/10 p-3 text-sm leading-relaxed">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className={`flex size-5 items-center justify-center rounded-full ${comparisonVariant.classification.toLowerCase() === comparisonVariant.evo2Result.prediction.toLowerCase() ? "bg-green-100" : "bg-yellow-100"}`}
                                            >
                                                {comparisonVariant.classification.toLowerCase() ===
                                                    comparisonVariant.evo2Result.prediction.toLowerCase() ? (
                                                    <Check className="size-3 text-green-600" />
                                                ) : (
                                                    <span className="flex size-3 items-center justify-center text-yellow-600">
                                                        <p>!</p>
                                                    </span>
                                                )}
                                            </span>
                                            <span className="font-medium text-ink">
                                                {comparisonVariant.classification.toLowerCase() ===
                                                    comparisonVariant.evo2Result.prediction.toLowerCase()
                                                    ? "Evo2 prediction agrees with ClinVar classification"
                                                    : "Evo2 prediction differs from ClinVar classification"}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Modal footer */}
                <div className="flex justify-end border-t border-ink/10 bg-page p-4">
                    <Button
                        variant="outline"
                        onClick={onClose}
                        className="cursor-pointer border-ink/20 bg-white text-ink hover:bg-brand-soft"
                    >
                        Close
                    </Button>
                </div>
            </div>
        </div>
    );
}