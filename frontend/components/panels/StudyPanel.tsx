"use client";

import { useMemo, useState } from "react";
import type { UploadResponse, GraphData, GraphNode } from "@/lib/api";
import { computeStudyPath, flattenPath } from "@/lib/studyPath";
import { nodeColor, typeStyle, CONCEPT_TYPES } from "@/lib/palette";

type Tab = "overview" | "path" | "themes" | "domains";

interface Props {
  open: boolean;
  onClose: () => void;
  result: UploadResponse | null;
  graphData: GraphData | null;
  onNavigate: (id: string) => void;
  /** Light concepts up on the canvas while they're hovered in here. */
  onHighlight: (ids: string[] | null) => void;
}

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "path", label: "Study path" },
  { id: "themes", label: "Themes" },
  { id: "domains", label: "Domains" },
];

export default function StudyPanel({
  open, onClose, result, graphData, onNavigate, onHighlight,
}: Props) {
  const [tab, setTab] = useState<Tab>("overview");

  const layered = useMemo(() => computeStudyPath(graphData), [graphData]);
  const order = useMemo(() => flattenPath(layered), [layered]);

  const byLabel = useMemo(() => {
    const m = new Map<string, GraphNode>();
    for (const n of graphData?.nodes ?? []) m.set(n.data.label.toLowerCase(), n.data);
    return m;
  }, [graphData]);

  // The footer key lists the types this map actually uses, not a fixed four.
  const typesPresent = useMemo(() => {
    const seen = new Set((graphData?.nodes ?? []).map((n) => n.data.concept_type));
    return CONCEPT_TYPES.filter((t) => seen.has(t));
  }, [graphData]);

  if (!open) return null;

  const gu = result?.global_understanding;

  return (
    <div className="absolute z-40 animate-crystallize
                    inset-x-0 bottom-0 top-auto max-h-[72vh]
                    md:inset-y-0 md:left-0 md:right-auto md:top-0 md:bottom-0 md:max-h-none md:w-[368px]">
      <div className="glass-panel h-full flex flex-col overflow-hidden
                      rounded-b-none md:rounded-none md:rounded-r-2xl md:border-l-0">
        {/* Header */}
        <div className="px-5 pt-4 pb-3 shrink-0 border-b" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                Study guide
              </p>
              <h2 className="mt-1 text-[15px] font-semibold leading-snug truncate" style={{ color: "var(--text-bright)" }}>
                {result?.example_title || result?.filename?.replace(/\.pdf$/i, "") || "This document"}
              </h2>
            </div>
            <button onClick={onClose} title="Close study guide"
                    className="w-7 h-7 shrink-0 flex items-center justify-center rounded-lg hover-chip"
                    style={{ color: "var(--text-muted)" }}>
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="mt-3 flex gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className="flex-1 text-[10px] py-1.5 rounded-md transition-colors whitespace-nowrap"
                style={{
                  background: tab === t.id ? "var(--accent-soft)" : "transparent",
                  color: tab === t.id ? "var(--accent)" : "var(--text-muted)",
                  border: `1px solid ${tab === t.id ? "rgba(123,143,248,0.28)" : "transparent"}`,
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 min-h-0"
             onMouseLeave={() => onHighlight(null)}>

          {tab === "overview" && (
            <div className="space-y-5">
              {gu?.document_summary && (
                <Block title="What this covers">
                  <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {gu.document_summary}
                  </p>
                </Block>
              )}

              {(gu?.root_concepts?.length ?? 0) > 0 && (
                <Block title="Start here">
                  <div className="space-y-1.5">
                    {gu!.root_concepts.map((rc) => {
                      const node = byLabel.get(rc.name.toLowerCase());
                      return (
                        <button
                          key={rc.name}
                          onClick={() => node && onNavigate(node.id)}
                          onMouseEnter={() => node && onHighlight([node.id])}
                          disabled={!node}
                          className="w-full text-left rounded-lg px-3 py-2 hover-card disabled:cursor-default"
                          style={{ background: "var(--void-raised)", border: "1px solid var(--glass-border)" }}
                        >
                          <div className="flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full shrink-0"
                                  style={{ background: node ? nodeColor(node.concept_type) : "var(--text-ghost)" }} />
                            <span className="text-[12px] font-medium" style={{ color: "var(--text-primary)" }}>
                              {rc.name}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
                            {rc.definition}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </Block>
              )}

              {gu?.educational_structure && (
                <Block title="How it's organised">
                  <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {gu.educational_structure}
                  </p>
                </Block>
              )}
            </div>
          )}

          {tab === "path" && (
            <div className="space-y-4">
              <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
                Ordered from the graph's prerequisite and dependency links. Everything in a
                step can be learned once the steps above it make sense.
              </p>

              {gu?.learning_flow && (
                <div className="rounded-lg px-3 py-2.5"
                     style={{ background: "var(--void-raised)", border: "1px solid var(--glass-border)" }}>
                  <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {gu.learning_flow}
                  </p>
                </div>
              )}

              <div className="space-y-3">
                {layered.tiers.map((t) => (
                  <div
                    key={t.tier}
                    onMouseEnter={() => onHighlight(t.nodes.map((n) => n.id))}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-medium tabular-nums shrink-0"
                            style={{ background: "var(--accent-soft)", color: "var(--accent)",
                                     border: "1px solid rgba(123,143,248,0.25)" }}>
                        {t.tier + 1}
                      </span>
                      <div className="h-px flex-1" style={{ background: "var(--glass-border)" }} />
                      <span className="text-[10px] tabular-nums" style={{ color: "var(--text-ghost)" }}>
                        {t.nodes.length}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pl-7">
                      {t.nodes.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => onNavigate(n.id)}
                          onMouseEnter={(e) => { e.stopPropagation(); onHighlight([n.id]); }}
                          title={n.summary}
                          className="text-[11px] rounded-full pl-1.5 pr-2.5 py-1 flex items-center gap-1.5 hover-card"
                          style={{ background: "var(--void-raised)", border: "1px solid var(--glass-border)",
                                   color: "var(--text-primary)" }}
                        >
                          <span className="h-2 w-2 rounded-full shrink-0"
                                style={{ background: nodeColor(n.concept_type) }} />
                          {n.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <p className="text-[10px] pt-1" style={{ color: "var(--text-ghost)" }}>
                {order.length} concepts · {layered.tiers.length} steps
              </p>
            </div>
          )}

          {tab === "themes" && (
            <div className="space-y-2.5">
              {(gu?.major_themes ?? []).length === 0 && <Empty />}
              {(gu?.major_themes ?? [])
                .slice()
                .sort((a, b) => b.importance - a.importance)
                .map((th) => (
                  <div key={th.name} className="rounded-lg px-3 py-2.5"
                       style={{ background: "var(--void-raised)", border: "1px solid var(--glass-border)" }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium" style={{ color: "var(--text-primary)" }}>
                        {th.name}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums shrink-0" style={{ color: "var(--text-muted)" }}>
                        {Math.round(th.importance * 100)}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-[3px] rounded-full overflow-hidden" style={{ background: "var(--void-surface)" }}>
                      <div className="h-full rounded-full"
                           style={{ width: `${Math.round(th.importance * 100)}%`, background: "var(--accent)" }} />
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
                      {th.description}
                    </p>
                  </div>
                ))}
            </div>
          )}

          {tab === "domains" && (
            <div className="space-y-2.5">
              {(gu?.conceptual_domains ?? []).length === 0 && <Empty />}
              {(gu?.conceptual_domains ?? [])
                .slice()
                .sort((a, b) => b.weight - a.weight)
                .map((d) => {
                  const members = (graphData?.nodes ?? [])
                    .filter((n) => n.data.domain === d.name)
                    .map((n) => n.data);
                  return (
                    <div key={d.name} className="rounded-lg px-3 py-2.5"
                         style={{ background: "var(--void-raised)", border: "1px solid var(--glass-border)" }}
                         onMouseEnter={() => onHighlight(members.map((m) => m.id))}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium" style={{ color: "var(--text-primary)" }}>
                          {d.name}
                        </span>
                        <span className="text-[10px] tabular-nums shrink-0" style={{ color: "var(--text-ghost)" }}>
                          {members.length}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
                        {d.scope}
                      </p>
                      {d.key_terms?.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {d.key_terms.slice(0, 10).map((term) => {
                            const node = byLabel.get(term.toLowerCase());
                            return (
                              <button
                                key={term}
                                onClick={() => node && onNavigate(node.id)}
                                disabled={!node}
                                title={node ? `Go to ${node.label}` : undefined}
                                className="text-[10px] rounded px-1.5 py-0.5 transition-colors disabled:cursor-default"
                                style={{
                                  background: "var(--void-surface)",
                                  border: "1px solid var(--glass-border)",
                                  color: node ? "var(--text-secondary)" : "var(--text-ghost)",
                                }}
                              >
                                {term}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {/* Footer legend */}
        <div className="px-5 py-2.5 shrink-0 border-t flex items-center gap-3 flex-wrap"
             style={{ borderColor: "rgba(255,255,255,0.04)" }}>
          {typesPresent.map((t) => (
            <span key={t} className="flex items-center gap-1.5 text-[9px]" style={{ color: "var(--text-ghost)" }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: nodeColor(t) }} />
              {typeStyle(t).label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-medium uppercase tracking-wider mb-2" style={{ color: "var(--text-muted)" }}>
        {title}
      </p>
      {children}
    </div>
  );
}

function Empty() {
  return (
    <p className="text-[11px] py-6 text-center" style={{ color: "var(--text-ghost)" }}>
      This map has no data for that section.
    </p>
  );
}
