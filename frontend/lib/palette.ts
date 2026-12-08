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
   Deep space, after the Second Brain vault's graph: near-black with a violet
   core, hairline links, and gold reserved for "this is what you're pointing
   at". These mirror the --void-* custom properties in globals.css. */
export const CANVAS = {
  bg: "#04040b",
  bgVignette: "#010104",
  washCore: "rgba(124, 58, 237, 0.13)",
  washTeal: "rgba(14, 116, 144, 0.07)",
  washRose: "rgba(244, 114, 182, 0.055)",
  /* Resting links are hairlines; they light up gold on hover/focus instead. */
  edge: "rgba(132, 138, 196, 0.16)",
  edgeHierarchy: "rgba(132, 138, 196, 0.10)",
  highlight: "#ffd166",
  label: "rgba(222, 226, 240, 0.82)",
  labelStrong: "rgba(244, 246, 252, 0.98)",
  labelHalo: "rgba(4, 4, 11, 0.94)",
  pill: "rgba(10, 10, 22, 0.88)",
  star: "220, 226, 255",
} as const;

/**
 * Domain colours: the graph's one colour system. Saturated, luminous hues
 * (the vault's palette) so a domain reads as a glowing cluster of its own.
 * Concept type is carried by the panel badge and the hover tag instead.
 */
const DOMAIN_HUES = [
  "#22d3ee", // cyan
  "#f0509a", // magenta
  "#a78bfa", // violet
  "#fbbf24", // amber
  "#34d399", // emerald
  "#fb923c", // orange
  "#60a5fa", // sky
  "#fb7185", // rose
];

export function domainColor(index: number): string {
  if (index < 0) return "#8b8fa8";
  return DOMAIN_HUES[index % DOMAIN_HUES.length];
}

/** Domains ordered by size, largest first — the stable index for domainColor. */
export function orderDomains(domains: (string | null | undefined)[]): string[] {
  const counts = new Map<string, number>();
  for (const d of domains) if (d) counts.set(d, (counts.get(d) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([d]) => d);
}

/** Domain name → colour, for every panel that has to match the canvas. */
export function domainColorMap(domains: (string | null | undefined)[]): Map<string, string> {
  return new Map(orderDomains(domains).map((d, i) => [d, domainColor(i)]));
}
