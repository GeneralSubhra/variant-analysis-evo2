import { env } from "~/env";

export interface GenomeAssemblyFromSearch {
  id: string;
  name: string;
  sourceName: string;
  active: boolean;
}

export interface ChromosomeFromSearch {
  name: string;
  size: number;
}

export interface GeneFromSearch {
  symbol: string;
  name: string;
  chrom: string;
  description: string;
  gene_id?: string;
}

export interface GeneDetailsFromSearch {
  genomicinfo?: {
    chrstart: number;
    chrstop: number;
    strand?: string;
  }[];
  locationhist?: {
    assemblyaccver?: string;
    chrstart: number;
    chrstop: number;
  }[];
  summary?: string;
  organism?: {
    scientificname: string;
    commonname: string;
  };
}

export interface GeneBounds {
  min: number;
  max: number;
}

export interface ClinvarVariant {
  clinvar_id: string;
  title: string;
  variation_type: string;
  classification: string;
  gene_sort: string;
  chromosome: string;
  location: string;
  // Alleles on the genome's forward strand. The title (c.181T>G) is written on the
  // gene's strand, which is the complement for minus-strand genes such as BRCA1.
  reference?: string;
  alternative?: string;
  evo2Result?: {
    prediction: string;
    delta_score: number;
    classification_confidence: number;
  };
  isAnalyzing?: boolean;
  evo2Error?: string;
}

// Values are ClinVar "clinsig_<value>[prop]" search properties.
export const CLINVAR_SIGNIFICANCE = {
  all: "Any significance",
  pathogenic: "Pathogenic",
  likely_pathogenic: "Likely pathogenic",
  vus: "Uncertain significance",
  likely_benign: "Likely benign",
  benign: "Benign",
  has_conflicts: "Conflicting",
} as const;

export interface ClinvarFilter {
  snvOnly: boolean;
  significance: keyof typeof CLINVAR_SIGNIFICANCE;
}

export const EVO2_CALIBRATION_NOTE =
  "The Evo2 cut-off and confidence are calibrated on BRCA1 only. Treat them as indicative for other genes.";

export interface AnalysisResult {
  position: number;
  reference: string;
  alternative: string;
  delta_score: number;
  prediction: string;
  classification_confidence: number;
}

// Shapes of the parts of the UCSC, NCBI and ClinVar responses this file reads.
interface UcscGenomesResponse {
  ucscGenomes?: Record<
    string,
    { organism: string; description: string; sourceName: string; active?: number }
  >;
}

interface UcscChromosomesResponse {
  chromosomes?: Record<string, number>;
}

interface UcscSequenceResponse {
  dna?: string;
  error?: string;
}

// [total, codes, extra fields, display rows]; a display row follows the "df" parameter.
type NcbiGeneSearchResponse = [
  number,
  string[],
  { GeneID?: string[] } | null,
  [chromosome: string, symbol: string, description: string, ...rest: string[]][] | null,
];

interface GeneSummaryResponse {
  result?: Record<string, GeneDetailsFromSearch>;
}

interface ClinvarSearchResponse {
  esearchresult?: { idlist?: string[]; count?: string };
}

interface ClinvarSummary {
  title: string;
  obj_type: string;
  gene_sort: string;
  location_sort?: string;
  germline_classification?: { description?: string };
  variation_set?: {
    canonical_spdi?: string;
    variation_loc?: { assembly_name?: string; start?: string }[];
  }[];
}

interface ClinvarSummaryResponse {
  // "uids" lists the ids; every other key is one of those ids.
  result?: { uids?: string[] } & Record<string, unknown>;
}

export async function getAvailableGenomes() {
  const apiUrl = "https://api.genome.ucsc.edu/list/ucscGenomes";
  const response = await fetch(apiUrl);
  if (!response.ok) {
    throw new Error("Failed to fetch genome list from UCSC API");
  }

  const genomeData = (await response.json()) as UcscGenomesResponse;
  if (!genomeData.ucscGenomes) {
    throw new Error("UCSC API error: missing ucscGenomes");
  }

  const genomes = genomeData.ucscGenomes;
  const structuredGenomes: Record<string, GenomeAssemblyFromSearch[]> = {};

  for (const genomeId in genomes) {
    const genomeInfo = genomes[genomeId]!;
    const organism = genomeInfo.organism || "Other";

    (structuredGenomes[organism] ??= []).push({
      id: genomeId,
      name: genomeInfo.description || genomeId,
      sourceName: genomeInfo.sourceName || genomeId,
      active: Boolean(genomeInfo.active),
    });
  }

  return { genomes: structuredGenomes };
}

