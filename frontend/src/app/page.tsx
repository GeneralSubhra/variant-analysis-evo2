"use client";
import { Search, Dna, Github, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  type ChromosomeFromSearch,
  type GeneFromSearch,
  type GenomeAssemblyFromSearch,
  getAvailableGenomes,
  getGenomeChromosomes,
  searchGenes
} from "~/utils/genome-api";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import GeneViewer from "~/components/gene-viewer";

type Mode = "browse" | "search";

const EXAMPLE_GENES = ["BRCA1", "TP53", "CFTR", "EGFR"];

/** Landing page: gene search and chromosome browsing, then the gene viewer once a gene is picked. */
export default function HomePage() {
  const [genomes, setGenomes] = useState<GenomeAssemblyFromSearch[]>([]);
  const [selectedGenome, setSelectedGenome] = useState<string>("hg38");
  const [isLoading, setIsLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<GeneFromSearch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [chromosomes, setChromosomes] = useState<ChromosomeFromSearch[]>([]);
  const [selectedChromosome, setSelectedChromosome] = useState<string>("chr1");
  const [selectedGene, setSelectedGene] = useState<GeneFromSearch | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [mode, setMode] = useState<Mode>("search");
  const [starCount, setStarCount] = useState<number | null>(null);
  const [searchCount, setSearchCount] = useState(0);
  const [totalResults, setTotalResults] = useState(0);
  const resultsRef = useRef<HTMLDivElement>(null);
  const searchRequest = useRef(0);

  // Bring the results card into view after each search the user starts.
  useEffect(() => {
    if (searchCount === 0) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultsRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }, [searchCount]);

  useEffect(() => {
    fetch("https://api.github.com/repos/GeneralSubhra/variant-analysis-evo2")
      .then((res) => res.json() as Promise<{ stargazers_count?: number }>)
      .then((data) => setStarCount(data.stargazers_count ?? null))
      .catch((err) => console.error("Failed to fetch star count", err));
  }, []);

  useEffect(() => {
    /** Loads the human genome assemblies the app supports (hg38 and hg19). */
    const fetchGenomes = async () => {
      try {
        setIsLoading(true);
        const data = await getAvailableGenomes();
        if (data.genomes.Human) {
          // Gene coordinates, ClinVar positions and the agent exist for these two assemblies only.
          setGenomes(data.genomes.Human.filter((genome) => genome.id === "hg38" || genome.id === "hg19"));
        }
      } catch {
        setError("Failed to load Genome data")
      } finally {
        setIsLoading(false);
      }
    }
    void fetchGenomes();
  }, [])

  useEffect(() => {
    const fetchChromosome = async () => {
      try {
        const data = await getGenomeChromosomes(selectedGenome);
        setChromosomes(data.chromosomes);
        if (data.chromosomes.length > 0) {
          setSelectedChromosome(data.chromosomes[0]!.name);
        }
      } catch {
        setError("Failed to load chromosome data")
      }
    }
    void fetchChromosome();
  }, [selectedGenome])

  /** Searches genes by text, or lists one page of a chromosome's genes when `browse` is set; an offset above 0 appends to the list. */
  const performGeneSearch = async (query: string, genome: string, browse?: { chromosome: string; offset: number },
  ) => {
    searchRequest.current += 1;
    const request = searchRequest.current;
    const append = Boolean(browse?.offset);
    try {
      setIsLoading(true);
      setError(null);
      if (!append) setSearchResults([]);
      const data = await searchGenes(query, genome, browse);
      if (request !== searchRequest.current) return; // a newer search has started
      setSearchResults((current) => (append ? [...current, ...data.results] : data.results));
      setTotalResults(data.total);
    } catch {
      if (request === searchRequest.current) setError("Failed to search genes")
    } finally {
      if (request === searchRequest.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedChromosome || mode !== "browse") return;
    void performGeneSearch("", selectedGenome, { chromosome: selectedChromosome, offset: 0 });
  }, [selectedChromosome, selectedGenome, mode]);


  const handleGenomeChange = (value: string) => {
    setSelectedGenome(value);
    setSearchResults([]);
    setSelectedGene(null);
  }

  const switchMode = (newMode: Mode) => {
    if (newMode === mode) return;
    setSearchResults([]);
    setSelectedGene(null);
    setError(null);
    setMode(newMode); // the effect above loads the chromosome's genes when this is "browse"
  }

  const loadExample = (symbol: string) => {
    setMode("search");
    setSearchQuery(symbol);
    setSearchCount((count) => count + 1);
    void performGeneSearch(symbol, selectedGenome);

  }

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;
    //perform gene search
    setSearchCount((count) => count + 1);
    void performGeneSearch(searchQuery, selectedGenome);

  }

  // Display only: the gene whose symbol matches the query exactly goes first (sort is stable).
  const query = searchQuery.trim().toUpperCase();
  const displayedResults = mode === "search" && query
    ? [...searchResults].sort((a, b) => Number(b.symbol.toUpperCase() === query) - Number(a.symbol.toUpperCase() === query))
    : searchResults;

  return (
    <div className="relative isolate flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-ink/10 bg-white/80 backdrop-blur-md supports-[backdrop-filter]:bg-white/70">
        <div className="container mx-auto flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand/20 to-brand/5 shadow-sm ring-1 ring-brand/20">
              <Dna className="size-6 text-brand" />
            </div>
            <div className="flex min-w-0 flex-col justify-center">
              <div className="text-xl leading-tight font-bold tracking-tight text-ink-strong">
                Genomix<span className="text-brand">AI</span>
              </div>
              <p className="truncate text-xs font-semibold tracking-wide text-ink/75 uppercase">DNA Variant Analysis</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href="https://github.com/GeneralSubhra/variant-analysis-evo2"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open project on GitHub"
              className="group flex h-9 items-center gap-2 rounded-full border border-ink/15 bg-white px-3 text-sm font-medium text-ink shadow-xs outline-none hover:border-brand/30 hover:bg-brand-soft focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-safe:transition-colors"
            >
              <Github className="size-4 text-ink/75 group-hover:text-ink-strong" />
              {starCount !== null && (
                <span className="font-mono font-semibold tabular-nums text-ink-strong">
                  {starCount}
                </span>
              )}
            </a>
          </div>
        </div>
      </header>

      {!selectedGene && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[760px] overflow-hidden"
        >
          <div className="hero-dots absolute inset-0" />
          <div className="absolute -top-32 left-[8%] size-80 rounded-full bg-brand/25 blur-3xl sm:size-[28rem]" />
          <div className="absolute top-10 right-[4%] size-72 rounded-full bg-brand-pink/20 blur-3xl sm:size-96" />
          <div className="absolute top-[22rem] left-[40%] size-64 rounded-full bg-brand/10 blur-3xl" />
        </div>
      )}
      <main className="container mx-auto flex-1 px-4 pt-6 pb-16 sm:px-6">
        {selectedGene ? (
          <GeneViewer gene={selectedGene} genomeId={selectedGenome} onClose={() => setSelectedGene(null)} />) : (<>
            <div className="mx-auto max-w-3xl space-y-10 pt-6 sm:pt-12 lg:pt-16">
              <section className="text-center">
                <h1 className="rise text-3xl font-bold tracking-tight text-balance text-ink-strong [animation-delay:80ms] sm:text-4xl lg:text-5xl">
                  From a DNA change to protein structure,{" "}
                  <span className="bg-gradient-to-r from-brand to-brand-pink bg-clip-text text-transparent">in one report</span>
                </h1>
                <p className="rise mx-auto mt-5 max-w-2xl text-lg text-pretty text-ink/80 [animation-delay:160ms] sm:text-xl">
                  An agent built on Google ADK and Gemini combines Evo2, ClinVar, AlphaFold and AlphaMissense to explain what a single DNA variant does.
                </p>

                <Card className="rise mt-8 border-white/70 bg-white/80 text-left shadow-[0_1px_2px_rgb(28_21_51/0.06),0_24px_64px_-24px_rgb(76_0_255/0.35)] ring-1 ring-brand/10 backdrop-blur-xl [animation-delay:240ms]">
                  <CardContent className="pt-5 sm:pt-6">
                    <Tabs value={mode} onValueChange={(value) => switchMode(value as Mode)} className="gap-0">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <TabsList className="w-full sm:w-fit">
                          <TabsTrigger className="cursor-pointer px-3 text-ink/75 data-[state=active]:text-brand" value="search">
                            Search Genes
                          </TabsTrigger>
                          <TabsTrigger className="cursor-pointer px-3 text-ink/75 data-[state=active]:text-brand" value="browse">
                            Browse Chromosomes
                          </TabsTrigger>
                        </TabsList>
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="field-label shrink-0">Genome Assembly</span>
                          <Select
                            value={selectedGenome}
                            onValueChange={handleGenomeChange}
                            disabled={isLoading}
                          >
                            <SelectTrigger className="min-w-0 flex-1 cursor-pointer bg-white sm:w-56 sm:flex-none">
                              <SelectValue placeholder="Select a genome assembly" />
                            </SelectTrigger>
                            <SelectContent>
                              {genomes.map((genome) => (
                                <SelectItem key={genome.id} value={genome.id}>
                                  {genome.id} - {genome.name}
                                  {genome.active ? "(Active)" : ""}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <TabsContent value="search" className="mt-5">
                        <form
                          onSubmit={handleSearch}
                          className="flex gap-2">
                          <div className="relative min-w-0 flex-1">
                            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink/75" aria-hidden="true" />
                            <Input
                              type="text"
                              placeholder="Enter gene symbol or name"
                              aria-label="Gene symbol or name"
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              className="h-12 bg-white pl-11 text-base md:text-base"
                            />
                          </div>
                          <Button
                            type="submit"
                            className="h-12 cursor-pointer px-5 text-base sm:px-7"
                            disabled={isLoading || !searchQuery.trim()}
                          >
                            <Search className="size-4 sm:hidden" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">Search</span>
                          </Button>
                        </form>
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                          <span className="field-label mr-1">Try</span>
                          {EXAMPLE_GENES.map((symbol) => (
                            <Button
                              key={symbol}
                              type="button"
                              variant="outline"
                              size="sm"
                              className="cursor-pointer rounded-full border-brand/15 bg-brand-soft font-mono text-brand hover:border-brand/30 hover:bg-brand-soft hover:text-brand-hover hover:shadow-sm motion-safe:transition motion-safe:hover:-translate-y-0.5"
                              onClick={() => loadExample(symbol)}
                            >
                              {symbol}
                            </Button>
                          ))}
                        </div>
                      </TabsContent>
                      <TabsContent value="browse" className="mt-5">
                        <div className="max-h-[150px] overflow-y-auto pr-1">
                          <div className="flex flex-wrap gap-2">
                            {chromosomes.map((chromosome) => (
                              <Button
                                key={chromosome.name}
                                variant="outline"
                                size="sm"
                                className={`cursor-pointer border-ink/20 font-mono text-ink hover:bg-brand-soft hover:text-ink-strong ${selectedChromosome === chromosome.name ? "border-brand bg-brand text-white hover:bg-brand-hover hover:text-white" : "bg-white"}`}
                                onClick={() => setSelectedChromosome(chromosome.name)}
                              >
                                {chromosome.name}
                              </Button>
                            ))}
                          </div>
                        </div>
                      </TabsContent>
                    </Tabs>
                    <p className="mt-4 text-xs text-ink/75">
                      Organism : <span className="font-semibold text-ink">Human</span>
                      {selectedGenome && (
                        <>
                          {" · "}
                          {
                            genomes.find((genome) => genome.id === selectedGenome)
                              ?.sourceName
                          }
                        </>
                      )}
                    </p>
                  </CardContent>
                </Card>
              </section>

              {(mode === "browse" || searchCount > 0) && (
                <div ref={resultsRef} className="scroll-mt-24">
                  <Card>
                    {searchResults.length > 0 && <CardHeader>
                      <CardTitle>
                        {mode === "search" ? (
                          <>
                            Search Results:{" "}
                            <span className="font-mono text-ink tabular-nums">
                              {searchResults.length} genes</span>
                          </>
                        ) : (
                          <>
                            Protein-coding genes on <span className="font-mono">{selectedChromosome}</span>:{" "}
                            <span className="font-mono text-ink tabular-nums">
                              {searchResults.length} of {totalResults.toLocaleString()}
                            </span>
                          </>
                        )}
                      </CardTitle>
                    </CardHeader>}
                    <CardContent className={searchResults.length > 0 ? "" : "pt-5 sm:pt-6"}>
                      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}
                      </div>}
                      {isLoading && searchResults.length === 0 ? (
                        <div className="overflow-hidden rounded-lg border border-ink/10" aria-busy="true">
                          {Array.from({ length: 5 }, (_, i) => (
                            <div key={i} className="flex items-center gap-4 border-b border-ink/10 p-4 last:border-0 motion-safe:animate-pulse">
                              <div className="h-6 w-16 rounded-md bg-ink/10" />
                              <div className="h-4 flex-1 rounded bg-ink/10" />
                              <div className="h-4 w-12 rounded bg-ink/10" />
                            </div>
                          ))}
                        </div>
                      ) : searchResults.length > 0 ? (
                        <div className="overflow-hidden rounded-lg border border-ink/10">
                          <Table>
                            <TableHeader>
                              <TableRow className="bg-brand-soft hover:bg-brand-soft">
                                <TableHead className="field-label h-10 px-4">
                                  Symbol
                                </TableHead>
                                <TableHead className="field-label h-10 px-4">
                                  Name
                                </TableHead>
                                <TableHead className="field-label h-10 px-4">
                                  Location
                                </TableHead>
                                <TableHead className="w-8 px-2"><span className="sr-only">Open</span></TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {displayedResults.map((gene, index) => (
                                <TableRow key={`${gene.symbol}-${index}`} className="group cursor-pointer border-b border-ink/10 hover:bg-brand-soft/40"
                                  onClick={() => setSelectedGene(gene)}
                                >
                                  <TableCell className="px-4 py-3">
                                    <span className="inline-flex rounded-md bg-brand-soft px-2 py-0.5 font-mono text-sm font-semibold text-ink-strong group-hover:bg-brand group-hover:text-white">{gene.symbol}</span>
                                  </TableCell>
                                  <TableCell className="min-w-40 px-4 py-3 text-sm whitespace-normal text-ink">{gene.name}</TableCell>
                                  <TableCell className="px-4 py-3 font-mono text-sm text-ink/80 tabular-nums">{gene.chrom}</TableCell>
                                  <TableCell className="px-2 py-3">
                                    <ChevronRight className="size-4 text-ink/30 group-hover:text-brand" aria-hidden="true" />
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                          {mode === "browse" && searchResults.length < totalResults && (
                            <div className="flex justify-center border-t border-ink/10 p-3">
                              <Button
                                variant="outline"
                                size="sm"
                                className="cursor-pointer border-ink/20 bg-white text-ink hover:bg-brand-soft"
                                disabled={isLoading}
                                onClick={() => performGeneSearch("", selectedGenome, { chromosome: selectedChromosome, offset: searchResults.length })}
                              >
                                {isLoading ? "Loading…" : "Load more genes"}
                              </Button>
                            </div>
                          )}
                        </div>
                      ) : !error && (
                        <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed border-ink/20 text-center">
                          <Search className="mb-3 size-8 text-ink/30" aria-hidden="true" />
                          <p className="text-sm text-ink/75">{mode === "search" ? "Enter a gene or symbol and click search" : selectedChromosome ? "No genes found on this chromosome" : "Select a chromosome and click search"}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}
            </div>
          </>
        )}

      </main>
    </div>
  );

}
