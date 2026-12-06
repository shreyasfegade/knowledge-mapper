/**
 * The single source of truth for graph colour.
 *
 * This used to live in four places that disagreed: CSS custom properties for
 * the badges, an emerald ramp hardcoded in the canvas, a dead accent scale in
 * the Tailwind config, and a third inline map in the search palette. The canvas
 * — the one surface where colour carries the most information — was the one
 * throwing the concept type away and colouring by importance instead.
 *
 * Everything now reads from here.
 */

export const CONCEPT_TYPES = [
  "foundation",
  "mechanism",
  "process",
  "application",
  "abstraction",
  "derived",
] as const;

export type ConceptType = (typeof CONCEPT_TYPES)[number];

interface TypeStyle {
  label: string;
  /** Bright enough to read as a lit node against the void background. */
  node: string;
  /** Badge foreground; the CSS class supplies the matching tint + border. */
  badgeClass: string;
}

export const TYPE_STYLES: Record<ConceptType, TypeStyle> = {
  foundation:  { label: "Foundation",  node: "#8b8bf0", badgeClass: "type-badge-foundation" },
  mechanism:   { label: "Mechanism",   node: "#5ec98a", badgeClass: "type-badge-mechanism" },
  process:     { label: "Process",     node: "#4fc0e0", badgeClass: "type-badge-process" },
  application: { label: "Application", node: "#e0a848", badgeClass: "type-badge-application" },
  abstraction: { label: "Abstraction", node: "#a878e8", badgeClass: "type-badge-abstraction" },
  derived:     { label: "Derived",     node: "#e86888", badgeClass: "type-badge-derived" },
};

const FALLBACK: TypeStyle = TYPE_STYLES.abstraction;

export function typeStyle(conceptType: string): TypeStyle {
  return TYPE_STYLES[conceptType as ConceptType] ?? FALLBACK;
}

export function nodeColor(conceptType: string): string {
  return typeStyle(conceptType).node;
}

/** Relationship colours, used for edge tinting and the connection pills. */
export const RELATIONSHIP_COLORS: Record<string, string> = {
  prerequisite_of: "#50c888",
  depends_on: "#5090e0",
  causes: "#e06070",
  influences: "#e0b040",
  enables: "#40c0d8",
  specializes: "#9878e0",
  contrasts_with: "#e09040",
  derived_from: "#7078e0",
  part_of: "#40b8a0",
  applies_to: "#50a8e0",
  transforms_into: "#d868b0",
  semantically_linked: "#7880a0",
  hierarchy: "#606080",
};

export function relationshipColor(type: string): string {
  return RELATIONSHIP_COLORS[type] ?? RELATIONSHIP_COLORS.semantically_linked;
}

/** Relationship types that mean something directional, so they earn an arrowhead. */
export const DIRECTED_RELATIONSHIPS = new Set([
  "prerequisite_of",
  "depends_on",
  "causes",
  "influences",
  "enables",
  "specializes",
  "derived_from",
  "part_of",
  "applies_to",
  "transforms_into",
]);

/* ── Canvas surface colours ──
   Kept here so the canvas and the CSS can't drift apart again. These mirror the
   --void-* custom properties in globals.css. */
export const CANVAS = {
  bg: "#080a11",
  bgVignette: "#04050a",
  dotGrid: "rgba(120, 135, 180, 0.06)",
  /* Resting links are deliberately quiet: these graphs carry 3–4 links per
     concept, and at full strength they read as a hairball. Links light up
     when a concept is hovered or focused instead. */
  edge: "rgba(150, 165, 200, 0.22)",
  edgeHierarchy: "rgba(130, 140, 180, 0.16)",
  label: "rgba(214, 220, 238, 0.86)",
  labelStrong: "rgba(240, 243, 252, 0.98)",
  labelHalo: "rgba(8, 10, 17, 0.92)",
  pill: "rgba(13, 16, 27, 0.92)",
  nebulaA: "rgba(96, 104, 230, 0.07)",
  nebulaB: "rgba(40, 170, 180, 0.045)",
} as const;

/**
 * Domain territories. Muted and kept away from the six concept-type hues so a
 * region tint never reads as a concept type.
 */
const DOMAIN_HUES = ["#6f7cf2", "#3eb39c", "#d79a4a", "#c56aa8", "#4fa3d9", "#9a86d6", "#b0b45a", "#d0766a"];

export function domainColor(index: number): string {
  return DOMAIN_HUES[((index % DOMAIN_HUES.length) + DOMAIN_HUES.length) % DOMAIN_HUES.length];
}

/** Domains ordered by size, largest first — the stable index for domainColor. */
export function orderDomains(domains: (string | null | undefined)[]): string[] {
  const counts = new Map<string, number>();
  for (const d of domains) if (d) counts.set(d, (counts.get(d) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([d]) => d);
}
