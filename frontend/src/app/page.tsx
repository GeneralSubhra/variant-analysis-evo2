"use client";
import Link from "next/link";
import { Search, Dna, Heading1, Github, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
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
import CellGemmaStudio from "~/components/cellgemma-studio";

type Mode = "browse" | "search";
type AnalysisTool = "genome" | "cellgemma";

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
  const [analysisTool, setAnalysisTool] = useState<AnalysisTool>("genome");

  useEffect(() => {
    fetch("https://api.github.com/repos/GeneralSubhra/variant-analysis-evo2")
      .then((res) => res.json())
      .then((data) => {
        if (data.stargazers_count !== undefined) {
          setStarCount(data.stargazers_count);
        }
      })
      .catch((err) => console.error("Failed to fetch star count", err));
  }, []);

  useEffect(() => {
    const fetchGenomes = async () => {
      try {
        setIsLoading(true);
        const data = await getAvailableGenomes();
        if (data.genomes && data.genomes["Human"]) {
          setGenomes(data.genomes["Human"]);
        }
      } catch (err) {
        setError("Failed to load Genome data")
      } finally {
        setIsLoading(false);
      }
    }
    fetchGenomes();
  }, [])

  useEffect(() => {
    const fetchChromosome = async () => {
      try {
        setIsLoading(true);
        const data = await getGenomeChromosomes(selectedGenome);
        setChromosomes(data.chromosomes);
        console.log(data.chromosomes);
        if (data.chromosomes.length > 0) {
          setSelectedChromosome(data.chromosomes[0]!.name);
        }
      } catch (err) {
        setError("Failed to load chromosome data")
      } finally {
        //setIsLoading(false);
      }
    }
    fetchChromosome();
  }, [selectedGenome])

  const performGeneSearch = async (query: string, genome: string, filterFunc?: (gene: GeneFromSearch) => boolean,
  ) => {
    try {
      setIsLoading(true);
      const data = await searchGenes(query, genome);
      const result = filterFunc ? data.results.filter(filterFunc) : data.results;
      console.log(result);
      setSearchResults(result);
    } catch (err) {
      setError("Failed to search genes")
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedChromosome || mode !== "browse") return;
    performGeneSearch(
      selectedChromosome,
      selectedGenome,
      (gene: GeneFromSearch) => gene.chrom === selectedChromosome,
    );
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

    if (newMode === "browse" && selectedChromosome) {
      performGeneSearch(
        selectedChromosome,
        selectedGenome,
        (gene: GeneFromSearch) => gene.chrom === selectedChromosome,
      );
    }
    setMode(newMode);
  }

  const loadBRCA1Example = () => {
    setMode("search");
    setSearchQuery("BRCA1");
    performGeneSearch("BRCA1", selectedGenome);

  }

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;
    //perform gene search
    performGeneSearch(searchQuery, selectedGenome);

  }

  return (
    <div className="min-h-screen bg-[#e6e6e6]" >
      <header className="border-b border-[#3c4f3d]/20 bg-white">
        <div className="container mx-auto flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#4c00ff]/20 to-[#4c00ff]/5 shadow-sm ring-1 ring-[#4c00ff]/20">
              <Dna className="h-6 w-6 text-[#4c00ff]" />
            </div>
            <div className="flex flex-col justify-center">
              <h1 className="text-xl font-bold tracking-tight text-[#3c4f3d]">
                Genomix<span className="text-[#4c00ff]">AI</span>
              </h1>
              <p className="text-xs font-bold tracking-wide text-[#3c4f3d]/60 uppercase">Genome &amp; Cell Response Analysis</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={analysisTool === "genome" ? "default" : "outline"}
              className={analysisTool === "genome" ? "bg-[#3c4f3d] text-white hover:bg-[#3c4f3d]/90" : "border-[#3c4f3d]/20 text-[#3c4f3d]"}
              onClick={() => setAnalysisTool("genome")}
            >
              <Dna aria-hidden="true" />
              Genome analysis
            </Button>
            <Button
              variant={analysisTool === "cellgemma" ? "default" : "outline"}
              className={analysisTool === "cellgemma" ? "bg-[#3c4f3d] text-white hover:bg-[#3c4f3d]/90" : "border-[#3c4f3d]/20 text-[#3c4f3d]"}
              onClick={() => setAnalysisTool("cellgemma")}
            >
              <Sparkles aria-hidden="true" />
              CellGemma
            </Button>
            <a
              href="https://github.com/GeneralSubhra/variant-analysis-evo2"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open project on GitHub"
              className="group flex items-center gap-2 rounded-full border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm transition-all hover:border-gray-300 hover:bg-gray-50 hover:text-black hover:shadow-md"
            >
              <Github className="h-4 w-4 text-gray-500 transition-colors group-hover:text-black" />
              {starCount !== null && (
                <span className="font-semibold tabular-nums text-gray-900">
                  {starCount}
                </span>
              )}
            </a>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-6 py-6">
        {analysisTool === "cellgemma" ? (
          <CellGemmaStudio />
        ) : selectedGene ? (
          <GeneViewer gene={selectedGene} genomeId={selectedGenome} onClose={() => setSelectedGene(null)} />) : (<> <Card className="mb-3 gap-0 border-none bg-white shadow-sm">
            <CardHeader className="pt-4 pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-normal text-[#3c4f3d]">
                  Genome Assembly
                </CardTitle>
                <div className="text-sm font-light text-[#3c4f3d]/80">
                  Organism : <span className="font-semibold">Human</span>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pb-4">
              <Select
                value={selectedGenome}
                onValueChange={handleGenomeChange}
                disabled={isLoading}
              >
                <SelectTrigger className="h-9 w-full border-[#3c4f3d]">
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
              {selectedGenome && (
                <p className="mt-2 text-xs text-[#3c4f3d]">
                  {
                    genomes.find((genome) => genome.id === selectedGenome)
                      ?.sourceName
                  }
                </p>
              )}
            </CardContent>
          </Card>
            <Card className="mt-3 gap-0 border-none bg-white py-0 shadow-sm">
              <CardHeader className="pt-4 pb-2">
                <CardTitle className="text-sm font-normal text-[#3c4f3d]">Browse</CardTitle>
              </CardHeader>
              <CardContent className="pb-4">
                <Tabs value={mode} onValueChange={(value) => switchMode(value as Mode)}>
                  <TabsList className="mb-4 bg-[#e9eeea]">
                    <TabsTrigger className="data-[state=active]:bg-white data-[state=active]:text-[#3c3d4f]" value="search">
                      Search Genes
                    </TabsTrigger>
                    <TabsTrigger className="data-[state=active]:bg-white data-[state=active]:text-[#3c4f3d]" value="browse">
                      Browse Chromosomes
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="search" className="mt-0">
                    <div className="space-y-4">
                      <form
                        onSubmit={handleSearch}
                        className="flex flex-col gap-3 sm:flex-row">
                        <div className="relative flex-1">
                          <Input
                            type="text"
                            placeholder="Enter gene symbol or name"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="h-9 border-[#3c4f3d]"
                          />
                          <Button
                            type="submit"
                            className="absolute top-0 right-0 h-full cursor-pointer rounded-l-none bg-[#3c4f3d] text-white hover:bg-[#3c4f3d]/90"
                            size="icon"
                            disabled={isLoading || !searchQuery.trim()}
                          >
                            <Search className="h-4 w-4" />
                            <span className="sr-only">Search</span>
                          </Button>
                        </div>
                      </form>
                      <Button
                        variant="link"
                        className="h-auto cursor-pointer p-0 text-[#3300ff] hover:text-[#3300ff]/70"
                        onClick={loadBRCA1Example}
                      >
                        Try BRCA1 example
                      </Button>
                    </div>
                  </TabsContent>
                  <TabsContent value="browse" className="mt-0">
                    <div className="max-h-[150px] overflow-y-auto pr-1">
                      <div className="flex flex-wrap gap-2">
                        {chromosomes.map((chromosome) => (
                          <Button
                            key={chromosome.name}
                            variant="outline"
                            size="sm"
                            className={`h-8 cursor-pointer border-[#3c4f3d]/20 hover:bg-[#e9eeea] hover:text-[#3c4f3d] ${selectedChromosome === chromosome.name ? "text-[#3c4f3d] bg-[#e9eeea]" : ""}`}
                            onClick={() => setSelectedChromosome(chromosome.name)}
                          >
                            {chromosome.name}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </TabsContent>

                </Tabs>
                {isLoading && <div className="flex justify-center py-4">
                  <div className="h-6 w-6 animate-spin rounded-full border-[3px] border-[#3c4f3d]/30 border-t-[#de8243]"></div>

                </div>}
                {error && <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}
                </div>}
                {(searchResults.length > 0 && !isLoading) && (
                  <div className="mt-6">
                    <div className="mb-2">
                      <h4 className="text-xs font-normal text-[#3c4f3d/70]">
                        {mode === "search" ? (
                          <>
                            Search Results:{" "}
                            <span className="font-bold text-[#3c4f3d]">
                              {searchResults.length} genes</span>
                          </>
                        ) : (
                          <>
                            <>
                              Genes on {selectedChromosome}:{" "}
                              <span className="font-bold text-[#3c4f3d]">
                                {searchResults.length} found
                              </span>
                            </></>
                        )}
                      </h4>
                    </div>
                    <div className="overflow-hidden rounded-md border border-[#3c4f3d]/5"></div>
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-[#e9eeea]/50 hover:bg-[#e9eeea]/80">
                          <TableHead className="text-xs font-normal text-[#3c4f3d]/70">
                            Symbol
                          </TableHead>
                          <TableHead className="text-xs font-normal text-[#3c4f3d]/70">
                            Name
                          </TableHead>
                          <TableHead className="text-xs font-normal text-[#3c4f3d]/70">
                            Location
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {searchResults.map((gene, index) => (
                          <TableRow key={`${gene.symbol}-${index}`} className="cursor-pointer border-b border-[#3c4f3d]/10 hover:bg-[#e9eeea]/50"
                            onClick={() => setSelectedGene(gene)}
                          >
                            <TableCell className="py-2 font-medium text-[#3c4f3d]">{gene.symbol}</TableCell>
                            <TableCell className="py-2 font-medium text-[#3c4f3d]">{gene.name}</TableCell>
                            <TableCell className="py-2 font-medium text-[#3c4f3d]">{gene.chrom}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>

                    </Table>


                  </div>
                )}
                {!isLoading && !error && searchResults.length === 0 && (
                  <div className="flex h-48 flex-col items-center justify-center text-center text-gray-500">
                    <Search className="mb-4 h-10 w-10 text-gray-600" />
                    <p className="text-sm leading-relaxed">{mode === "search" ? "Enter a gene or symbol and click search" : selectedChromosome ? "No genes found on this chromosome" : "Select a chromosome and click search"}</p>
                  </div>
                )}

              </CardContent>

            </Card>
          </>
        )}

      </main>
    </div>
  );

}
