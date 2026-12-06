"use client";

import { useMemo } from "react";
import type { GraphData } from "@/lib/api";
import { CONCEPT_TYPES, TYPE_STYLES } from "@/lib/palette";

interface Props {
  graphData: GraphData | null;
  hiddenTypes: string[];
  onToggleType: (type: string) => void;
  /** Shift clear of the study drawer. */
  offsetForStudy: boolean;
}

/**
 * Always-on key to the node colours. Without it, colour — the canvas's main
 * information channel — meant nothing until you found the settings panel.
 * Each entry also toggles that type on and off.
 */
export default function Legend({ graphData, hiddenTypes, onToggleType, offsetForStudy }: Props) {
  const types = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of graphData?.nodes ?? []) {
      counts.set(n.data.concept_type, (counts.get(n.data.concept_type) || 0) + 1);
    }
    return CONCEPT_TYPES.filter((t) => counts.has(t)).map((t) => ({ type: t, count: counts.get(t)! }));
  }, [graphData]);

  if (types.length < 2) return null;

  return (
    <div
      className={
        "absolute bottom-6 z-30 hidden sm:flex glass-panel-subtle items-center gap-0.5 p-1 " +
        "animate-fade-in-up transition-[left] duration-300 " +
        (offsetForStudy ? "left-5 md:left-[392px]" : "left-5")
      }
      style={{ animationDelay: "0.35s" }}
      role="group"
      aria-label="Concept types — click to show or hide"
    >
      {types.map(({ type, count }) => {
        const hidden = hiddenTypes.includes(type);
        const style = TYPE_STYLES[type];
        return (
          <button
            key={type}
            onClick={() => onToggleType(type)}
            aria-pressed={!hidden}
            title={`${hidden ? "Show" : "Hide"} ${style.label.toLowerCase()} concepts`}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 hover-chip"
            style={{ opacity: hidden ? 0.4 : 1 }}
          >
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0 transition-transform"
              style={{
                background: hidden ? "transparent" : style.node,
                border: `1.5px solid ${style.node}`,
                boxShadow: hidden ? "none" : `0 0 8px ${style.node}66`,
              }}
            />
            <span className="text-[11px] font-medium" style={{ color: "var(--text-primary)" }}>
              {style.label}
            </span>
            <span className="text-[10px] tabular-nums" style={{ color: "var(--text-muted)" }}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
