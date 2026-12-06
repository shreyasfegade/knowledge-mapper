"use client";

import { useMemo, useState } from "react";
import type { GraphNode, GraphEdge } from "@/lib/api";
import { typeStyle, relationshipColor, nodeColor } from "@/lib/palette";

interface ConceptPanelProps {
  node: GraphNode | null;
  edges: GraphEdge[];
  /** Every concept in the graph, so a connection can be named, not just typed. */
  nodesById: Map<string, GraphNode>;
  onNavigate: (nodeId: string) => void;
  onDismiss: () => void;
  /** Light a connection up on the canvas while it's hovered here. */
  onHighlight?: (ids: string[] | null) => void;
  /** Slide clear of the study drawer instead of sitting underneath it. */
  offsetForStudy?: boolean;
}

export default function ConceptPanel({
  node, edges, nodesById, onNavigate, onDismiss, onHighlight, offsetForStudy = false,
}: ConceptPanelProps) {
  const [expanded, setExpanded] = useState<string | null>(null);

  /* Strongest links first; hierarchy links only when there's nothing else. */
  const displayEdges = useMemo(() => {
    const semantic = edges.filter((e) => !e.hierarchy_edge);
    const list = semantic.length > 0 ? semantic : edges.slice(0, 8);
    return [...list].sort((a, b) => (b.strength || 0) - (a.strength || 0));
  }, [edges]);

  if (!node) return null;

  const meta = typeStyle(node.concept_type);
  const imp = Math.round(node.importance * 100);
  const color = nodeColor(node.concept_type);
  const outgoing = displayEdges.filter((e) => e.source === node.id).length;

  return (
    /* Bottom sheet on phones, floating card from `sm` up. */
    <div
      key={node.id}
      className={
        "absolute z-40 animate-crystallize inset-x-0 bottom-0 max-h-[55vh] " +
        "sm:inset-x-auto sm:top-20 sm:bottom-auto sm:w-[340px] sm:max-h-[calc(100dvh-7rem)] " +
        "transition-[left] duration-300 " +
        /* Below `md` the study drawer is itself a bottom sheet, so the two
           would stack on top of each other — yield to it there. */
        (offsetForStudy ? "max-md:hidden md:left-[392px]" : "sm:left-6")
      }
    >
      <div className="glass-panel overflow-hidden flex flex-col max-h-[inherit]
                      rounded-b-none sm:rounded-b-2xl">
        {/* Colour bar ties the panel to the node you clicked. */}
        <div className="h-[3px] shrink-0" style={{ background: `linear-gradient(90deg, ${color}, transparent)` }} />

        {/* Header */}
        <div className="px-5 pt-4 pb-4 border-b shrink-0" style={{ borderColor: "var(--hairline)" }}>
          <div className="flex items-center gap-1.5 mb-3">
            <span className={`type-badge ${meta.badgeClass}`}>{meta.label}</span>
            {node.is_hub && (
              <span className="type-badge" style={{
                color: "#e8bd5a", borderColor: "rgba(220,170,50,0.3)", background: "rgba(220,170,50,0.10)",
              }}>Hub</span>
            )}
            <button
              onClick={onDismiss}
              title="Close (Esc)"
              aria-label="Close concept panel"
              className="ml-auto -mr-1.5 w-7 h-7 flex items-center justify-center rounded-lg hover-chip"
              style={{ color: "var(--text-muted)" }}
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <h3 className="text-[17px] font-semibold leading-snug tracking-tight" style={{ color: "var(--text-bright)" }}>
            {node.label}
          </h3>

          <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {node.summary}
          </p>

          {/* At-a-glance facts */}
          <dl className="mt-4 grid grid-cols-3 gap-2">
            <Stat label="Importance">
              <span className="tabular-nums">{imp}</span>
              <span className="text-[10px] ml-0.5" style={{ color: "var(--text-muted)" }}>%</span>
            </Stat>
            <Stat label="Links">
              <span className="tabular-nums">{displayEdges.length}</span>
              <span className="text-[10px] ml-1" style={{ color: "var(--text-muted)" }}>
                {outgoing}↗ {displayEdges.length - outgoing}↙
              </span>
            </Stat>
            <Stat label="Role">
              <span className="capitalize">{node.educational_role || "—"}</span>
            </Stat>
          </dl>

          <div className="mt-3 flex items-center gap-1.5 text-[11px] min-w-0" style={{ color: "var(--text-muted)" }}>
            <svg className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6}
                    d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
            </svg>
            <span className="truncate">{node.domain}</span>
          </div>
        </div>

        {/* Connections */}
        {displayEdges.length > 0 && (
          <div className="px-3 py-3 overflow-y-auto min-h-0 flex-1" onMouseLeave={() => onHighlight?.(null)}>
            <div className="px-2 text-[10px] font-medium uppercase tracking-[0.12em] mb-2"
                 style={{ color: "var(--text-muted)" }}>
              Connections
            </div>
            <div className="space-y-1">
              {displayEdges.map((edge) => {
                const isSource = edge.source === node.id;
                const otherId = isSource ? edge.target : edge.source;
                const other = nodesById.get(otherId);
                const rtype = edge.relationship_type.replace(/_/g, " ");
                const rcolor = relationshipColor(edge.relationship_type);
                const isOpen = expanded === edge.id;

                return (
                  <div
                    key={edge.id}
                    className="group rounded-xl px-2.5 py-2 hover-card"
                    style={{ border: "1px solid transparent" }}
                    onMouseEnter={() => onHighlight?.([node.id, otherId])}
                  >
                    <button
                      onClick={() => onNavigate(otherId)}
                      className="w-full text-left flex items-center gap-2 min-w-0"
                      title={other ? `Go to ${other.label}` : undefined}
                    >
                      {/* Reads as a sentence: "this → enables → other" or "other → causes → this". */}
                      <span className="text-[10px] shrink-0 w-3 text-center" style={{ color: "var(--text-muted)" }}
                            aria-label={isSource ? "outgoing" : "incoming"}>
                        {isSource ? "→" : "←"}
                      </span>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full shrink-0"
                            style={{ color: rcolor, background: `${rcolor}18`, border: `1px solid ${rcolor}38` }}>
                        {rtype}
                      </span>
                      <span className="h-2 w-2 rounded-full shrink-0"
                            style={{ background: other ? nodeColor(other.concept_type) : "var(--text-ghost)" }} />
                      <span className="text-[12.5px] font-medium truncate" style={{ color: "var(--text-primary)" }}>
                        {other?.label ?? "Unknown concept"}
                      </span>
                      {edge.cross_domain && (
                        <span className="ml-auto text-[9px] uppercase tracking-wider shrink-0"
                              title="Links two different domains"
                              style={{ color: "rgba(232,189,90,0.75)" }}>
                          cross
                        </span>
                      )}
                    </button>
                    {edge.reasoning && (
                      <button
                        onClick={() => setExpanded(isOpen ? null : edge.id)}
                        title={isOpen ? "Collapse" : "Read the full reasoning"}
                        className="mt-1 w-full text-left pl-5"
                      >
                        <p className={`text-[11.5px] leading-relaxed ${isOpen ? "" : "line-clamp-2"}`}
                           style={{ color: "var(--text-muted)" }}>
                          {edge.reasoning}
                        </p>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg px-2.5 py-2" style={{ background: "var(--void-raised)", border: "1px solid var(--hairline)" }}>
      <dt className="text-[9.5px] uppercase tracking-[0.1em]" style={{ color: "var(--text-muted)" }}>{label}</dt>
      <dd className="mt-0.5 text-[13px] font-semibold flex items-baseline" style={{ color: "var(--text-bright)" }}>
        {children}
      </dd>
    </div>
  );
}
