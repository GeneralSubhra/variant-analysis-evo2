"use client";

import {
    analyzeVariantWithAPI,
    CLINVAR_SIGNIFICANCE,
    type ClinvarFilter,
    type ClinvarVariant,
    type GeneFromSearch,
} from "~/utils/genome-api";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "./ui/select";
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
import {
    BarChart2,
    ExternalLink,
    RefreshCw,
    Search,
    Shield,
    Zap,
} from "lucide-react";
import { getClassificationColorClasses } from "~/utils/coloring-utils";

/** Table of the gene's ClinVar variants, with filters and Evo2 scoring per variant. */
export default function KnownVariants({
    refreshVariants,
    loadMoreVariants,
    clinvarTotal,
    clinvarFilter,
    onClinvarFilterChange,
    showComparison,
    updateClinvarVariant,
    clinvarVariants,
    isLoadingClinvar,
    clinvarError,
    genomeId,
    gene,
}: {
    refreshVariants: () => void;
    loadMoreVariants: () => void;
    clinvarTotal: number;
    clinvarFilter: ClinvarFilter;
    onClinvarFilterChange: (filter: ClinvarFilter) => void;
    showComparison: (variant: ClinvarVariant) => void;
    updateClinvarVariant: (id: string, newVariant: ClinvarVariant) => void;
    clinvarVariants: ClinvarVariant[];
    isLoadingClinvar: boolean;
    clinvarError: string | null;
    genomeId: string;
    gene: GeneFromSearch;
}) {
    /** Scores one ClinVar SNV with Evo2 and stores the result on the variant. */
    const analyzeVariant = async (variant: ClinvarVariant) => {
        const position = parseInt(variant.location.replaceAll(",", ""), 10);
        const { alternative } = variant;
        if (isNaN(position) || !alternative || !/^[ACGT]$/.test(alternative)) {
            return;
        }

        updateClinvarVariant(variant.clinvar_id, {
            ...variant,
            isAnalyzing: true,
        });

        try {
            const data = await analyzeVariantWithAPI({
                position,
                alternative,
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
                    <RefreshCw className="size-4" />
                    Refresh
                </Button>
            </CardHeader>
            <CardContent>
                <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
                        <input
                            type="checkbox"
                            className="size-4 cursor-pointer accent-brand"
                            checked={clinvarFilter.snvOnly}
                            onChange={(e) =>
                                onClinvarFilterChange({
                                    ...clinvarFilter,
                                    snvOnly: e.target.checked,
                                })
                            }
                        />
                        Single-nucleotide variants only
                    </label>
                    <Select
                        value={clinvarFilter.significance}
                        onValueChange={(value) =>
                            onClinvarFilterChange({
                                ...clinvarFilter,
                                significance: value as ClinvarFilter["significance"],
                            })
                        }
                    >
                        <SelectTrigger
                            aria-label="Clinical significance"
                            className="w-56 cursor-pointer bg-white"
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {Object.entries(CLINVAR_SIGNIFICANCE).map(([value, label]) => (
                                <SelectItem key={value} value={value}>
                                    {label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {clinvarVariants.length > 0 && (
                        <span className="text-xs text-ink/75 tabular-nums sm:ml-auto">
                            Showing {clinvarVariants.length.toLocaleString()} of{" "}
                            {clinvarTotal.toLocaleString()}
                        </span>
                    )}
                </div>

                {clinvarError && (
                    <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                        {clinvarError}
                    </div>
                )}

                {isLoadingClinvar && clinvarVariants.length === 0 ? (
                    <div className="flex h-48 items-center justify-center rounded-lg border border-ink/10">
                        <div className="size-6 animate-spin rounded-full border-2 border-ink/30 border-t-ink"></div>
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
                                                            "noopener,noreferrer",
                                                        )
                                                    }
                                                >
                                                    View in ClinVar
                                                    <ExternalLink className="inline-block size-4" />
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
                                                        <Shield className="size-3" />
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
                                                                    <span className="mr-1 inline-block size-3 animate-spin rounded-full border-2 border-ink/30 border-t-ink"></span>
                                                                    Analyzing...
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Zap className="mr-1 inline-block size-4" />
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
                                                            <BarChart2 className="mr-1 inline-block size-4" />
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
                        {clinvarVariants.length < clinvarTotal && (
                            <div className="flex justify-center border-t border-ink/10 p-3">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="cursor-pointer border-ink/20 bg-white text-ink hover:bg-brand-soft"
                                    disabled={isLoadingClinvar}
                                    onClick={loadMoreVariants}
                                >
                                    {isLoadingClinvar ? "Loading…" : "Load more variants"}
                                </Button>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed border-ink/20 text-center">
                        <Search className="mb-3 size-8 text-ink/30" />
                        <p className="text-sm text-ink/75">
                            No ClinVar variants match these filters.
                        </p>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}