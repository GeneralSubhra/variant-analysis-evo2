"use client";

import type { GeneBounds, GeneDetailsFromSearch } from "~/utils/genome-api";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type JSX,
} from "react";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { getNucleotideColorClass } from "~/utils/coloring-utils";

/** Sequence browser: range slider, coordinate inputs and the colour-coded reference sequence. */
export function GeneSequence({
    geneBounds,
    geneDetail,
    startPosition,
    endPosition,
    onStartPositionChange,
    onEndPositionChange,
    sequenceData,
    sequenceRange,
    isLoading,
    error,
    onSequenceLoadRequest,
    onSequenceClick,
    maxViewRange,
}: {
    geneBounds: GeneBounds | null;
    geneDetail: GeneDetailsFromSearch | null;
    startPosition: string;
    endPosition: string;
    onStartPositionChange: (value: string) => void;
    onEndPositionChange: (value: string) => void;
    sequenceData: string;
    sequenceRange: { start: number; end: number } | null;
    isLoading: boolean;
    error: string | null;
    onSequenceLoadRequest: () => void;
    onSequenceClick: (position: number, nucleotide: string) => void;
    maxViewRange: number;
}) {
    const [sliderValues, setSliderValues] = useState({ start: 60, end: 70 });
    const [isDraggingStart, setIsDraggingStart] = useState(false);
    const [isDraggingEnd, setIsDraggingEnd] = useState(false);
    const [isDraggingRange, setIsDraggingRange] = useState(false);
    const sliderRef = useRef<HTMLDivElement>(null);
    const dragStartX = useRef<{
        x: number;
        startPos: number;
        endPos: number;
    } | null>(null);
    const [hoverPosition, setHoverPosition] = useState<number | null>(null);
    const [mousePosition, setMousePosition] = useState<{
        x: number;
        y: number;
    } | null>(null);

    const currentRangeSize = useMemo(() => {
        const start = parseInt(startPosition, 10);
        const end = parseInt(endPosition, 10);
        return isNaN(start) || isNaN(end) || end < start ? 0 : end - start + 1;
    }, [startPosition, endPosition]);

    useEffect(() => {
        if (!geneBounds) return;

        const minBound = Math.min(geneBounds.min, geneBounds.max);
        const maxBound = Math.max(geneBounds.min, geneBounds.max);
        const totalSize = maxBound - minBound;

        const startNum = parseInt(startPosition, 10);
        const endNum = parseInt(endPosition, 10);

        if (isNaN(startNum) || isNaN(endNum) || totalSize <= 0) {
            setSliderValues({ start: 0, end: 100 });
            return;
        }

        const startPercent = ((startNum - minBound) / totalSize) * 100;
        const endPercent = ((endNum - minBound) / totalSize) * 100;

        setSliderValues({
            start: Math.max(0, Math.min(startPercent, 100)),
            end: Math.max(0, Math.min(endPercent, 100)),
        });
    }, [startPosition, endPosition, geneBounds]);

    useEffect(() => {
        /** Moves the dragged slider handle or range and updates the positions. */
        const handleMouseMove = (e: MouseEvent) => {
            if (!isDraggingStart && !isDraggingEnd && !isDraggingRange) return;
            if (!sliderRef.current || !geneBounds) return;

            const sliderRect = sliderRef.current.getBoundingClientRect();
            const relativeX = e.clientX - sliderRect.left;
            const sliderWidth = sliderRect.width;
            let newPercent = (relativeX / sliderWidth) * 100;
            newPercent = Math.max(0, Math.min(newPercent, 100));

            const minBound = Math.min(geneBounds.min, geneBounds.max);
            const maxBound = Math.max(geneBounds.min, geneBounds.max);
            const geneSize = maxBound - minBound;

            const newPosition = Math.round(minBound + (geneSize * newPercent) / 100);
            const currentStartNum = parseInt(startPosition, 10);
            const currentEndNum = parseInt(endPosition, 10);

            if (isDraggingStart) {
                if (!isNaN(currentEndNum)) {
                    if (currentEndNum - newPosition + 1 > maxViewRange) {
                        onStartPositionChange(String(currentEndNum - maxViewRange + 1));
                    } else if (newPosition < currentEndNum) {
                        onStartPositionChange(String(newPosition));
                    }
                }
            } else if (isDraggingEnd) {
                if (!isNaN(currentStartNum)) {
                    if (newPosition - currentStartNum + 1 > maxViewRange) {
                        onEndPositionChange(String(currentStartNum + maxViewRange - 1));
                    } else if (newPosition > currentStartNum) {
                        onEndPositionChange(String(newPosition));
                    }
                }
            } else if (isDraggingRange) {
                if (!dragStartX.current) return;
                const pixelsPerBase = sliderWidth / geneSize;
                const dragDeltaPixels = relativeX - dragStartX.current.x;
                const dragDeltaBases = Math.round(dragDeltaPixels / pixelsPerBase);

                let newStart = dragStartX.current.startPos + dragDeltaBases;
                let newEnd = dragStartX.current.endPos + dragDeltaBases;
                const rangeSize =
                    dragStartX.current.endPos - dragStartX.current.startPos;

                if (newStart < minBound) {
                    newStart = minBound;
                    newEnd = minBound + rangeSize;
                }
                if (newEnd > maxBound) {
                    newEnd = maxBound;
                    newStart = maxBound - rangeSize;
                }

                onStartPositionChange(String(newStart));
                onEndPositionChange(String(newEnd));
            }
        };

        /** Ends the drag and loads the sequence for the new range. */
        const handleMouseUp = () => {
            if (
                (isDraggingStart || isDraggingEnd || isDraggingRange) &&
                startPosition &&
                endPosition
            ) {
                onSequenceLoadRequest();
            }
            setIsDraggingStart(false);
            setIsDraggingEnd(false);
            setIsDraggingRange(false);
            dragStartX.current = null;
        };

        window.addEventListener("mousemove", handleMouseMove);
        window.addEventListener("mouseup", handleMouseUp);
        return () => {
            window.removeEventListener("mousemove", handleMouseMove);
            window.removeEventListener("mouseup", handleMouseUp);
        };
    }, [
        isDraggingStart,
        isDraggingEnd,
        isDraggingRange,
        geneBounds,
        startPosition,
        endPosition,
        onStartPositionChange,
        onEndPositionChange,
        maxViewRange,
        onSequenceLoadRequest,
    ]);

    const handleMouseDown = useCallback(
        (e: React.MouseEvent, handle: "start" | "end") => {
            e.preventDefault();
            if (handle === "start") setIsDraggingStart(true);
            else setIsDraggingEnd(true);
        },
        [],
    );

    const handleRangeMouseDown = useCallback(
        (e: React.MouseEvent) => {
            e.preventDefault();

            if (!sliderRef.current) return;

            const startNum = parseInt(startPosition, 10);
            const endNum = parseInt(endPosition, 10);
            if (isNaN(startNum) || isNaN(endNum)) return;

            setIsDraggingRange(true);
            const sliderRect = sliderRef.current.getBoundingClientRect();
            const relativeX = e.clientX - sliderRect.left;
            dragStartX.current = {
                x: relativeX,
                startPos: startNum,
                endPos: endNum,
            };
        },
        [startPosition, endPosition],
    );

    const formattedSequence = useMemo(() => {
        if (!sequenceData || !sequenceRange) return null;

        const { start } = sequenceRange;
        const BASES_PER_LINE = 200;
        const lines: JSX.Element[] = [];

        for (let i = 0; i < sequenceData.length; i += BASES_PER_LINE) {
            const lineStartPos = start + i;
            const chunk = sequenceData.substring(i, i + BASES_PER_LINE);
            const colorizedChars: JSX.Element[] = [];

            for (let j = 0; j < chunk.length; j += 1) {
                const nucleotide = chunk[j] ?? "";
                const nucleotidePosition = lineStartPos + j;
                const color = getNucleotideColorClass(nucleotide);
                colorizedChars.push(
                    <span
                        key={j}
                        onClick={() => onSequenceClick(nucleotidePosition, nucleotide)}
                        onMouseEnter={(e) => {
                            setHoverPosition(nucleotidePosition);
                            setMousePosition({ x: e.clientX, y: e.clientY });
                        }}
                        onMouseLeave={() => {
                            setHoverPosition(null);
                            setMousePosition(null);
                        }}
                        className={`${color} group relative cursor-pointer`}
                    >
                        {nucleotide}
                    </span>,
                );
            }

            lines.push(
                <div key={i} className="flex">
                    <div className="mr-3 w-20 shrink-0 text-right text-ink/75 tabular-nums select-none">
                        {lineStartPos.toLocaleString()}
                    </div>
                    <div className="flex-1 tracking-wide">{colorizedChars}</div>
                </div>,
            );
        }

        return lines;
    }, [sequenceData, sequenceRange, onSequenceClick]);

    return (
        <Card>
            <CardHeader>
                <CardTitle>
                    Gene Sequence
                </CardTitle>
            </CardHeader>

            <CardContent>
                {geneBounds && (
                    <div className="mb-4 flex flex-col">
                        <div className="mb-3 flex flex-col items-center justify-between gap-1 font-mono text-xs tabular-nums sm:flex-row">
                            <span className="flex items-center gap-1 text-ink/75">
                                <p className="sm:hidden">From: </p>
                                <p>
                                    {Math.min(geneBounds.min, geneBounds.max).toLocaleString()}
                                </p>
                            </span>
                            <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-medium text-ink">
                                Selected: {parseInt(startPosition || "0", 10).toLocaleString()} -{" "}
                                {parseInt(endPosition || "0", 10).toLocaleString()} (
                                {currentRangeSize.toLocaleString()} bp)
                            </span>
                            <span className="flex items-center gap-1 text-ink/75">
                                <p className="sm:hidden">To: </p>
                                <p>
                                    {Math.max(geneBounds.min, geneBounds.max).toLocaleString()}
                                </p>
                            </span>
                        </div>

                        {/* Slider component */}
                        <div className="space-y-4">
                            <div className="relative">
                                <div
                                    ref={sliderRef}
                                    className="relative h-6 w-full cursor-pointer"
                                >
                                    {/* Track background */}
                                    <div className="absolute top-1/2 h-2 w-full -translate-y-1/2 rounded-full bg-brand-soft"></div>

                                    {/* Selected range */}
                                    <div
                                        className="absolute top-1/2 h-2 -translate-y-1/2 cursor-grab rounded-full bg-brand active:cursor-grabbing"
                                        style={{
                                            left: `${sliderValues.start}%`,
                                            width: `${sliderValues.end - sliderValues.start}%`,
                                        }}
                                        onMouseDown={handleRangeMouseDown}
                                    ></div> 
                                    {/* Start handle */}
                                    <div
                                        className="absolute top-1/2 flex size-6 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full border-2 border-brand bg-white shadow active:cursor-grabbing"
                                        style={{ left: `${sliderValues.start}%` }}
                                        onMouseDown={(e) => handleMouseDown(e, "start")}
                                    >
                                        <div className="h-3 w-1 rounded-full bg-brand"></div>
                                    </div>

                                    {/* End handle */}
                                    <div
                                        className="absolute top-1/2 flex size-6 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full border-2 border-brand bg-white shadow active:cursor-grabbing"
                                        style={{ left: `${sliderValues.end}%` }}
                                        onMouseDown={(e) => handleMouseDown(e, "end")}
                                    >
                                        <div className="h-3 w-1 rounded-full bg-brand"></div>
                                    </div>
                                </div>
                            </div>

                            {/* Position controls */}
                            <div className="flex flex-col space-y-4 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
                                <div className="flex items-center gap-2">
                                    <span className="field-label">Start:</span>
                                    <Input
                                        value={startPosition}
                                        onChange={(e) => onStartPositionChange(e.target.value)}
                                        type="text"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        className="w-full font-mono tabular-nums sm:w-32"
                                    />
                                </div>
                                <Button
                                    size="sm"
                                    disabled={isLoading}
                                    onClick={onSequenceLoadRequest}
                                    className="h-9 w-full cursor-pointer px-4 sm:w-auto"
                                >
                                    {isLoading ? "Loading..." : "Load sequence"}
                                </Button>
                                <div className="flex items-center gap-2">
                                    <span className="field-label">End:</span>
                                    <Input
                                        value={endPosition}
                                        onChange={(e) => onEndPositionChange(e.target.value)}
                                        type="text"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        className="w-full font-mono tabular-nums sm:w-32"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
                    <span className="text-ink/75">
                        {geneDetail?.genomicinfo?.[0]?.strand === "+"
                            ? "Forward strand (5' -> 3')"
                            : geneDetail?.genomicinfo?.[0]?.strand === "-"
                                ? "Reverse strand (3' <- 5')"
                                : "Strand information not available"}
                    </span>
                    <span className="text-ink/75">
                        Maximum window size: {maxViewRange.toLocaleString()} bp
                    </span>
                </div>

                {error && (
                    <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                        {error}
                    </div>
                )}

                <div className="w-full rounded-lg border border-ink/10 bg-page p-3">
                    {isLoading ? (
                        <div className="flex items-center justify-center py-8">
                            <div className="size-5 animate-spin rounded-full border-2 border-gray-300 border-t-ink"></div>
                        </div>
                    ) : sequenceData ? (
                        <div className="h-64 overflow-auto">
                            <pre className="font-mono text-xs leading-relaxed">
                                {formattedSequence}
                            </pre>
                        </div>
                    ) : (
                        <p className="text-center text-sm text-ink/75">
                            {error ? "Error loading sequence" : "No sequence data loaded."}
                        </p>
                    )}
                </div>

                {hoverPosition !== null && mousePosition !== null && (
                    <div
                        className="pointer-events-none fixed z-50 rounded-md bg-ink-strong px-2 py-1 font-mono text-xs text-white tabular-nums shadow-md"
                        style={{
                            top: mousePosition.y - 30,
                            left: mousePosition.x,
                            transform: "translateX(-50%)",
                        }}
                    >
                        Position: {hoverPosition.toLocaleString()}
                    </div>
                )}

                <div className="mt-3 flex items-center gap-4">
                    <div className="flex items-center gap-1">
                        <div className="size-3 rounded-full bg-red-600"></div>
                        <span className="font-mono text-xs text-ink/75">A</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <div className="size-3 rounded-full bg-blue-600"></div>
                        <span className="font-mono text-xs text-ink/75">T</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <div className="size-3 rounded-full bg-green-600"></div>
                        <span className="font-mono text-xs text-ink/75">G</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <div className="size-3 rounded-full bg-amber-600"></div>
                        <span className="font-mono text-xs text-ink/75">C</span>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}