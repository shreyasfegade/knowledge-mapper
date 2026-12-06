import type { GraphData, GraphNode } from "./api";

/**
 * Derive a study order from the graph's directed relationships.
 *
 * The pipeline already labels every edge with a direction and a type, several
 * of which encode "you must understand A before B". Layering the graph by
 * longest path over just those edges turns the map into a curriculum: a set of
 * tiers, where everything in a tier can be learned in parallel once the
 * previous tiers are understood.
 */

/** source → target means "learn source first". */
const FORWARD = new Set(["prerequisite_of", "enables", "hierarchy", "causes"]);

/** source → target means "learn target first" (the edge points at the dependency). */
const REVERSE = new Set(["depends_on", "derived_from"]);

export interface StudyTier {
  /** 0-based depth. Tier 0 needs nothing else first. */
  tier: number;
  nodes: GraphNode[];
}

interface Layered {
  tiers: StudyTier[];
  /** Concept id → tier index, for colouring/annotating the canvas. */
  tierById: Map<string, number>;
  maxTier: number;
}

export function computeStudyPath(graph: GraphData | null): Layered {
  const empty: Layered = { tiers: [], tierById: new Map(), maxTier: 0 };
  if (!graph?.nodes?.length) return empty;

  const nodes = graph.nodes.map((n) => n.data);
  const ids = new Set(nodes.map((n) => n.id));

  /* Build the precedence DAG. */
  const preds = new Map<string, Set<string>>();
  const succs = new Map<string, Set<string>>();
  for (const id of ids) { preds.set(id, new Set()); succs.set(id, new Set()); }

  const addEdge = (before: string, after: string) => {
    if (before === after || !ids.has(before) || !ids.has(after)) return;
    preds.get(after)!.add(before);
    succs.get(before)!.add(after);
  };

  for (const { data: e } of graph.edges) {
    const type = e.hierarchy_edge ? "hierarchy" : e.relationship_type;
    if (FORWARD.has(type)) addEdge(e.source, e.target);
    else if (REVERSE.has(type)) addEdge(e.target, e.source);
  }

  /* Break cycles so layering terminates. The backend guarantees acyclicity over
     prerequisite-ish edges alone, but mixing in `enables` and `hierarchy` can
     reintroduce loops — drop the back-edge found by a DFS and move on. */
  const WHITE = 0, GREY = 1, BLACK = 2;
  const colour = new Map<string, number>();
  for (const id of ids) colour.set(id, WHITE);

  const strip = (from: string, to: string) => {
    succs.get(from)?.delete(to);
    preds.get(to)?.delete(from);
  };

  const visit = (id: string) => {
    colour.set(id, GREY);
    for (const nxt of [...(succs.get(id) ?? [])]) {
      const c = colour.get(nxt);
      if (c === GREY) strip(id, nxt);
      else if (c === WHITE) visit(nxt);
    }
    colour.set(id, BLACK);
  };
  for (const id of ids) if (colour.get(id) === WHITE) visit(id);

  /* Longest-path layering (Kahn, taking the max predecessor tier). */
  const tierById = new Map<string, number>();
  const indeg = new Map<string, number>();
  const queue: string[] = [];
  for (const id of ids) {
    const d = preds.get(id)!.size;
    indeg.set(id, d);
    if (d === 0) { tierById.set(id, 0); queue.push(id); }
  }

  while (queue.length) {
    const id = queue.shift()!;
    const t = tierById.get(id) ?? 0;
    for (const nxt of succs.get(id) ?? []) {
      tierById.set(nxt, Math.max(tierById.get(nxt) ?? 0, t + 1));
      const left = (indeg.get(nxt) ?? 1) - 1;
      indeg.set(nxt, left);
      if (left === 0) queue.push(nxt);
    }
  }

  // Anything still unplaced sat on a broken cycle; park it by abstraction level.
  const levelFallback: Record<string, number> = { root: 0, branch: 1, leaf: 2 };
  for (const n of nodes) {
    if (!tierById.has(n.id)) tierById.set(n.id, levelFallback[n.abstraction_level] ?? 1);
  }

  const byTier = new Map<number, GraphNode[]>();
  for (const n of nodes) {
    const t = tierById.get(n.id)!;
    (byTier.get(t) ?? byTier.set(t, []).get(t)!).push(n);
  }

  const tiers: StudyTier[] = [...byTier.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([tier, list]) => ({
      tier,
      nodes: list.sort(
        (a, b) => b.importance - a.importance || a.label.localeCompare(b.label),
      ),
    }));

  // Re-index so tiers are contiguous even if a layer came out empty.
  const remap = new Map<number, number>();
  tiers.forEach((t, i) => remap.set(t.tier, i));
  for (const [id, t] of tierById) tierById.set(id, remap.get(t) ?? 0);
  tiers.forEach((t, i) => { t.tier = i; });

  return { tiers, tierById, maxTier: Math.max(0, tiers.length - 1) };
}

/** Flat learning order — tier by tier, most important first within each. */
export function flattenPath(layered: Layered): GraphNode[] {
  return layered.tiers.flatMap((t) => t.nodes);
}
