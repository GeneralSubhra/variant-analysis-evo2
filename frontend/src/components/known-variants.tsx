"use client";

import {
    analyzeVariantWithAPI,
    type ClinvarVariant,
    type GeneFromSearch,
} from "~/utils/genome-api";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "./ui/table";
import { Viaoda_Libre } from "next/font/google";
import {
    BarChart2,
    ExternalLink,
    RefreshCw,
    Search,
    Shield,
    Zap,
} from "lucide-react";
import { getClassificationColorClasses } from "~/utils/coloring-utils";

export default function KnownVariants({
    refreshVariants,
    showComparison,
    updateClinvarVariant,
    clinvarVariants,
    isLoadingClinvar,
    clinvarError,
    genomeId,
    gene,
}: {
    refreshVariants: () => void;
    showComparison: (variant: ClinvarVariant) => void;
    updateClinvarVariant: (id: string, newVariant: ClinvarVariant) => void;
    clinvarVariants: ClinvarVariant[];
    isLoadingClinvar: boolean;
    clinvarError: string | null;
    genomeId: string;
    gene: GeneFromSearch;
}) {
    const analyzeVariant = async (variant: ClinvarVariant) => {
        let variantDetails = null;
        const position = variant.location
            ? parseInt(variant.location.replaceAll(",", ""))
            : null;

        const refAltMatch = variant.title.match(/(\w)>(\w)/);

        if (refAltMatch && refAltMatch.length === 3) {
            variantDetails = {
                position,
                reference: refAltMatch[1],
                alternative: refAltMatch[2],
            };
        }

        if (
            !variantDetails ||
            !variantDetails.position ||
            !variantDetails.reference ||
            !variantDetails.alternative
        ) {
            return;
        }

        updateClinvarVariant(variant.clinvar_id, {
            ...variant,
            isAnalyzing: true,
        });

        try {
            const data = await analyzeVariantWithAPI({
                position: variantDetails.position,
                alternative: variantDetails.alternative,
                genomeId: genomeId,
                chromosome: gene.chrom,
            });

            const updatedVariant: ClinvarVariant = {
                ...variant,
                isAnalyzing: false,
                evo2Result: data,
            };

            updateClinvarVariant(variant.clinvar_id, updatedVariant);

            showComparison(updatedVariant);
        } catch (error) {
            updateClinvarVariant(variant.clinvar_id, {
                ...variant,
                isAnalyzing: false,
                evo2Error: error instanceof Error ? error.message : "Analysis failed",
            });
        }
    };
    return (
        <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
                <CardTitle>
                    Known Variants in Gene from ClinVar
                </CardTitle>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={refreshVariants}
                    disabled={isLoadingClinvar}
                    className="cursor-pointer border-ink/20 bg-white text-ink hover:bg-brand-soft"
                >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                </Button>
            </CardHeader>
            <CardContent>
                {clinvarError && (
                    <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                        {clinvarError}
                    </div>
                )}

                {isLoadingClinvar ? (
                    <div className="flex h-48 items-center justify-center rounded-lg border border-ink/10">
                        <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink/30 border-t-ink"></div>
                    </div>
                ) : clinvarVariants.length > 0 ? (
                    <div className="h-96 max-h-96 overflow-y-auto rounded-lg border border-ink/10">
                        <Table>
                            <TableHeader className="sticky top-0 z-10">
                                <TableRow className="bg-brand-soft hover:bg-brand-soft">
                                    <TableHead className="field-label h-10 bg-brand-soft px-4">
                                        Variant
                                    </TableHead>
                                    <TableHead className="field-label h-10 bg-brand-soft px-4">
                                        Type
                                    </TableHead>
                                    <TableHead className="field-label h-10 bg-brand-soft px-4">
                                        Clinical Significance
                                    </TableHead>
                                    <TableHead className="field-label h-10 bg-brand-soft px-4">
                                        Actions
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {clinvarVariants.map((variant) => (
                                    <TableRow
                                        key={variant.clinvar_id}
                                        className="border-b border-ink/10 hover:bg-brand-soft/40"
                                    >
                                        <TableCell className="min-w-40 px-4 py-3 whitespace-normal">
                                            <div className="text-sm font-medium [overflow-wrap:anywhere] text-ink-strong">
                                                {variant.title}
                                            </div>
                                            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink/75">
                                                <p>Location: <span className="font-mono tabular-nums">{variant.location}</span></p>
                                                <Button
                                                    variant="link"
                                                    size="sm"
                                                    className="h-6 cursor-pointer px-0 text-xs text-brand underline-offset-4 hover:text-brand-hover hover:underline"
                                                    onClick={() =>
                                                        window.open(
                                                            `https://www.ncbi.nlm.nih.gov/clinvar/variation/${variant.clinvar_id}`,
                                                            "_blank",
                                                        )
                                                    }
                                                >
                                                    View in ClinVar
                                                    <ExternalLink className="inline-block h-3 w-3" />
                                                </Button>
                                            </div>
                                        </TableCell>
                                        <TableCell className="min-w-24 px-4 py-3 text-sm whitespace-normal text-ink">
                                            {variant.variation_type}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-xs whitespace-normal">
                                            <div
                                                className={`w-fit max-w-48 rounded-md px-2 py-1 font-medium ${getClassificationColorClasses(variant.classification)}`}
                                            >
                                                {variant.classification || "Unknown"}
                                            </div>
                                            {variant.evo2Result && (
                                                <div className="mt-2">
                                                    <div
                                                        className={`flex w-fit items-center gap-1 rounded-md px-2 py-1 text-center ${getClassificationColorClasses(variant.evo2Result.prediction)}`}
                                                    >
                                                        <Shield className="h-3 w-3" />
                                                        <span>Evo2: {variant.evo2Result.prediction}</span>
                                                    </div>
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-xs">
                                            <div className="flex flex-col items-end gap-1">
                                                {variant.variation_type
                                                    .toLowerCase()
                                                    .includes("single nucleotide") ? (
                                                    !variant.evo2Result ? (
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className="cursor-pointer border-ink/20 bg-white px-3 text-xs text-ink hover:bg-brand-soft"
                                                            disabled={variant.isAnalyzing}
                                                            onClick={() => analyzeVariant(variant)}
                                                        >
                                                            {variant.isAnalyzing ? (
                                                                <>
                                                                    <span className="mr-1 inline-block h-3 w-3 animate-spin rounded-full border-2 border-ink/30 border-t-ink"></span>
                                                                    Analyzing...
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Zap className="mr-1 inline-block h-3 w-3" />
                                                                    Analyze with Evo2
                                                                </>
                                                            )}
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className="cursor-pointer border-green-200 bg-green-50 px-3 text-xs text-green-700 hover:bg-green-100"
                                                            onClick={() => showComparison(variant)}
                                                        >
                                                            <BarChart2 className="mr-1 inline-block h-3 w-3" />
                                                            Compare Results
                                                        </Button>
                                                    )
                                                ) : null}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                ) : (
                    <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed border-ink/20 text-center">
                        <Search className="mb-3 h-8 w-8 text-ink/30" />
                        <p className="text-sm text-ink/75">
                            No ClinVar variants found for this gene.
                        </p>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}