export async function getGenomeChromosomes(genomeId: string) {
  const apiUrl = `https://api.genome.ucsc.edu/list/chromosomes?genome=${genomeId}`;
  const response = await fetch(apiUrl);
  if (!response.ok) {
    throw new Error("Failed to fetch chromosome list from UCSC API");
  }

  const chromosomeData = (await response.json()) as UcscChromosomesResponse;
  if (!chromosomeData.chromosomes) {
    throw new Error("UCSC API error: missing chromosomes");
  }

  const chromosomes: ChromosomeFromSearch[] = [];
  for (const [chromId, size] of Object.entries(chromosomeData.chromosomes)) {
    if (
      chromId.includes("_") ||
      chromId.includes("Un") ||
      chromId.includes("random")
    )
      continue;
    chromosomes.push({ name: chromId, size });
  }

  // chr1, chr2, ... chrX, chrY
  chromosomes.sort((a, b) => {
    const anum = a.name.replace("chr", "");
    const bnum = b.name.replace("chr", "");
    const isNumA = /^\d+$/.test(anum);
    const isNumB = /^\d+$/.test(bnum);
    if (isNumA && isNumB) return Number(anum) - Number(bnum);
    if (isNumA) return -1;
    if (isNumB) return 1;
    return anum.localeCompare(bnum);
  });

  return { chromosomes };
}

export async function searchGenes(
  query: string,
  genome: string,
  browse?: { chromosome: string; offset: number },
) {
  const url = "https://clinicaltables.nlm.nih.gov/api/ncbi_genes/v3/search";
  const params = new URLSearchParams({
    terms: query,
    df: "chromosome,Symbol,description,map_location,type_of_gene",
    ef: "chromosome,Symbol,description,map_location,type_of_gene,GenomicInfo,GeneID",
  });
  if (browse) {
    // Browse lists the protein-coding genes of one chromosome, a page at a time. NCBI names chrM "MT".
    const chrom = browse.chromosome.replace(/^chr/, "").replace(/^M$/, "MT");
    params.set("q", `chromosome:${chrom} AND type_of_gene:protein-coding`);
    params.set("count", "50");
    params.set("offset", String(browse.offset));
  } else {
    params.set("maxList", "10"); // API default is 7; the BRCA1 gene itself ranks 8th for "BRCA1"
  }
  const response = await fetch(`${url}?${params}`);
  if (!response.ok) {
    throw new Error("NCBI API Error");
  }

  const data = (await response.json()) as NcbiGeneSearchResponse;
  const geneIds = data[2]?.GeneID ?? [];
  const results: GeneFromSearch[] = (data[3] ?? []).map(
    (display, i) => ({
      symbol: display[1],
      name: display[2],
      chrom:
        browse?.chromosome ??
        (display[0] === "MT" ? "chrM" : `chr${display[0]}`),
      description: display[2],
      gene_id: geneIds[i] ?? "",
    }),
  );

  return { query, genome, results, total: Number(data[0]) };
}

export async function fetchGeneDetails(
  geneId: string,
  genomeId: string,
): Promise<{
  geneDetails: GeneDetailsFromSearch | null;
  geneBounds: GeneBounds | null;
  initialRange: { start: number; end: number } | null;
}> {
  try {
    const detailUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=gene&id=${geneId}&retmode=json`;
    const detailsResponse = await fetch(detailUrl);

    if (!detailsResponse.ok) {
      console.error(
        `Failed to fetch gene details: ${detailsResponse.statusText}`,
      );
      return { geneDetails: null, geneBounds: null, initialRange: null };
    }

    const detailData = (await detailsResponse.json()) as GeneSummaryResponse;
    const detail = detailData.result?.[geneId];

    if (detail) {

      // genomicinfo is always GRCh38; the GRCh37 (hg19) location is in locationhist, newest first.
      const info =
        genomeId === "hg19"
          ? detail.locationhist?.find((h) =>
              h.assemblyaccver?.startsWith("GCF_000001405.25"),
            )
          : detail.genomicinfo?.[0];

      if (info) {
        const minPos = Math.min(info.chrstart, info.chrstop);
        const maxPos = Math.max(info.chrstart, info.chrstop);
        const bounds = { min: minPos, max: maxPos };

        const geneSize = maxPos - minPos;
        const seqStart = minPos;
        const seqEnd = geneSize > 10000 ? minPos + 10000 : maxPos;
        const range = { start: seqStart, end: seqEnd };

        return { geneDetails: detail, geneBounds: bounds, initialRange: range };
      }
    }

    return { geneDetails: null, geneBounds: null, initialRange: null };
  } catch {
    return { geneDetails: null, geneBounds: null, initialRange: null };
  }
}

export async function fetchGeneSequence(
  chrom: string,
  start: number,
  end: number,
  genomeId: string,
): Promise<{
  sequence: string;
  actualRange: { start: number; end: number };
  error?: string;
}> {
  try {
    const chromosome = chrom.startsWith("chr") ? chrom : `chr${chrom}`;

    const apiStart = start - 1;
    const apiEnd = end;

    const apiUrl = `https://api.genome.ucsc.edu/getData/sequence?genome=${genomeId};chrom=${chromosome};start=${apiStart};end=${apiEnd}`;
    const response = await fetch(apiUrl);
    const data = (await response.json()) as UcscSequenceResponse;

    const actualRange = { start, end };

    if (data.error || !data.dna) {
      return { sequence: "", actualRange, error: data.error };
    }

    const sequence = data.dna.toUpperCase();

    return { sequence, actualRange };
  } catch {
    return {
      sequence: "",
      actualRange: { start, end },
      error: "Internal error in fetch gene sequence",
    };
  }
}

