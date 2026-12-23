"use client";

import { useEffect, useRef, useState } from "react";

// AlphaFold pLDDT colours, read from the B-factor column.
function plddtColor(atom: { b: number }) {
  if (atom.b > 90) return "#0053D6";
  if (atom.b > 70) return "#65CBF3";
  if (atom.b > 50) return "#FFDB13";
  return "#FF7D45";
}

/** 3Dmol view of an AlphaFold model, coloured by pLDDT, with the variant residue highlighted. */
export default function StructureViewer({
  modelUrl,
  residue,
  label,
}: {
  modelUrl: string;
  residue: number;
  label: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let viewer: { clear: () => void } | null = null;

    /** Downloads the model (alphafold.ebi.ac.uk only) and renders it. */
    const load = async () => {
      const url = new URL(modelUrl);
      if (url.protocol !== "https:" || url.hostname !== "alphafold.ebi.ac.uk") {
        throw new Error("Refusing to load a model from outside alphafold.ebi.ac.uk");
      }
      const [$3Dmol, response] = await Promise.all([
        import("3dmol"),
        fetch(url),
      ]);
      if (!response.ok) throw new Error(`Model download failed (${response.status})`);
      const pdb = await response.text();
      if (cancelled || !containerRef.current) return;

      const v = $3Dmol.createViewer(containerRef.current, {
        backgroundColor: "white",
      });
      viewer = v;
      v.addModel(pdb, "pdb");
      v.setStyle({}, { cartoon: { colorfunc: plddtColor } });
      v.addStyle(
        { resi: residue },
        { stick: { color: "#d6006b" }, sphere: { color: "#d6006b", scale: 0.6 } },
      );
      v.addLabel(
        label,
        { backgroundColor: "#1c1533", fontColor: "white", fontSize: 12 },
        { resi: residue, atom: "CA" },
      );
      v.zoomTo({ resi: residue });
      v.zoom(0.4);
      v.render();
    };

    load().catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : String(err));
    });

    return () => {
      cancelled = true;
      viewer?.clear();
    };
  }, [modelUrl, residue, label]);

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
        {error}
      </div>
    );
  }

  return (
    <div>
      <div
        ref={containerRef}
        className="relative h-[300px] w-full overflow-hidden rounded-lg border border-ink/10 bg-white sm:h-[360px]"
      />
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink/75">
        <span><span className="text-[#0053D6]">■</span> pLDDT &gt; 90</span>
        <span><span className="text-[#65CBF3]">■</span> 70–90</span>
        <span><span className="text-[#FFDB13]">■</span> 50–70</span>
        <span><span className="text-[#FF7D45]">■</span> &lt; 50</span>
        <span><span className="text-[#d6006b]">●</span> variant residue</span>
      </div>
    </div>
  );
}
