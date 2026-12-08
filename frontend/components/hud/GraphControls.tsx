"use client";

import { useState, useMemo } from "react";
import type { GraphData } from "@/lib/api";
import { CONCEPT_TYPES, TYPE_STYLES } from "@/lib/palette";

export interface GraphSettings {
  /* Forces — wired straight into the running simulation. */
  repulsion: number;
  linkDistance: number;
  linkForce: number;
  centerForce: number;
  /* Display */
  showLabels: boolean;
  showArrows: boolean;
  showHierarchy: boolean;
  showRegions: boolean;
  ambientDrift: boolean;
  colorEdgesByType: boolean;
  /* Filters */
  depth: 0 | 1 | 2;          // 0 = whole graph
  hiddenTypes: string[];
  hiddenDomains: string[];
}

export const DEFAULT_SETTINGS: GraphSettings = {
  repulsion: 5200,
  linkDistance: 150,
  linkForce: 0.018,
  centerForce: 0.0018,
  showLabels: true,
  /* Lit links always carry arrows; this puts them on every resting link too. */
  showArrows: false,
  showHierarchy: true,
  showRegions: true,
  ambientDrift: true,
  colorEdgesByType: false,
  depth: 0,
  hiddenTypes: [],
  hiddenDomains: [],
};

interface Props {
  settings: GraphSettings;
  onChange: (s: GraphSettings) => void;
  graphData: GraphData | null;
  hasFocus: boolean;
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export default function GraphControls({ settings, onChange, graphData, hasFocus }: Props) {
  const [open, setOpen] = useState(false);
  const set = <K extends keyof GraphSettings>(key: K, value: GraphSettings[K]) =>
    onChange({ ...settings, [key]: value });

  /** Only the concept types this graph actually contains, with their counts. */
  const typesPresent = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of graphData?.nodes ?? []) {
      counts.set(n.data.concept_type, (counts.get(n.data.concept_type) || 0) + 1);
    }
    return CONCEPT_TYPES.filter((t) => counts.has(t)).map((t) => ({ type: t, count: counts.get(t)! }));
  }, [graphData]);

  const domainsPresent = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of graphData?.nodes ?? []) {
      const d = n.data.domain;
      if (d) counts.set(d, (counts.get(d) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [graphData]);

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        title="Graph controls — filters, forces, display"
        className="ui-fade absolute top-20 right-5 z-30 glass-panel-subtle w-9 h-9 flex items-center justify-center
                   transition-colors hover-chip animate-fade-in-up"
        style={{ color: "var(--text-secondary)" }}
      >
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" />
        </svg>
      </button>
    );
  }

  return (
    <div className="absolute top-20 right-5 z-30 w-[248px] max-h-[calc(100vh-7rem)] overflow-y-auto
                    glass-panel animate-crystallize">
      <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
        <span className="text-[11px] font-medium uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
          Graph
        </span>
        <div className="flex items-center gap-1">
          <button onClick={() => onChange({ ...DEFAULT_SETTINGS })} title="Reset to defaults"
                  className="text-[10px] px-1.5 py-0.5 rounded transition-colors hover-chip"
                  style={{ color: "var(--text-muted)" }}>
            Reset
          </button>
          <button onClick={() => setOpen(false)} title="Close" className="w-6 h-6 flex items-center justify-center rounded transition-colors hover-chip"
                  style={{ color: "var(--text-muted)" }}>
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* ── Legend, doubling as the type filter ── */}
      <Section title="Concept types">
        <div className="flex flex-col gap-0.5">
          {typesPresent.map(({ type, count }) => {
            const hidden = settings.hiddenTypes.includes(type);
            return (
              <button
                key={type}
                onClick={() => set("hiddenTypes", toggle(settings.hiddenTypes, type))}
                title={hidden ? `Show ${TYPE_STYLES[type].label}` : `Hide ${TYPE_STYLES[type].label}`}
                className="flex items-center gap-2 px-2 py-1 rounded-md transition-colors text-left hover-chip"
                style={{ opacity: hidden ? 0.35 : 1 }}
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: TYPE_STYLES[type].node }} />
                <span className="text-[11px] flex-1" style={{ color: "var(--text-primary)" }}>
                  {TYPE_STYLES[type].label}
                </span>
                <span className="text-[10px] font-mono tabular-nums" style={{ color: "var(--text-ghost)" }}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </Section>

      {domainsPresent.length > 1 && (
        <Section title="Domains">
          <div className="flex flex-col gap-0.5">
            {domainsPresent.map(([domain, count]) => {
              const hidden = settings.hiddenDomains.includes(domain);
              return (
                <button
                  key={domain}
                  onClick={() => set("hiddenDomains", toggle(settings.hiddenDomains, domain))}
                  className="flex items-center gap-2 px-2 py-1 rounded-md transition-colors text-left hover-chip"
                  style={{ opacity: hidden ? 0.35 : 1 }}
                >
                  <span className="text-[11px] flex-1 truncate" style={{ color: "var(--text-primary)" }}>
                    {domain}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums" style={{ color: "var(--text-ghost)" }}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </Section>
      )}

      <Section title="Neighbourhood">
        <div className="flex gap-1">
          {([0, 1, 2] as const).map((d) => (
            <button
              key={d}
              onClick={() => set("depth", d)}
              disabled={d > 0 && !hasFocus}
              title={d === 0 ? "Show the whole graph" : `Show ${d} hop${d > 1 ? "s" : ""} from the focused concept`}
              className="flex-1 text-[10px] py-1.5 rounded-md transition-colors disabled:opacity-30"
              style={{
                background: settings.depth === d ? "var(--accent-soft)" : "var(--void-raised)",
                color: settings.depth === d ? "var(--accent)" : "var(--text-muted)",
                border: `1px solid ${settings.depth === d ? "rgba(185,168,255,0.3)" : "var(--glass-border)"}`,
              }}
            >
              {d === 0 ? "All" : `${d} hop`}
            </button>
          ))}
        </div>
        {!hasFocus && (
          <p className="mt-1.5 text-[10px] leading-relaxed" style={{ color: "var(--text-ghost)" }}>
            Click a concept to narrow the view to its neighbourhood.
          </p>
        )}
      </Section>

      <Section title="Forces">
        <Slider label="Repel" value={settings.repulsion} min={400} max={12000} step={100}
                onChange={(v) => set("repulsion", v)} />
        <Slider label="Link distance" value={settings.linkDistance} min={40} max={340} step={5}
                onChange={(v) => set("linkDistance", v)} />
        <Slider label="Link force" value={settings.linkForce} min={0.002} max={0.09} step={0.002}
                onChange={(v) => set("linkForce", v)} decimals={3} />
        <Slider label="Centre" value={settings.centerForce} min={0} max={0.008} step={0.0002}
                onChange={(v) => set("centerForce", v)} decimals={4} />
      </Section>

      <Section title="Display" last>
        <Check label="Labels" checked={settings.showLabels} onChange={(v) => set("showLabels", v)} />
        <Check label="Domain regions" checked={settings.showRegions} onChange={(v) => set("showRegions", v)} />
        <Check label="Arrows on every link" checked={settings.showArrows} onChange={(v) => set("showArrows", v)} />
        <Check label="Hierarchy links" checked={settings.showHierarchy} onChange={(v) => set("showHierarchy", v)} />
        <Check label="Colour links by type" checked={settings.colorEdgesByType} onChange={(v) => set("colorEdgesByType", v)} />
        <Check label="Ambient drift" checked={settings.ambientDrift} onChange={(v) => set("ambientDrift", v)} />
      </Section>
    </div>
  );
}

/* ── Small building blocks ── */

function Section({ title, children, last }: { title: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div className={`px-4 py-3 ${last ? "" : "border-b"}`} style={last ? undefined : { borderColor: "rgba(255,255,255,0.04)" }}>
      <p className="text-[10px] font-medium uppercase tracking-wider mb-2" style={{ color: "var(--text-muted)" }}>
        {title}
      </p>
      {children}
    </div>
  );
}

function Slider({
  label, value, min, max, step, onChange, decimals = 0,
}: {
  label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; decimals?: number;
}) {
  return (
    <div className="mb-2.5 last:mb-0">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px]" style={{ color: "var(--text-secondary)" }}>{label}</span>
        <span className="text-[10px] font-mono tabular-nums" style={{ color: "var(--text-ghost)" }}>
          {value.toFixed(decimals)}
        </span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="km-range w-full"
      />
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className="w-full flex items-center gap-2 px-1 py-1 rounded-md transition-colors text-left hover-chip"
    >
      <span
        className="w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 transition-colors"
        style={{
          background: checked ? "var(--accent-soft)" : "var(--void-surface)",
          border: `1px solid ${checked ? "rgba(185,168,255,0.45)" : "var(--glass-border)"}`,
        }}
      >
        {checked && (
          <svg className="h-2.5 w-2.5" style={{ color: "var(--accent)" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="m4.5 12.75 6 6 9-13.5" />
          </svg>
        )}
      </span>
      <span className="text-[11px]" style={{ color: "var(--text-primary)" }}>{label}</span>
    </button>
  );
}
