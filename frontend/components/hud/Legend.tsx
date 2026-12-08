"use client";

import { useMemo } from "react";
import type { GraphData } from "@/lib/api";

interface Props {
  graphData: GraphData | null;
  /** Domain name → colour, the same map the canvas paints with. */
  domainColors: Map<string, string>;
  hiddenDomains: string[];
  onToggleDomain: (domain: string) => void;
  /** Shift clear of the study drawer. */
  offsetForStudy: boolean;
}

/**
 * Always-on key to the canvas colours, which mean domain. Each entry also
 * shows or hides its domain. Concept-type filtering lives in Graph settings.
 */
export default function Legend({ graphData, domainColors, hiddenDomains, onToggleDomain, offsetForStudy }: Props) {
  const domains = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of graphData?.nodes ?? []) {
      if (n.data.domain) counts.set(n.data.domain, (counts.get(n.data.domain) || 0) + 1);
    }
    return [...domainColors.keys()].filter((d) => counts.has(d)).map((d) => ({ d, count: counts.get(d)! }));
  }, [graphData, domainColors]);

  if (domains.length < 2) return null;

  return (
    <div
      className={
        "ui-fade absolute bottom-6 z-30 hidden sm:flex glass-panel-subtle items-center gap-0.5 p-1 max-w-[calc(100vw-8rem)] " +
        "animate-fade-in-up transition-[left,opacity] duration-300 " +
        (offsetForStudy ? "left-5 md:left-[392px]" : "left-5")
      }
      style={{ animationDelay: "0.35s" }}
      role="group"
      aria-label="Domains — click to show or hide"
    >
      {domains.map(({ d, count }) => {
        const hidden = hiddenDomains.includes(d);
        const color = domainColors.get(d)!;
        return (
          <button
            key={d}
            onClick={() => onToggleDomain(d)}
            aria-pressed={!hidden}
            title={`${hidden ? "Show" : "Hide"} ${d}`}
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 hover-chip min-w-0"
            style={{ opacity: hidden ? 0.38 : 1 }}
          >
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{
                background: hidden ? "transparent" : color,
                border: `1.5px solid ${color}`,
                boxShadow: hidden ? "none" : `0 0 10px ${color}, 0 0 3px ${color}`,
              }}
            />
            <span className="text-[11px] font-medium truncate max-w-[14rem]" style={{ color: "var(--text-primary)" }}>
              {d}
            </span>
            <span className="text-[10px] tabular-nums" style={{ color: "var(--text-muted)" }}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
