"use client";

import {
    type AnalysisResult,
    analyzeVariantWithAPI,
    type ClinvarVariant,
    type GeneBounds,
    type GeneFromSearch,
} from "~/utils/genome-api";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import React, {
    forwardRef,
    useEffect,
    useImperativeHandle,
    useRef,
    useState,
} from "react";
import {
    getClassificationColorClasses,
    getNucleotideColorClass,
} from "~/utils/coloring-utils";
import { Button } from "./ui/button";
import { match } from "node:assert";
import { Zap } from "lucide-react";

export interface VariantAnalysisHandle {
    focusAlternativeInput: () => void;
}

interface VariantAnalysisProps {
    gene: GeneFromSearch;
    genomeId: string;
    chromosome: string;
    clinvarVariants: Array<ClinvarVariant>;
    referenceSequence: string | null;
    sequencePosition: number | null;
    geneBounds: GeneBounds | null;
}

const VariantAnalysis = forwardRef<VariantAnalysisHandle, VariantAnalysisProps>(
    (
        {
            gene,
            genomeId,
            chromosome,
            clinvarVariants = [],
            referenceSequence,
            sequencePosition,
            geneBounds,
        }: VariantAnalysisProps,
        ref,
    ) => {
        const [variantPosition, setVariantPosition] = useState<string>(
            geneBounds?.min?.toString() || "",
        );
        const [variantReference, setVariantReference] = useState("");
        const [variantAlternative, setVariantAlternative] = useState("");
        const [variantResult, setVariantResult] = useState<AnalysisResult | null>(
            null,
        );
        const [isAnalyzing, setIsAnalyzing] = useState(false);
        const [variantError, setVariantError] = useState<string | null>(null);
        const alternativeInputRef = useRef<HTMLInputElement>(null);

        useImperativeHandle(ref, () => ({
            focusAlternativeInput: () => {
                if (alternativeInputRef.current) {
                    alternativeInputRef.current.focus();
                }
            },
        }));

        useEffect(() => {
            if (sequencePosition && referenceSequence) {
                setVariantPosition(String(sequencePosition));
                setVariantReference(referenceSequence);
            }
        }, [sequencePosition, referenceSequence]);

        const handlePositionChange = (e: React.ChangeEvent<HTMLInputElement>) => {
            setVariantPosition(e.target.value);
            setVariantReference("");
        };

        const handleVariantSubmit = async (pos: string, alt: string) => {
            const position = parseInt(pos);
            if (isNaN(position)) {
                setVariantError("Please enter a valid position number");
                return;
            }

            const validNucleotides = /^[ATGC]$/;
            if (!validNucleotides.test(alt)) {
                setVariantError("Nucleotides must be A, C, G or T");
                return;
            }

            setIsAnalyzing(true);
            setVariantError(null);

            try {
                const data = await analyzeVariantWithAPI({
                    position,
                    alternative: alt,
                    genomeId,
                    chromosome,
                });
                setVariantResult(data);
            } catch (err) {
                console.error(err);
                setVariantError("Failed to analyze variant");
            } finally {
                setIsAnalyzing(false);
            }
        };

        return (
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                            <Zap className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <CardTitle>
                            Variant Analysis
                        </CardTitle>
                    </div>
                </CardHeader>
                <CardContent>
                    <p className="mb-5 text-sm text-ink/80">
                        Predict the impact of genetic variants using the Evo2 deep learning
                        model.
                    </p>
                    <div className="flex flex-wrap items-end gap-4">
                        <div>
                            <label className="field-label mb-1.5 block">
                                Position
                            </label>
                            <Input
                                value={variantPosition}
                                onChange={handlePositionChange}
                                className="w-36 font-mono tabular-nums"
                            />
                        </div>
                        <div>
                            <label className="field-label mb-1.5 block">
                                Alternative (variant)
                            </label>
                            <Input
                                ref={alternativeInputRef}
                                value={variantAlternative}
                                onChange={(e) =>
                                    setVariantAlternative(e.target.value.toUpperCase())
                                }
                                className="w-36 font-mono"
                                placeholder="e.g., T"
                                maxLength={1}
                            />
                        </div>
                        {variantReference && (
                            <div className="flex h-9 items-center gap-2 text-sm text-ink">
                                <span>Substitution</span>
                                <span
                                    className={`font-mono font-semibold ${getNucleotideColorClass(variantReference)}`}
                                >
                                    {variantReference}
                                </span>
                                <span>→</span>
                                <span
                                    className={`font-mono font-semibold ${getNucleotideColorClass(variantAlternative)}`}
                                >
                                    {variantAlternative ? variantAlternative : "?"}
                                </span>
                            </div>
                        )}
                        <Button
                            disabled={isAnalyzing || !variantPosition || !variantAlternative}
                            className="cursor-pointer"
                            onClick={() =>
                                handleVariantSubmit(
                                    variantPosition.replaceAll(",", ""),
                                    variantAlternative,
                                )
                            }
                        >
                            {isAnalyzing ? (
                                <>
                                    <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent align-middle"></span>
                                    Analyzing...
                                </>
                            ) : (
                                "Analyze variant"
                            )}
                        </Button>
                    </div>

                    {variantPosition &&
                        clinvarVariants
                            .filter(
                                (variant) =>
                                    variant?.variation_type
                                        ?.toLowerCase()
                                        .includes("single nucleotide") &&
                                    parseInt(variant?.location?.replaceAll(",", "")) ===
                                    parseInt(variantPosition.replaceAll(",", "")),
                            )
                            .map((matchedVariant) => {
                                const refAltMatch = matchedVariant.title.match(/(\w)>(\w)/);

                                let ref = null;
                                let alt = null;
                                if (refAltMatch && refAltMatch.length === 3) {
                                    ref = refAltMatch[1];
                                    alt = refAltMatch[2];
                                }

                                if (!ref || !alt) return null;

                                return (
                                    <div
                                        key={matchedVariant.clinvar_id}
                                        className="mt-5 rounded-lg border border-ink/10 bg-page p-4"
                                    >
                                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                            <h4 className="text-sm font-semibold text-ink-strong">
                                                Known Variant Detected
                                            </h4>
                                            <span className="font-mono text-xs text-ink/75 tabular-nums">
                                                Position: {matchedVariant.location}
                                            </span>
                                        </div>

                                        <div className="grid gap-4 md:grid-cols-2">
                                            <div>
                                                <div className="field-label mb-1">
                                                    Variant Details
                                                </div>
                                                <div className="text-sm break-words">{matchedVariant.title}</div>
                                                <div className="mt-2 text-sm tabular-nums">
                                                    {gene?.symbol} {variantPosition}{" "}
                                                    <span className="font-mono">
                                                        <span className={getNucleotideColorClass(ref)}>
                                                            {ref}
                                                        </span>
                                                        <span>{">"}</span>
                                                        <span className={getNucleotideColorClass(alt)}>
                                                            {alt}
                                                        </span>
                                                    </span>
                                                </div>
                                                <div className="mt-3 text-xs text-ink/75">
                                                    ClinVar classification
                                                    <span
                                                        className={`ml-1 rounded-md px-2 py-0.5 font-medium ${getClassificationColorClasses(matchedVariant.classification)}`}
                                                    >
                                                        {matchedVariant.classification || "Unknown"}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="flex items-center md:justify-end">
                                                <Button
                                                    disabled={isAnalyzing}
                                                    variant="outline"
                                                    size="sm"
                                                    className="cursor-pointer border-ink/20 bg-white text-ink hover:bg-brand-soft"
                                                    onClick={() => {
                                                        setVariantAlternative(alt);
                                                        handleVariantSubmit(
                                                            variantPosition.replaceAll(",", ""),
                                                            alt,
                                                        );
                                                    }}
                                                >
                                                    {isAnalyzing ? (
                                                        <>
                                                            <span className="mr-1 inline-block h-3 w-3 animate-spin rounded-full border-2 border-ink/30 border-t-ink align-middle"></span>
                                                            Analyzing...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Zap className="mr-1 inline-block h-3 w-3" />
                                                            Analyze this Variant
                                                        </>
                                                    )}
                                                </Button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })[0]}
                    {variantError && (
                        <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                            {variantError}
                        </div>
                    )}
                    {variantResult && (
                        <div className="mt-6 rounded-lg border border-ink/10 bg-page p-4 sm:p-5">
                            <h4 className="mb-4 text-sm font-semibold text-ink-strong">
                                Analysis Result
                            </h4>
                            <div className="grid gap-4 md:grid-cols-2">
                                <div>
                                    <div className="mb-4">
                                        <div className="field-label mb-1">
                                            Variant
                                        </div>
                                        <div className="text-sm tabular-nums">
                                            {gene?.symbol} {variantResult.position}{" "}
                                            <span className="font-mono">
                                                {variantResult.reference}
                                                {">"}
                                                {variantResult.alternative}
                                            </span>
                                        </div>
                                    </div>
                                    <div>
                                        <div className="field-label mb-1">
                                            Delta likelihood score
                                        </div>
                                        <div className="font-mono text-base font-semibold tabular-nums">
                                            {variantResult.delta_score.toFixed(6)}
                                        </div>
                                        <div className="text-xs text-ink/75">
                                            Negative score indicates loss of function
                                        </div>
                                    </div>
                                </div>
                                <div>
                                    <div className="field-label mb-1">
                                        Prediction
                                    </div>
                                    <div
                                        className={`inline-block rounded-md px-3 py-1 text-sm font-medium ${getClassificationColorClasses(variantResult.prediction)}`}
                                    >
                                        {variantResult.prediction}
                                    </div>
                                    <div className="mt-4">
                                        <div className="field-label">
                                            Confidence
                                        </div>
                                        <div className="mt-1.5 h-2 w-full rounded-full bg-ink/10">
                                            <div
                                                className={`h-2 rounded-full ${variantResult.prediction.includes("pathogenic") ? "bg-red-600" : "bg-green-600"}`}
                                                style={{
                                                    width: `${Math.min(100, variantResult.classification_confidence * 100)}%`,
                                                }}
                                            ></div>
                                        </div>
                                        <div className="mt-1 text-right font-mono text-xs text-ink/75 tabular-nums">
                                            {Math.round(
                                                variantResult.classification_confidence * 100,
                                            )}
                                            %
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        );
    },
);

export default VariantAnalysis;