export async function fetchClinvarVariants(
  chrom: string,
  geneBound: GeneBounds,
  genomeId: string,
  filter: ClinvarFilter,
  offset = 0,
): Promise<{ variants: ClinvarVariant[]; total: number }> {
  const chromFormatted = chrom.replace(/^chr/i, "");

  const minBound = Math.min(geneBound.min, geneBound.max);
  const maxBound = Math.max(geneBound.min, geneBound.max);

  const positionField = genomeId === "hg19" ? "chrpos37" : "chrpos38";
  let searchTerm = `${chromFormatted}[chromosome] AND ${minBound}:${maxBound}[${positionField}]`;
  if (filter.snvOnly) {
    searchTerm += ' AND "single nucleotide variant"[Type of variation]';
  }
  if (filter.significance !== "all") {
    searchTerm += ` AND clinsig_${filter.significance}[prop]`;
  }

  const searchUrl =
    "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi";
  const searchParams = new URLSearchParams({
    db: "clinvar",
    term: searchTerm,
    retmode: "json",
    retmax: "50",
    retstart: String(offset),
  });

  const searchResponse = await fetch(`${searchUrl}?${searchParams.toString()}`);

  if (!searchResponse.ok) {
    throw new Error(`ClinVar search failed: ${searchResponse.statusText}`);
  }

  const searchData = (await searchResponse.json()) as ClinvarSearchResponse;
  const variantIds = searchData.esearchresult?.idlist;

  if (!variantIds?.length) {
    return { variants: [], total: 0 };
  }

  const summaryUrl =
    "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi";
  const summaryParams = new URLSearchParams({
    db: "clinvar",
    id: variantIds.join(","),
    retmode: "json",
  });

  const summaryResponse = await fetch(
    `${summaryUrl}?${summaryParams.toString()}`,
  );

  if (!summaryResponse.ok) {
    throw new Error(
      `Failed to fetch variant details: ${summaryResponse.statusText}`,
    );
  }

  const summaryData = (await summaryResponse.json()) as ClinvarSummaryResponse;
  const variants: ClinvarVariant[] = [];

  if (summaryData.result?.uids) {
    for (const id of summaryData.result.uids) {
      const variant = summaryData.result[id] as ClinvarSummary;
      // location_sort is always GRCh38; the GRCh37 (hg19) position is in variation_loc.
      const position =
        genomeId === "hg19"
          ? variant.variation_set?.[0]?.variation_loc?.find(
              (loc) => loc.assembly_name === "GRCh37",
            )?.start
          : variant.location_sort;
      // canonical_spdi looks like "NC_000017.11:43106486:A:C".
      const [, , reference, alternative] = (
        variant.variation_set?.[0]?.canonical_spdi ?? ""
      ).split(":");
      variants.push({
        clinvar_id: id,
        title: variant.title,
        variation_type: (variant.obj_type || "Unknown")
          .split(" ")
          .map(
            (word) =>
              word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
          )
          .join(" "),
        // "Unknown" when the description is missing or an empty string.
        classification:
          (variant.germline_classification?.description ?? "") || "Unknown",
        gene_sort: variant.gene_sort || "",
        chromosome: chromFormatted,
        location: position ? parseInt(position, 10).toLocaleString() : "Unknown",
        reference,
        alternative,
      });
    }
  }

  return { variants, total: Number(searchData.esearchresult?.count) };
}

export async function analyzeVariantWithAPI({
  position,
  alternative,
  genomeId,
  chromosome,
}: {
  position: number;
  alternative: string;
  genomeId: string;
  chromosome: string;
}): Promise<AnalysisResult> {
  const endpoint = env.NEXT_PUBLIC_ANALYZE_SINGLE_VARIANT_BASE_URL;
  if (!endpoint) {
    throw new Error(
      "Evo2 is not configured. Set NEXT_PUBLIC_ANALYZE_SINGLE_VARIANT_BASE_URL to the Modal endpoint URL.",
    );
  }

  // The Modal endpoint reads a JSON body (VariantRequest); query params get a 422.
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      variant_position: position,
      alternative,
      genome: genomeId,
      chromosome,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to analyze variant ${errorText}`);
  }

  return (await response.json()) as AnalysisResult;
}