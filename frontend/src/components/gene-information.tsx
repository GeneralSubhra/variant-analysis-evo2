import type {
    GeneBounds,
    GeneDetailsFromSearch,
    GeneFromSearch,
} from "~/utils/genome-api";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { ExternalLink } from "lucide-react";

/** Summary card for the selected gene: identifiers, genomic position and NCBI description. */
export function GeneInformation({
    gene,
    geneDetail,
    geneBounds,
}: {
    gene: GeneFromSearch;
    geneDetail: GeneDetailsFromSearch | null;
    geneBounds: GeneBounds | null;
}) {
    return (
        <Card>
            <CardHeader>
                <CardTitle>
                    Gene Information
                </CardTitle>
            </CardHeader>
            <CardContent>
                <div className="grid gap-6 md:grid-cols-2">
                    <div className="space-y-3">
                        <div className="flex">
                            <span className="w-28 shrink-0 text-sm text-ink/75">
                                Symbol:
                            </span>
                            <span className="font-mono text-sm font-semibold">{gene.symbol}</span>
                        </div>
                        <div className="flex">
                            <span className="w-28 shrink-0 text-sm text-ink/75">
                                Name:
                            </span>
                            <span className="text-sm">{gene.name}</span>
                        </div>
                        {gene.description && gene.description !== gene.name && (
                            <div className="flex">
                                <span className="w-28 shrink-0 text-sm text-ink/75">
                                    Description:
                                </span>
                                <span className="text-sm">{gene.description}</span>
                            </div>
                        )}
                        <div className="flex">
                            <span className="w-28 shrink-0 text-sm text-ink/75">
                                Chromosome:
                            </span>
                            <span className="font-mono text-sm">{gene.chrom}</span>
                        </div>
                        {geneBounds && (
                            <div className="flex">
                                <span className="w-28 shrink-0 text-sm text-ink/75">
                                    Position:
                                </span>
                                <span className="font-mono text-sm tabular-nums">
                                    {Math.min(geneBounds.min, geneBounds.max).toLocaleString()} -{" "}
                                    {Math.max(geneBounds.min, geneBounds.max).toLocaleString()} (
                                    {Math.abs(
                                        geneBounds.max - geneBounds.min + 1,
                                    ).toLocaleString()}{" "}
                                    bp)
                                    {geneDetail?.genomicinfo?.[0]?.strand === "-" &&
                                        " (reverse strand)"}
                                </span>
                            </div>
                        )}
                    </div>
                    <div className="space-y-3">
                        {gene.gene_id && (
                            <div className="flex">
                                <span className="w-28 shrink-0 text-sm text-ink/75">
                                    Gene ID:
                                </span>
                                <span className="text-sm">
                                    <a
                                        href={`https://www.ncbi.nlm.nih.gov/gene/${gene.gene_id}`}
                                        target="_blank" rel="noopener noreferrer"
                                        className="flex items-center rounded-sm font-mono text-brand underline underline-offset-4 outline-none hover:text-brand-hover focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                    >
                                        {gene.gene_id}
                                        <ExternalLink className="ml-1 inline-block size-3" />
                                    </a>
                                </span>
                            </div>
                        )}
                        {geneDetail?.organism && (
                            <div className="flex">
                                <span className="w-28 shrink-0 text-sm text-ink/75">
                                    Organism:
                                </span>
                                <span className="text-sm">
                                    {geneDetail.organism.scientificname}{" "}
                                    {geneDetail.organism.commonname &&
                                        ` (${geneDetail.organism.commonname})`}
                                </span>
                            </div>
                        )}

                        {geneDetail?.summary && (
                            <div className="mt-5">
                                <h3 className="field-label mb-2">
                                    Summary:
                                </h3>
                                <p className="text-sm leading-relaxed text-ink">
                                    {geneDetail.summary}
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}