"use client";

import {
  fetchGeneDetails,
  fetchGeneSequence as apiFetchGeneSequence,
  fetchClinvarVariants as apiFetchClinvarVariants,
  type GeneBounds,
  type GeneDetailsFromSearch,
  type GeneFromSearch,
  type ClinvarVariant,
  type ClinvarFilter,
} from "~/utils/genome-api";
import { Button } from "./ui/button";
import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GeneInformation } from "./gene-information";
import { GeneSequence } from "./gene-sequence";
import KnownVariants from "./known-variants";
import { VariantComparisonModal } from "./variant-comparison-modal";
import VariantInvestigator from "./variant-investigator";
import VariantAnalysis, {
  type VariantAnalysisHandle,
} from "./variant-analysis";

/** Detail view for one gene: information, sequence browser, known ClinVar variants, Evo2 analysis and the agent investigator. */
export default function GeneViewer({
  gene,
  genomeId,
  onClose,
}: {
  gene: GeneFromSearch;
  genomeId: string;
  onClose: () => void;
}) {
  const [geneSequence, setGeneSequence] = useState("");
  const [geneDetail, setGeneDetail] = useState<GeneDetailsFromSearch | null>(
    null,
  );
  const [geneBounds, setGeneBounds] = useState<GeneBounds | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [startPosition, setStartPosition] = useState<string>("");
  const [endPosition, setEndPosition] = useState<string>("");
  const [isLoadingSequence, setIsLoadingSequence] = useState(false);

  const [clinvarVariants, setClinvarVariants] = useState<ClinvarVariant[]>([]);
  const [isLoadingClinvar, setIsLoadingClinvar] = useState(false);
  const [clinvarError, setClinvarError] = useState<string | null>(null);
  const [clinvarTotal, setClinvarTotal] = useState(0);
  const [clinvarFilter, setClinvarFilter] = useState<ClinvarFilter>({
    snvOnly: true, // only single-nucleotide variants can be scored
    significance: "all",
  });
  const clinvarRequest = useRef(0);

  const [actualRange, setActualRange] = useState<{
    start: number;
    end: number;
  } | null>(null);

  const [comparisonVariant, setComparisonVariant] =
    useState<ClinvarVariant | null>(null);

  const [activeSequencePosition, setActiveSequencePosition] = useState<
    number | null
  >(null);
  const [activeReferenceNucleotide, setActiveReferenceNucleotide] = useState<
    string | null
  >(null);

  const variantAnalysisRef = useRef<VariantAnalysisHandle>(null);

  const updateClinvarVariant = (
    clinvar_id: string,
    updateVariant: ClinvarVariant,
  ) => {
    setClinvarVariants((currentVariants) =>
      currentVariants.map((v) =>
        (v.clinvar_id === clinvar_id ? updateVariant : v),
      ),
    );
  };

  const fetchGeneSequence = useCallback(
    async (start: number, end: number) => {
      try {
        setIsLoadingSequence(true);
        setError(null);

        const {
          sequence,
          actualRange: fetchedRange,
          error: apiError,
        } = await apiFetchGeneSequence(gene.chrom, start, end, genomeId);

        setGeneSequence(sequence);
        setActualRange(fetchedRange);

        if (apiError) {
          setError(apiError);
        }
    } catch {
        setError("Failed to load sequence data");
      } finally {
        setIsLoadingSequence(false);
      }
    },
    [gene.chrom, genomeId],
  );

  useEffect(() => {
    /** Loads the gene's details, bounds and first sequence window. */
    const initializeGeneData = async () => {
      setIsLoading(true);

      if (!gene.gene_id) {
        setError("Gene ID is missing, cannot fetch details");
        setIsLoading(false);
        return;
      }

      try {
        const {
          geneDetails: fetchedDetail,
          geneBounds: fetchedGeneBounds,
          initialRange: fetchedRange,
        } = await fetchGeneDetails(gene.gene_id, genomeId);

        setGeneDetail(fetchedDetail);
        setGeneBounds(fetchedGeneBounds);

        if (fetchedRange) {
          setStartPosition(String(fetchedRange.start));
          setEndPosition(String(fetchedRange.end));
          await fetchGeneSequence(fetchedRange.start, fetchedRange.end);
        } else {
          setError(`No ${genomeId} coordinates found for this gene.`);
        }
      } catch {
        setError("Failed to load gene information. Please try again.");
      } finally {
        setIsLoading(false);
      }
    };

    void initializeGeneData();
  }, [gene, genomeId, fetchGeneSequence]);

  const handleSequenceClick = useCallback(
    (position: number, nucleotide: string) => {
      setActiveSequencePosition(position);
      setActiveReferenceNucleotide(nucleotide);
      window.scrollTo({ top: 0, behavior: "smooth" });
      if (variantAnalysisRef.current) {
        variantAnalysisRef.current.focusAlternativeInput();
      }
    },
    [],
  );

  const handleLoadSequence = useCallback(() => {
    const start = parseInt(startPosition, 10);
    const end = parseInt(endPosition, 10);
    let validationError: string | null = null;

    if (isNaN(start) || isNaN(end)) {
      validationError = "Please enter valid start and end positions";
    } else if (start >= end) {
      validationError = "Start position must be less than end position";
    } else if (geneBounds) {
      const minBound = Math.min(geneBounds.min, geneBounds.max);
      const maxBound = Math.max(geneBounds.min, geneBounds.max);
      if (start < minBound) {
        validationError = `Start position (${start.toLocaleString()}) is below the minimum value (${minBound.toLocaleString()})`;
      } else if (end > maxBound) {
        validationError = `End position (${end.toLocaleString()}) exceeds the maximum value (${maxBound.toLocaleString()})`;
      }

      if (end - start > 10000) {
        validationError = "Selected range exceeds maximum view range of 10,000 bp.";
      }
    }

    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    void fetchGeneSequence(start, end);
  }, [startPosition, endPosition, fetchGeneSequence, geneBounds]);

  /** Loads ClinVar variants for the gene. Offset 0 replaces the list; a higher offset appends the next page. */
  const fetchClinvarVariants = async (offset = 0) => {
    if (!gene.chrom || !geneBounds) return;

    clinvarRequest.current += 1;
    const request = clinvarRequest.current;
    setIsLoadingClinvar(true);
    setClinvarError(null);
    if (!offset) setClinvarVariants([]);

    try {
      const { variants, total } = await apiFetchClinvarVariants(
        gene.chrom,
        geneBounds,
        genomeId,
        clinvarFilter,
        offset,
      );
      if (request !== clinvarRequest.current) return; // a newer request has started
      setClinvarVariants((current) =>
        (offset ? [...current, ...variants] : variants),
      );
      setClinvarTotal(total);
    } catch {
      if (request === clinvarRequest.current) {
        setClinvarError("Failed to fetch ClinVar variants");
      }
    } finally {
      if (request === clinvarRequest.current) setIsLoadingClinvar(false);
    }
  };

  useEffect(() => {
    if (geneBounds) {
      void fetchClinvarVariants();
    }
  }, [geneBounds, clinvarFilter]);

  const showComparison = (variant: ClinvarVariant) => {
    if (variant.evo2Result) {
      setComparisonVariant(variant);
    }
  };

  const titleBar = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
      <Button
        variant="outline"
        className="w-fit cursor-pointer border-ink/20 bg-white text-ink"
        onClick={onClose}
      >
        <ArrowLeft className="size-4" />
        Back to results
      </Button>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-3xl font-semibold tracking-tight text-ink-strong">
            {gene.symbol}
          </h1>
          <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-mono text-sm font-medium text-brand">
            {gene.chrom}
          </span>
        </div>
        <p className="mt-1 text-sm text-ink/80">{gene.name}</p>
      </div>
    </div>
  );

  if (isLoading) {
    return (
      <div className="space-y-6">
        {titleBar}
        <div className="flex h-64 items-center justify-center">
          <div className="size-8 animate-spin rounded-full border-2 border-ink/20 border-t-ink"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {titleBar}

      <VariantAnalysis
        ref={variantAnalysisRef}
        gene={gene}
        genomeId={genomeId}
        chromosome={gene.chrom}
        clinvarVariants={clinvarVariants}
        referenceSequence={activeReferenceNucleotide}
        sequencePosition={activeSequencePosition}
        geneBounds={geneBounds}
      />

      <VariantInvestigator
        chromosome={gene.chrom}
        genomeId={genomeId}
        sequencePosition={activeSequencePosition}
      />

      <KnownVariants
        refreshVariants={() => fetchClinvarVariants()}
        loadMoreVariants={() => fetchClinvarVariants(clinvarVariants.length)}
        clinvarTotal={clinvarTotal}
        clinvarFilter={clinvarFilter}
        onClinvarFilterChange={setClinvarFilter}
        showComparison={showComparison}
        updateClinvarVariant={updateClinvarVariant}
        clinvarVariants={clinvarVariants}
        isLoadingClinvar={isLoadingClinvar}
        clinvarError={clinvarError}
        genomeId={genomeId}
        gene={gene}
      />

      <GeneSequence
        geneBounds={geneBounds}
        geneDetail={geneDetail}
        startPosition={startPosition}
        endPosition={endPosition}
        onStartPositionChange={setStartPosition}
        onEndPositionChange={setEndPosition}
        sequenceData={geneSequence}
        sequenceRange={actualRange}
        isLoading={isLoadingSequence}
        error={error}
        onSequenceLoadRequest={handleLoadSequence}
        onSequenceClick={handleSequenceClick}
        maxViewRange={10000}
      />

      <GeneInformation
        gene={gene}
        geneDetail={geneDetail}
        geneBounds={geneBounds}
      />

      <VariantComparisonModal
        comparisonVariant={comparisonVariant}
        onClose={() => setComparisonVariant(null)}
      />
    </div>
  );
}
