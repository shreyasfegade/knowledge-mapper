"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import type { GraphData, GraphNode, GraphEdge } from "@/lib/api";
import {
  CANVAS, relationshipColor, DIRECTED_RELATIONSHIPS, domainColor, orderDomains, typeStyle,
} from "@/lib/palette";
import type { GraphSettings } from "@/components/hud/GraphControls";
import {
  createCamera, stepCamera, setCameraTarget,
  createMomentum, stepMomentum,
  createSimulation, stepSimulation, createDrift, getDriftOffset,
  reheat, updateForceConfig,
  lerp, clamp,
  type CameraState, type MomentumState, type Vec2,
  type ForceSimulation, type DriftParams,
} from "./PhysicsEngine";
import { SpatialIndex } from "./SpatialIndex";

/* ── Visual constants ── */

const MIN_ZOOM = 0.06;
const MAX_ZOOM = 5.0;
/** Extra screen px around a node that still counts as pointing at it. */
const HOVER_SLOP = 10;

/** Fit-to-view never zooms past this; small graphs shouldn't balloon. */
const FIT_MAX_ZOOM = 1.7;
const FOCUS_MAX_ZOOM = 1.9;
const FOCUS_MIN_ZOOM = 0.55;

const EDGE_CURVE = 0.08;

/** Drag past this many screen px and it's a drag, not a click. */
const DRAG_THRESHOLD = 4;

/** Total entrance stagger, regardless of node count. */
const MAX_STAGGER_S = 0.9;

/** Labels wrap onto at most two lines of roughly this many characters. */
const LABEL_WRAP = 20;

/** World-space padding around a domain's concepts when drawing its region. */
const REGION_PAD = 54;

/* ── Types ── */

interface CanvasNode {
  id: string;
  x: number;
  y: number;
  radius: number;
  data: GraphNode;
  opacity: number;
  glowIntensity: number;
  drift: DriftParams;
  degree: number;
  group: number;
  lines: string[];
  /** Entrance order: concepts nearest the centre appear first. */
  rank: number;
  appear: number;
}

interface CanvasEdge {
  source: string;
  target: string;
  data: GraphEdge;
  /** Per-edge phase so flow particles don't march in lockstep. */
  phase: number;
}

interface Box { l: number; r: number; t: number; b: number }

/** A background star: normalised position, size, brightness, parallax depth. */
interface Star { x: number; y: number; r: number; a: number; depth: number; phase: number; speed: number }

function makeStars(w: number, h: number): Star[] {
  const count = Math.round(clamp((w * h) / 4200, 120, 520));
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    const bright = Math.random() < 0.08;
    stars.push({
      x: Math.random(), y: Math.random(),
      r: bright ? 0.9 + Math.random() * 0.7 : 0.35 + Math.random() * 0.55,
      a: bright ? 0.55 + Math.random() * 0.35 : 0.12 + Math.random() * 0.3,
      depth: 0.04 + Math.random() * 0.22,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 1.4,
    });
  }
  return stars;
}

export interface CanvasControls {
  zoomIn: () => void;
  zoomOut: () => void;
  fitView: () => void;
}

interface Props {
  graphData: GraphData;
  onNodeFocus: (node: GraphNode | null, edges: GraphEdge[]) => void;
  focusedNodeId: string | null;
  controlsRef?: React.MutableRefObject<CanvasControls | null>;
  settings: GraphSettings;
  /** Ambient backdrop mode: drifts, dimmed, swallows no input. */
  ambient?: boolean;
  /** Concepts to spotlight from another panel (study path, domain list). */
  highlightIds?: string[] | null;
  /** Panels covering the canvas, so framing centres on what's actually visible. */
  conceptPanelOpen?: boolean;
  studyPanelOpen?: boolean;
}

/* ── Helpers ── */

/** Sized by how connected a concept is, plus how important the model rated it. */
function nodeRadius(importance: number, degree: number, isHub: boolean): number {
  return 4 + Math.sqrt(degree) * 1.6 + importance * 3.4 + (isHub ? 2.2 : 0);
}

/** Wrap a label onto ≤2 lines, breaking on spaces, ellipsising the remainder. */
function wrapLabel(text: string, max = LABEL_WRAP): string[] {
  if (text.length <= max) return [text];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length > max && line) {
      lines.push(line);
      line = w;
      if (lines.length === 2) break;
    } else {
      line = next;
    }
  }
  if (lines.length < 2 && line) lines.push(line);
  const used = lines.join(" ").length;
  if (used < text.length) {
    let last = lines[lines.length - 1];
    if (last.length > max - 1) last = last.slice(0, max - 1).trimEnd();
    lines[lines.length - 1] = `${last}…`;
  }
  return lines.map((l) => (l.length > max + 6 ? `${l.slice(0, max + 5)}…` : l));
}

/* Colour maths runs per node per frame, so every result is memoised. */
const rgbCache = new Map<string, string>();
function hexToRgb(hex: string): string {
  let v = rgbCache.get(hex);
  if (v) return v;
  const n = parseInt(hex.slice(1), 16);
  v = `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  rgbCache.set(hex, v);
  return v;
}

const shadeCache = new Map<string, string>();
function shade(hex: string, amount: number): string {
  const key = `${hex}:${amount}`;
  let v = shadeCache.get(key);
  if (v) return v;
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) =>
    Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  v = `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
  shadeCache.set(key, v);
  return v;
}
const lighten = (hex: string, amt: number) => shade(hex, amt);

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t: number) => {
  const c1 = 1.5, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** Point on a quadratic Bézier. */
function quadAt(t: number, s: number, c: number, e: number): number {
  const u = 1 - t;
  return u * u * s + 2 * u * t * c + t * t * e;
}

const overlaps = (a: Box, b: Box) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/* ── Component ── */

export default function KnowledgeCanvas({
  graphData, onNodeFocus, focusedNodeId, controlsRef, settings, ambient = false,
  highlightIds = null, conceptPanelOpen = false, studyPanelOpen = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const starsRef = useRef<Star[]>([]);
  const rafRef = useRef(0);
  const cameraRef = useRef<CameraState>(createCamera(0, 0, 0.6));
  const momentumRef = useRef<MomentumState>(createMomentum(0.93));
  const spatialRef = useRef(new SpatialIndex(100));
  const nodesRef = useRef<CanvasNode[]>([]);
  const edgesRef = useRef<CanvasEdge[]>([]);
  const domainsRef = useRef<string[]>([]);
  const nodeByIdRef = useRef<Map<string, CanvasNode>>(new Map());
  const adjacencyRef = useRef<Map<string, Set<string>>>(new Map());
  const simRef = useRef<ForceSimulation | null>(null);
  const hoveredRef = useRef<string | null>(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const entranceStartRef = useRef(0);
  const lastSpatialRebuildRef = useRef(0);

  /* Kept in refs, not state: the render loop must not tear down and rebuild
     every time the focus or a setting changes. */
  const focusedIdRef = useRef<string | null>(null);
  const focusStartRef = useRef(0);
  const settingsRef = useRef(settings);
  const ambientRef = useRef(ambient);
  const visibleRef = useRef<Set<string> | null>(null);
  const spotlightRef = useRef<Set<string> | null>(null);
  const panelsRef = useRef({ concept: conceptPanelOpen, study: studyPanelOpen });

  /* Pan / drag / pinch state */
  const panRef = useRef({ active: false, lastX: 0, lastY: 0 });
  const dragNodeRef = useRef<{ id: string; moved: boolean; startX: number; startY: number } | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);

  const reducedMotion = useReducedMotion();
  const [ready, setReady] = useState(false);

  if (focusedIdRef.current !== focusedNodeId) focusStartRef.current = performance.now();
  focusedIdRef.current = focusedNodeId;
  ambientRef.current = ambient;
  spotlightRef.current = highlightIds?.length ? new Set(highlightIds) : null;
  panelsRef.current = { concept: conceptPanelOpen, study: studyPanelOpen };

  const screenToWorld = useCallback((sx: number, sy: number): Vec2 => {
    const cam = cameraRef.current;
    const { w, h } = sizeRef.current;
    return {
      x: (sx - w / 2) / cam.zoom.current + cam.x.current,
      y: (sy - h / 2) / cam.zoom.current + cam.y.current,
    };
  }, []);

  /** The part of the screen no panel covers, so framing lands where you look. */
  const freeRect = useCallback(() => {
    const { w, h } = sizeRef.current;
    const { concept, study } = panelsRef.current;
    if (w < 640) {
      // Phones: both panels are bottom sheets.
      const bottom = concept ? h * 0.55 : study ? h * 0.72 : 0;
      return { l: 0, r: w, t: 64, b: h - bottom };
    }
    const studyW = study && w >= 768 ? 368 : 0;
    const left = concept ? (studyW ? 392 + 340 + 16 : 24 + 340 + 16) : studyW;
    return { l: left, r: w, t: 72, b: h - 40 };
  }, []);

  /** Frame a set of concepts inside the free area of the screen. */
  const frameNodes = useCallback((pool: CanvasNode[], animate: boolean, maxZoom: number, minZoom = MIN_ZOOM) => {
    const { w, h } = sizeRef.current;
    if (!pool.length || !w || !h) return;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of pool) {
      minX = Math.min(minX, n.x - n.radius);
      maxX = Math.max(maxX, n.x + n.radius);
      minY = Math.min(minY, n.y - n.radius);
      // Labels hang below each node; leave room for them.
      maxY = Math.max(maxY, n.y + n.radius + 30);
    }

    const free = freeRect();
    // Labels are screen-sized and hang past the node extents; budget for them.
    const padX = Math.min(90, (free.r - free.l) * 0.1) + 44;
    const padY = Math.min(70, (free.b - free.t) * 0.1);
    const zoom = clamp(
      Math.min(
        (free.r - free.l - padX * 2) / Math.max(maxX - minX, 1),
        (free.b - free.t - padY * 2) / Math.max(maxY - minY, 1),
      ),
      minZoom,
      maxZoom,
    );
    const bcx = (minX + maxX) / 2, bcy = (minY + maxY) / 2;
    const fcx = (free.l + free.r) / 2, fcy = (free.t + free.b) / 2;
    setCameraTarget(
      cameraRef.current,
      bcx - (fcx - w / 2) / zoom,
      bcy - (fcy - h / 2) / zoom,
      zoom,
      !animate,
    );
  }, [freeRect]);

  /** Frame the whole (visible) graph. */
  const fitView = useCallback((animate = true) => {
    const nodes = nodesRef.current;
    const visible = visibleRef.current;
    const shown = visible ? nodes.filter((n) => visible.has(n.id)) : nodes;
    frameNodes(shown.length ? shown : nodes, animate, FIT_MAX_ZOOM);
  }, [frameNodes]);

  // ── Initialize graph data ──
  useEffect(() => {
    if (!graphData?.nodes?.length) return;

    const degrees = new Map<string, number>();
    for (const e of graphData.edges) {
      degrees.set(e.data.source, (degrees.get(e.data.source) || 0) + 1);
      degrees.set(e.data.target, (degrees.get(e.data.target) || 0) + 1);
    }

    const domains = orderDomains(graphData.nodes.map((n) => n.data.domain));
    domainsRef.current = domains;
    const groupOf = new Map(domains.map((d, i) => [d, i]));

    const nodes: CanvasNode[] = graphData.nodes.map((n) => {
      const degree = degrees.get(n.data.id) || 0;
      return {
        id: n.data.id,
        x: n.position.x,
        y: n.position.y,
        radius: nodeRadius(n.data.importance, degree, n.data.is_hub),
        data: n.data,
        opacity: 0,
        glowIntensity: 0,
        drift: createDrift(n.data.importance, degree),
        degree,
        group: groupOf.get(n.data.domain) ?? -1,
        lines: wrapLabel(n.data.label),
        rank: 0,
        appear: 0,
      };
    });

    const edges: CanvasEdge[] = graphData.edges.map((e, i) => ({
      source: e.data.source,
      target: e.data.target,
      data: e.data,
      phase: ((i * 0.61803) % 1),
    }));

    nodesRef.current = nodes;
    edgesRef.current = edges;

    const byId = new Map<string, CanvasNode>();
    for (const n of nodes) byId.set(n.id, n);
    nodeByIdRef.current = byId;

    const adjacency = new Map<string, Set<string>>();
    for (const e of edges) {
      (adjacency.get(e.source) ?? adjacency.set(e.source, new Set()).get(e.source)!).add(e.target);
      (adjacency.get(e.target) ?? adjacency.set(e.target, new Set()).get(e.target)!).add(e.source);
    }
    adjacencyRef.current = adjacency;

    const s = settingsRef.current;
    simRef.current = createSimulation(
      nodes.map((n) => ({
        id: n.id, x: n.x, y: n.y, importance: n.data.importance, radius: n.radius, group: n.group,
      })),
      // Links across domains pull more gently, so each domain can hold its
      // own territory instead of every cluster collapsing into the middle.
      edges.map((e) => ({
        source: e.source,
        target: e.target,
        strength: (e.data.strength || 0.8) * (e.data.cross_domain ? 0.3 : 1),
      })),
      {
        repulsion: s.repulsion,
        idealEdgeLength: s.linkDistance,
        attraction: s.linkForce,
        centerGravity: s.centerForce,
      },
    );

    // Relax the layout before the first frame, so the opening shot is the
    // settled graph rather than the raw server seed unspooling on screen.
    const sim = simRef.current;
    for (let i = 0; i < 360; i++) stepSimulation(sim);
    let cx = 0, cy = 0;
    for (const n of nodes) {
      const sn = sim.nodeMap.get(n.id);
      if (sn) { n.x = sn.x; n.y = sn.y; }
      cx += n.x; cy += n.y;
    }
    cx /= nodes.length; cy /= nodes.length;
    [...nodes]
      .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))
      .forEach((n, i) => { n.rank = i; });

    reheat(sim, 0.12);
    spatialRef.current.rebuild(nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, radius: n.radius })));

    // Started after the relax loop — it costs real milliseconds, and the
    // entrance stagger should be measured from the first painted frame.
    entranceStartRef.current = performance.now();
    setReady(true);

    // sizeRef is populated by the resize effect below, which runs after this
    // one; rAF fires after both, so the viewport is known by then.
    requestAnimationFrame(() => fitView(false));
  }, [graphData, fitView]);

  // ── Visibility: type/domain filters + depth-from-focus ──
  useEffect(() => {
    settingsRef.current = settings;
    const nodes = nodesRef.current;
    if (!nodes.length) return;

    const hiddenTypes = new Set(settings.hiddenTypes);
    const hiddenDomains = new Set(settings.hiddenDomains);

    let allowed: Set<string> | null = null;
    if (hiddenTypes.size || hiddenDomains.size) {
      allowed = new Set(
        nodes
          .filter((n) => !hiddenTypes.has(n.data.concept_type) && !hiddenDomains.has(n.data.domain))
          .map((n) => n.id),
      );
    }

    // Local-graph view: breadth-first out from the focused concept.
    if (settings.depth > 0 && focusedNodeId) {
      const adj = adjacencyRef.current;
      const reached = new Set<string>([focusedNodeId]);
      let frontier = [focusedNodeId];
      for (let d = 0; d < settings.depth; d++) {
        const next: string[] = [];
        for (const id of frontier) {
          for (const nb of adj.get(id) ?? []) {
            if (!reached.has(nb)) { reached.add(nb); next.push(nb); }
          }
        }
        frontier = next;
      }
      allowed = allowed ? new Set([...reached].filter((id) => allowed!.has(id))) : reached;
    }

    visibleRef.current = allowed;
  }, [settings, focusedNodeId]);

  // ── Live force-slider changes ──
  useEffect(() => {
    updateForceConfig(simRef.current, {
      repulsion: settings.repulsion,
      idealEdgeLength: settings.linkDistance,
      attraction: settings.linkForce,
      centerGravity: settings.centerForce,
    });
  }, [settings.repulsion, settings.linkDistance, settings.linkForce, settings.centerForce]);

  // ── Focus camera: frame the concept with its neighbourhood, clear of the panel ──
  useEffect(() => {
    if (!focusedNodeId) return;
    const byId = nodeByIdRef.current;
    const node = byId.get(focusedNodeId);
    if (!node) return;
    const visible = visibleRef.current;
    const pool = [node];
    for (const id of adjacencyRef.current.get(focusedNodeId) ?? []) {
      const nb = byId.get(id);
      if (nb && (!visible || visible.has(id))) pool.push(nb);
    }
    // Wait a frame so the panel-open flag has landed in panelsRef.
    requestAnimationFrame(() => frameNodes(pool, true, FOCUS_MAX_ZOOM, FOCUS_MIN_ZOOM));
  }, [focusedNodeId, frameNodes]);

  // ── Canvas resize ──
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      sizeRef.current = { w, h };
      starsRef.current = makeStars(w, h);
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  // ── Render loop ── (deps are intentionally minimal; everything else is a ref)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !ready) return;

    const render = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) { rafRef.current = requestAnimationFrame(render); return; }

      const dpr = window.devicePixelRatio || 1;
      const { w, h } = sizeRef.current;
      const cam = cameraRef.current;
      const mom = momentumRef.current;
      const sim = simRef.current;
      const s = settingsRef.current;
      const isAmbient = ambientRef.current;
      const focusedId = focusedIdRef.current;
      const visible = visibleRef.current;
      const now = performance.now();
      const nodes = nodesRef.current;
      const domains = domainsRef.current;
      const motion = !reducedMotion;

      const entranceElapsed = (now - entranceStartRef.current) / 1000;
      const staggerStep = nodes.length ? Math.min(MAX_STAGGER_S / nodes.length, 0.04) : 0;
      const drifting = motion && s.ambientDrift;

      // ── Physics ──
      if (sim) {
        stepSimulation(sim);
        const dragging = dragNodeRef.current;
        for (const node of nodes) {
          const simNode = sim.nodeMap.get(node.id);
          if (!simNode) continue;
          if (dragging && dragging.id === node.id) {
            node.x = simNode.x;
            node.y = simNode.y;
          } else if (drifting) {
            const d = getDriftOffset(node.drift, now);
            node.x = simNode.x + d.x;
            node.y = simNode.y + d.y;
          } else {
            node.x = simNode.x;
            node.y = simNode.y;
          }
        }

        if (now - lastSpatialRebuildRef.current > 120) {
          lastSpatialRebuildRef.current = now;
          spatialRef.current.rebuild(nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, radius: n.radius })));
        }
      }

      // ── Camera ──
      if (mom.active) {
        cam.x.target -= mom.vx / cam.zoom.current;
        cam.y.target -= mom.vy / cam.zoom.current;
        cam.x.current = cam.x.target;
        cam.y.current = cam.y.target;
        stepMomentum(mom);
      }
      stepCamera(cam);

      ctx.save();
      ctx.scale(dpr, dpr);

      const zoom = cam.zoom.current;
      const hw = w / 2;
      const hh = h / 2;
      const toScreenX = (wx: number) => (wx - cam.x.current) * zoom + hw;
      const toScreenY = (wy: number) => (wy - cam.y.current) * zoom + hh;

      // ── Background: deep space — washes, parallax starfield, vignette ──
      ctx.fillStyle = CANVAS.bg;
      ctx.fillRect(0, 0, w, h);

      const wash = (x: number, y: number, r: number, color: string) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      };
      const big = Math.max(w, h);
      wash(w * 0.5, h * 0.46, big * 0.62, CANVAS.washCore);
      wash(w * 0.16, h * 0.2, big * 0.45, CANVAS.washTeal);
      wash(w * 0.84, h * 0.86, big * 0.42, CANVAS.washRose);

      // Stars drift a little with the camera (parallax), and twinkle slowly.
      for (const st of starsRef.current) {
        const px = ((st.x * w - cam.x.current * zoom * st.depth) % w + w) % w;
        const py = ((st.y * h - cam.y.current * zoom * st.depth) % h + h) % h;
        const tw = motion ? 0.72 + 0.28 * Math.sin(now * 0.001 * st.speed + st.phase) : 1;
        ctx.globalAlpha = st.a * tw;
        ctx.fillStyle = `rgb(${CANVAS.star})`;
        if (st.r < 0.7) ctx.fillRect(px, py, st.r * 1.6, st.r * 1.6);
        else { ctx.beginPath(); ctx.arc(px, py, st.r, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.globalAlpha = 1;

      const vign = ctx.createRadialGradient(hw, hh, Math.min(w, h) * 0.35, hw, hh, big * 0.82);
      vign.addColorStop(0, "rgba(0,0,0,0)");
      vign.addColorStop(1, CANVAS.bgVignette);
      ctx.fillStyle = vign;
      ctx.fillRect(0, 0, w, h);

      // Viewport bounds (world space)
      const margin = 200 / zoom;
      const vpLeft = cam.x.current - hw / zoom - margin;
      const vpRight = cam.x.current + hw / zoom + margin;
      const vpTop = cam.y.current - hh / zoom - margin;
      const vpBottom = cam.y.current + hh / zoom + margin;
      const inViewport = (n: CanvasNode) =>
        n.x >= vpLeft && n.x <= vpRight && n.y >= vpTop && n.y <= vpBottom;

      const nodeById = nodeByIdRef.current;
      const adjacency = adjacencyRef.current;

      /* Hover wins over focus: pointing at something should always tell you
         what it touches, even while a different concept is focused. */
      const highlightId = hoveredRef.current ?? focusedId;
      const highlightSet = highlightId ? adjacency.get(highlightId) : null;
      const spotlight = spotlightRef.current;
      const globalAlpha = isAmbient ? 0.62 : 1;
      const highlightDomain = highlightId ? nodeById.get(highlightId)?.data.domain : null;

      const isVisible = (id: string) => !visible || visible.has(id);
      const dimFor = (id: string): number => {
        // A spotlight from another panel outranks hover/focus dimming.
        if (spotlight) return spotlight.has(id) ? 1 : 0.14;
        if (!highlightId) return 1;
        if (id === highlightId) return 1;
        return highlightSet?.has(id) ? 0.92 : 0.18;
      };

      // ── Entrance + fade bookkeeping (before any drawing reads opacity) ──
      for (const node of nodes) {
        const target = isVisible(node.id) ? 1 : 0;
        const prog = clamp((entranceElapsed - node.rank * staggerStep) / 0.55, 0, 1);
        node.appear = motion ? prog : 1;
        node.opacity = lerp(node.opacity, easeOutCubic(motion ? prog : 1) * target, 0.16);
        const isHovered = hoveredRef.current === node.id;
        const isSpot = !!spotlight?.has(node.id);
        const targetGlow = isHovered ? 1 : node.id === focusedId ? 0.85 : isSpot ? 0.7 : 0;
        node.glowIntensity = lerp(node.glowIntensity, targetGlow, 0.14);
      }

      // ── Domain nebulae ──
      // Every concept breathes a soft cloud of its domain's colour, composited
      // additively, so a domain reads as a glowing region of the sky rather
      // than a box drawn around it.
      const regionLabels: { text: string; x: number; y: number; color: string; alpha: number }[] = [];
      if (s.showRegions && domains.length) {
        ctx.globalCompositeOperation = "lighter";
        for (let gi = 0; gi < domains.length; gi++) {
          const members = nodes.filter((n) => n.group === gi && n.opacity > 0.05 && isVisible(n.id));
          if (!members.length) continue;
          const color = domainColor(gi);
          const rgb = hexToRgb(color);
          const fade = members.reduce((m, n) => Math.max(m, n.opacity), 0);
          const emphasis = spotlight
            ? (members.some((n) => spotlight.has(n.id)) ? 1 : 0.3)
            : highlightDomain
              ? (domains[gi] === highlightDomain ? 1.2 : 0.45)
              : 1;

          for (const n of members) {
            const sx = toScreenX(n.x), sy = toScreenY(n.y);
            const r = (120 + n.data.importance * 80 + (n.data.is_hub ? 40 : 0)) * zoom;
            if (sx + r < 0 || sx - r > w || sy + r < 0 || sy - r > h) continue;
            const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
            const a = 0.055 * emphasis * n.opacity * globalAlpha;
            g.addColorStop(0, `rgba(${rgb}, ${a.toFixed(3)})`);
            g.addColorStop(0.45, `rgba(${rgb}, ${(a * 0.45).toFixed(3)})`);
            g.addColorStop(1, `rgba(${rgb}, 0)`);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(sx, sy, r, 0, Math.PI * 2);
            ctx.fill();
          }

          // Title floats above the cluster.
          let top = Infinity, sumX = 0;
          for (const n of members) { top = Math.min(top, n.y - n.radius); sumX += n.x; }
          if (domains.length > 1) {
            regionLabels.push({
              text: domains[gi].toUpperCase(),
              x: toScreenX(sumX / members.length),
              y: toScreenY(top) - Math.max(26, REGION_PAD * zoom * 0.62),
              color,
              alpha: clamp(0.8 * emphasis, 0, 0.95) * fade * globalAlpha,
            });
          }
        }
        ctx.globalCompositeOperation = "source-over";
      }

      // ── Edges ──
      type Lit = { edge: CanvasEdge; a: CanvasNode; b: CanvasNode; sx: number; sy: number; cx: number; cy: number; tx: number; ty: number; alpha: number };
      const litEdges: Lit[] = [];

      for (const edge of edgesRef.current) {
        if (edge.data.hierarchy_edge && !s.showHierarchy) continue;
        if (!isVisible(edge.source) || !isVisible(edge.target)) continue;

        const a = nodeById.get(edge.source);
        const b = nodeById.get(edge.target);
        if (!a || !b) continue;
        if (a.opacity < 0.04 && b.opacity < 0.04) continue;
        if (!inViewport(a) && !inViewport(b)) continue;

        const touchesHighlight =
          !!highlightId && (edge.source === highlightId || edge.target === highlightId);
        const inSpotlight = !!spotlight && spotlight.has(edge.source) && spotlight.has(edge.target);
        const lit = spotlight ? inSpotlight : touchesHighlight;

        let alpha = Math.min(a.opacity, b.opacity) * globalAlpha;
        if (spotlight) alpha *= inSpotlight ? 1 : 0.06;
        else if (highlightId) alpha *= touchesHighlight ? 1 : 0.1;

        const sx = toScreenX(a.x), sy = toScreenY(a.y);
        const tx = toScreenX(b.x), ty = toScreenY(b.y);
        const dx = tx - sx, dy = ty - sy;
        const cxp = (sx + tx) / 2 - dy * EDGE_CURVE;
        const cyp = (sy + ty) / 2 + dx * EDGE_CURVE;

        if (lit) {
          litEdges.push({ edge, a, b, sx, sy, cx: cxp, cy: cyp, tx, ty, alpha });
          continue;
        }

        const strength = edge.data.strength || 0.7;
        ctx.globalAlpha = clamp(alpha, 0, 1);
        if (edge.data.hierarchy_edge) {
          ctx.strokeStyle = CANVAS.edgeHierarchy;
          ctx.setLineDash([2, 4]);
          ctx.lineWidth = 0.8;
        } else {
          ctx.strokeStyle = s.colorEdgesByType
            ? `rgba(${hexToRgb(relationshipColor(edge.data.relationship_type))}, 0.42)`
            : CANVAS.edge;
          ctx.setLineDash([]);
          ctx.lineWidth = 0.45 + strength * 0.55;
        }
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(cxp, cyp, tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);

        if (s.showArrows && !edge.data.hierarchy_edge &&
            DIRECTED_RELATIONSHIPS.has(edge.data.relationship_type) && zoom > 0.35) {
          drawArrow(ctx, cxp, cyp, tx, ty, b.radius * zoom + 2, 4.5 * clamp(zoom, 0.6, 1.3));
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fill();
        }
      }

      // Lit edges, over the resting ones: gold, as in the vault's graph, fading
      // in from the source's own colour, directed, with sparks along the flow.
      for (const { edge, a, b, sx, sy, cx: cxp, cy: cyp, tx, ty, alpha } of litEdges) {
        const strength = edge.data.strength || 0.7;
        ctx.globalAlpha = clamp(alpha, 0, 1);
        if (edge.data.hierarchy_edge) {
          ctx.strokeStyle = "rgba(255, 209, 102, 0.45)";
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 4]);
        } else {
          const grad = ctx.createLinearGradient(sx, sy, tx, ty);
          grad.addColorStop(0, `rgba(${hexToRgb(domainColor(a.group))}, 0.85)`);
          grad.addColorStop(0.35, CANVAS.highlight);
          grad.addColorStop(1, CANVAS.highlight);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.1 + strength * 0.9;
          ctx.shadowColor = "rgba(255, 209, 102, 0.55)";
          ctx.shadowBlur = 6;
        }
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(cxp, cyp, tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;

        const directed = !edge.data.hierarchy_edge && DIRECTED_RELATIONSHIPS.has(edge.data.relationship_type);
        if (directed) {
          drawArrow(ctx, cxp, cyp, tx, ty, b.radius * zoom + 4, clamp(6 + strength * 2, 6, 8.5) * clamp(zoom, 0.7, 1.3));
          ctx.fillStyle = CANVAS.highlight;
          ctx.fill();

          if (motion && !isAmbient) {
            const len = Math.hypot(tx - sx, ty - sy);
            const count = len > 220 ? 2 : 1;
            ctx.fillStyle = "#fff7e0";
            ctx.shadowColor = "rgba(255, 209, 102, 0.9)";
            ctx.shadowBlur = 8;
            for (let k = 0; k < count; k++) {
              const t = ((now / 1700) + edge.phase + k / count) % 1;
              const t2 = 0.08 + t * 0.84;
              const px = quadAt(t2, sx, cxp, tx), py = quadAt(t2, sy, cyp, ty);
              ctx.globalAlpha = clamp(alpha, 0, 1) * Math.sin(t * Math.PI);
              ctx.beginPath();
              ctx.arc(px, py, 1.5, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.shadowBlur = 0;
          }
        }
      }

      ctx.globalAlpha = 1;

      // ── Nodes ──
      // Points of light, not glossy balls: a flat luminous disc in the domain's
      // colour, a hot core, and an additive halo. Hubs burn brightest.
      for (const node of nodes) {
        if (node.opacity < 0.01) continue;
        if (!inViewport(node)) continue;

        const sx = toScreenX(node.x), sy = toScreenY(node.y);
        const scale = motion ? 0.4 + 0.6 * easeOutBack(node.appear) : 1;
        const screenR = Math.max(node.radius * zoom * scale, 1.4);
        const dim = dimFor(node.id);
        const finalOpacity = node.opacity * dim * globalAlpha;

        const fill = domainColor(node.group);
        const rgb = hexToRgb(fill);
        const isHovered = hoveredRef.current === node.id;

        // Halo (additive).
        const halo = (node.data.is_hub ? 0.9 : 0.35 + node.data.importance * 0.4) + node.glowIntensity * 0.7;
        if (screenR > 1.5) {
          const haloR = screenR * (node.data.is_hub ? 4.4 : 3.0) * (1 + node.glowIntensity * 0.35);
          const g = ctx.createRadialGradient(sx, sy, screenR * 0.4, sx, sy, haloR);
          g.addColorStop(0, `rgba(${rgb}, ${(0.42 * halo * finalOpacity).toFixed(3)})`);
          g.addColorStop(0.35, `rgba(${rgb}, ${(0.12 * halo * finalOpacity).toFixed(3)})`);
          g.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 1;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sx, sy, haloR, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalCompositeOperation = "source-over";
        }

        // Body: luminous from the centre out, never lit from one side.
        ctx.globalAlpha = finalOpacity;
        if (screenR > 3) {
          const body = ctx.createRadialGradient(sx, sy, 0, sx, sy, screenR);
          const core = node.data.is_hub || isHovered ? 0.72 : 0.42;
          body.addColorStop(0, lighten(fill, core));
          body.addColorStop(0.55, lighten(fill, 0.08));
          body.addColorStop(1, fill);
          ctx.fillStyle = body;
        } else {
          ctx.fillStyle = fill;
        }
        ctx.beginPath();
        ctx.arc(sx, sy, screenR, 0, Math.PI * 2);
        ctx.fill();

        // A whisper of a rim keeps neighbouring discs from merging.
        if (screenR > 4) {
          ctx.globalAlpha = finalOpacity * 0.35;
          ctx.strokeStyle = lighten(fill, 0.6);
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }

        // Hubs: a faint orbit, so load-bearing concepts read at a glance.
        if (node.data.is_hub && zoom > 0.2) {
          ctx.globalAlpha = finalOpacity * 0.32;
          ctx.beginPath();
          ctx.arc(sx, sy, screenR + 5, 0, Math.PI * 2);
          ctx.strokeStyle = lighten(fill, 0.3);
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Hover / focus: a gold ring, the same gold as the lit links.
        if (node.glowIntensity > 0.04) {
          ctx.globalAlpha = node.glowIntensity * 0.9 * finalOpacity;
          ctx.beginPath();
          ctx.arc(sx, sy, screenR + 4 + node.glowIntensity * 2.5, 0, Math.PI * 2);
          ctx.strokeStyle = CANVAS.highlight;
          ctx.lineWidth = 1.4;
          ctx.shadowColor = "rgba(255, 209, 102, 0.7)";
          ctx.shadowBlur = 10;
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        if (node.id === focusedId && motion && !isAmbient) {
          // A slow sonar pulse marks the focused concept without shouting.
          const p = ((now - focusStartRef.current) / 2400) % 1;
          ctx.globalAlpha = finalOpacity * (1 - p) * 0.5;
          ctx.beginPath();
          ctx.arc(sx, sy, screenR + 7 + p * 30, 0, Math.PI * 2);
          ctx.strokeStyle = CANVAS.highlight;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      ctx.globalAlpha = 1;

      // ── Labels ──
      // Own pass, so no node can paint over a label. Every label is collision
      // checked against node discs, other labels and the domain titles; the
      // more important concept wins and the loser drops out (or flips above
      // its node when there's room there).
      const placed: Box[] = [];

      // Domain titles first: they're few and they anchor the reading.
      if (regionLabels.length && zoom > 0.18) {
        ctx.font = `600 10px Inter, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const ls = "letterSpacing" in ctx;
        if (ls) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "2.2px";
        for (const rl of regionLabels) {
          const tw = ctx.measureText(rl.text).width;
          // Keep a long title on screen rather than letting it run off an edge.
          rl.x = clamp(rl.x, tw / 2 + 12, Math.max(tw / 2 + 12, w - tw / 2 - 12));
          const box = { l: rl.x - tw / 2 - 4, r: rl.x + tw / 2 + 4, t: rl.y - 8, b: rl.y + 8 };
          if (placed.some((p) => overlaps(box, p))) continue;
          placed.push(box);
          ctx.globalAlpha = rl.alpha;
          ctx.fillStyle = lighten(rl.color, 0.35);
          ctx.shadowColor = `rgba(${hexToRgb(rl.color)}, 0.6)`;
          ctx.shadowBlur = 12;
          ctx.fillText(rl.text, rl.x, rl.y);
          ctx.shadowBlur = 0;
        }
        if (ls) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
        ctx.globalAlpha = 1;
      }

      if (s.showLabels && zoom > 0.12) {
        const priority = (n: CanvasNode) =>
          n.id === hoveredRef.current ? 4 :
          n.id === focusedId ? 3 :
          spotlight?.has(n.id) ? 2 :
          highlightSet?.has(n.id) ? 1 : 0;
        const ordered = nodes
          .filter((n) => n.opacity > 0.15 && isVisible(n.id) && inViewport(n))
          .sort((a, b) =>
            priority(b) - priority(a) ||
            (b.data.importance + b.degree * 0.02) - (a.data.importance + a.degree * 0.02));

        // Node discs are obstacles for every label but their own.
        const discs = ordered.map((n) => {
          const r = n.radius * zoom + 2;
          const x = toScreenX(n.x), y = toScreenY(n.y);
          return { id: n.id, box: { l: x - r, r: x + r, t: y - r, b: y + r } };
        });

        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.lineJoin = "round";

        for (const node of ordered) {
          const dim = dimFor(node.id);
          if (dim < 0.4) continue;
          const pr = priority(node);
          const strong = node.data.is_hub || node.data.importance >= 0.8;

          // Zoomed out, only the concepts that carry the map keep a label.
          if (!pr && zoom < 0.5 && !strong) continue;

          const sx = toScreenX(node.x), sy = toScreenY(node.y);
          const screenR = Math.max(node.radius * zoom, 1.4);
          const fontSize = clamp((10.5 + node.data.importance * 2) * Math.sqrt(zoom), 10, 15);
          const lineH = fontSize * 1.18;
          ctx.font = `${pr >= 3 ? 600 : strong ? 500 : 400} ${fontSize.toFixed(1)}px Inter, system-ui, sans-serif`;

          const lines = node.lines;
          let tw = 0;
          for (const l of lines) tw = Math.max(tw, ctx.measureText(l).width);
          const th = lines.length * lineH;
          const tagExtra = pr >= 3 ? 16 : 0;

          const below = { l: sx - tw / 2 - 3, r: sx + tw / 2 + 3, t: sy + screenR + 7, b: sy + screenR + 7 + th + tagExtra };
          const above = { l: below.l, r: below.r, t: sy - screenR - 7 - th - tagExtra, b: sy - screenR - 7 };
          const right = { l: sx + screenR + 6, r: sx + screenR + 12 + tw, t: sy - th / 2, b: sy + th / 2 };
          const left = { l: sx - screenR - 12 - tw, r: sx - screenR - 6, t: sy - th / 2, b: sy + th / 2 };
          if (below.r < -40 || below.l > w + 40 || above.t > h + 20 || below.b < -20) continue;

          // Load-bearing concepts may sit over a minor node's disc; everything
          // else has to find clear space.
          const blocked = (box: Box) =>
            placed.some((p) => overlaps(box, p)) ||
            (!strong && discs.some((d) => d.id !== node.id && overlaps(box, d.box)));

          let box: Box | null = null;
          let side: "below" | "above" | "right" | "left" = "below";
          for (const [name, cand] of [["below", below], ["above", above], ["right", right], ["left", left]] as const) {
            if (!blocked(cand)) { box = cand; side = name; break; }
          }
          // The concept you're pointing at always gets its name, regardless.
          if (!box && pr >= 3) box = below;
          if (!box) continue;
          placed.push(box);
          // Side placements are drawn centred in their box like the others.
          const lx = side === "right" || side === "left" ? (box.l + box.r) / 2 : sx;

          const alpha = clamp(node.opacity * dim * globalAlpha, 0, 1);

          if (pr >= 3) {
            // Hovered / focused: a tag with the concept's type underneath, so
            // the type stays one glance away now that colour means domain.
            const sub = `${typeStyle(node.data.concept_type).label}${node.data.is_hub ? " · hub" : ""}`;
            const subSize = 9.5;
            ctx.save();
            ctx.font = `500 ${subSize}px Inter, system-ui, sans-serif`;
            const subW = ctx.measureText(sub.toUpperCase()).width + sub.length * 0.9;
            ctx.restore();
            const pw = Math.max(box.r - box.l - 6, subW) + 18;
            const ph = th + subSize + 13;
            const pxl = lx - pw / 2;
            const pyt = side === "above" ? box.b - ph + 4 : box.t - 5;
            ctx.globalAlpha = alpha;
            roundRect(ctx, pxl, pyt, pw, ph, 8);
            ctx.fillStyle = CANVAS.pill;
            ctx.fill();
            ctx.strokeStyle = "rgba(255, 209, 102, 0.45)";
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = CANVAS.labelStrong;
            lines.forEach((l, i) => ctx.fillText(l, lx, pyt + 5 + i * lineH));
            const fontNow = ctx.font;
            ctx.font = `500 ${subSize}px Inter, system-ui, sans-serif`;
            const lsOk = "letterSpacing" in ctx;
            if (lsOk) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0.9px";
            ctx.fillStyle = `rgba(${hexToRgb(domainColor(node.group))}, 0.95)`;
            ctx.fillText(sub.toUpperCase(), lx, pyt + 6 + th);
            if (lsOk) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
            ctx.font = fontNow;
            continue;
          }

          ctx.globalAlpha = alpha * 0.9;
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = CANVAS.labelHalo;
          lines.forEach((l, i) => ctx.strokeText(l, lx, box!.t + i * lineH));
          ctx.globalAlpha = alpha;
          ctx.fillStyle = strong || pr ? CANVAS.labelStrong : CANVAS.label;
          lines.forEach((l, i) => ctx.fillText(l, lx, box!.t + i * lineH));
        }
        ctx.globalAlpha = 1;
      }

      // Relationship names on the lit links — lowest priority, placed last.
      // A wide spotlight (a whole study tier) would sprout a pill on every link.
      if (litEdges.length && zoom > 0.45 && !isAmbient && (!spotlight || spotlight.size <= 2)) {
        ctx.font = `500 10px Inter, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const { edge, sx, sy, cx: cxp, cy: cyp, tx, ty, alpha } of litEdges) {
          if (edge.data.hierarchy_edge) continue;
          const text = edge.data.relationship_type.replace(/_/g, " ");
          const mx = quadAt(0.5, sx, cxp, tx), my = quadAt(0.5, sy, cyp, ty);
          const tw = ctx.measureText(text).width;
          const box = { l: mx - tw / 2 - 6, r: mx + tw / 2 + 6, t: my - 8, b: my + 8 };
          if (placed.some((p) => overlaps(box, p))) continue;
          placed.push(box);
          const color = relationshipColor(edge.data.relationship_type);
          ctx.globalAlpha = clamp(alpha, 0, 1) * 0.95;
          roundRect(ctx, box.l, box.t, box.r - box.l, box.b - box.t, 8);
          ctx.fillStyle = CANVAS.pill;
          ctx.fill();
          ctx.strokeStyle = `rgba(${hexToRgb(color)}, 0.45)`;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = lighten(color, 0.25);
          ctx.fillText(text, mx, my + 0.5);
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore();
      rafRef.current = requestAnimationFrame(render);
    };

    rafRef.current = requestAnimationFrame(render);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [ready, reducedMotion]);

  /* ── Pointer input ── (pointer events, so touch works) */

  const pickNode = useCallback((clientX: number, clientY: number): CanvasNode | null => {
    const world = screenToWorld(clientX, clientY);
    const hit = spatialRef.current.nearest(world, HOVER_SLOP / cameraRef.current.zoom.current);
    if (!hit) return null;
    const visible = visibleRef.current;
    if (visible && !visible.has(hit.id)) return null;
    return nodeByIdRef.current.get(hit.id) ?? null;
  }, [screenToWorld]);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (ambientRef.current) return;
    const canvas = canvasRef.current;
    canvas?.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const [p, q] = [...pointersRef.current.values()];
      pinchRef.current = { dist: Math.hypot(p.x - q.x, p.y - q.y), zoom: cameraRef.current.zoom.target };
      panRef.current.active = false;
      dragNodeRef.current = null;
      return;
    }
    if (pointersRef.current.size > 2) return;

    momentumRef.current.active = false;
    momentumRef.current.vx = 0;
    momentumRef.current.vy = 0;

    const node = pickNode(e.clientX, e.clientY);
    if (node) {
      dragNodeRef.current = { id: node.id, moved: false, startX: e.clientX, startY: e.clientY };
      const sn = simRef.current?.nodeMap.get(node.id);
      if (sn) sn.pinned = true;
      if (canvas) canvas.style.cursor = "grabbing";
      return;
    }

    panRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    if (canvas) canvas.style.cursor = "grabbing";
  }, [pickNode]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (ambientRef.current) return;
    const cam = cameraRef.current;
    const canvas = canvasRef.current;

    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Pinch-to-zoom
    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [p, q] = [...pointersRef.current.values()];
      const dist = Math.hypot(p.x - q.x, p.y - q.y);
      cam.zoom.target = clamp(pinchRef.current.zoom * (dist / (pinchRef.current.dist || 1)), MIN_ZOOM, MAX_ZOOM);
      return;
    }

    const drag = dragNodeRef.current;
    if (drag) {
      if (!drag.moved &&
          Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > DRAG_THRESHOLD) {
        drag.moved = true;
      }
      if (drag.moved) {
        const world = screenToWorld(e.clientX, e.clientY);
        const sn = simRef.current?.nodeMap.get(drag.id);
        if (sn) { sn.x = world.x; sn.y = world.y; sn.vx = 0; sn.vy = 0; }
        // Without reheating, a settled sim is frozen and neighbours won't follow.
        reheat(simRef.current, 0.32);
      }
      return;
    }

    if (panRef.current.active) {
      const dx = e.clientX - panRef.current.lastX;
      const dy = e.clientY - panRef.current.lastY;
      cam.x.current -= dx / cam.zoom.current;
      cam.y.current -= dy / cam.zoom.current;
      cam.x.target = cam.x.current;
      cam.y.target = cam.y.current;
      momentumRef.current.vx = dx;
      momentumRef.current.vy = dy;
      panRef.current.lastX = e.clientX;
      panRef.current.lastY = e.clientY;
      return;
    }

    const node = pickNode(e.clientX, e.clientY);
    hoveredRef.current = node?.id ?? null;
    if (canvas) canvas.style.cursor = node ? "pointer" : "grab";
  }, [pickNode, screenToWorld]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (ambientRef.current) return;
    const canvas = canvasRef.current;
    canvas?.releasePointerCapture?.(e.pointerId);
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;

    const drag = dragNodeRef.current;
    if (drag) {
      const sn = simRef.current?.nodeMap.get(drag.id);
      if (sn) sn.pinned = false;
      dragNodeRef.current = null;

      // A press that never moved is a click: focus the concept.
      if (!drag.moved) {
        const node = nodeByIdRef.current.get(drag.id);
        if (node) {
          const connected = edgesRef.current
            .filter((edge) => edge.source === node.id || edge.target === node.id)
            .map((edge) => edge.data);
          onNodeFocus(node.data, connected);
        }
      } else {
        reheat(simRef.current, 0.2);
      }
      if (canvas) canvas.style.cursor = "pointer";
      return;
    }

    if (panRef.current.active) {
      panRef.current.active = false;
      const mom = momentumRef.current;
      const moved = Math.abs(mom.vx) > 1 || Math.abs(mom.vy) > 1;
      if (moved) mom.active = true;
      else onNodeFocus(null, []);   // tap on empty space clears focus
    }
    if (canvas) canvas.style.cursor = hoveredRef.current ? "pointer" : "grab";
  }, [onNodeFocus]);

  const handlePointerLeave = useCallback(() => {
    hoveredRef.current = null;
    panRef.current.active = false;
    pointersRef.current.clear();
    pinchRef.current = null;
    const drag = dragNodeRef.current;
    if (drag) {
      const sn = simRef.current?.nodeMap.get(drag.id);
      if (sn) sn.pinned = false;
      dragNodeRef.current = null;
    }
  }, []);

  /** Double-click empty space to frame the whole graph again. */
  const handleDoubleClick = useCallback((e: React.MouseEvent) => {
    if (ambientRef.current) return;
    if (!pickNode(e.clientX, e.clientY)) fitView(true);
  }, [pickNode, fitView]);

  /* React attaches onWheel passively, so preventDefault() there logs a warning
     and does nothing. Bind it natively instead. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (ambientRef.current) return;
      e.preventDefault();
      const cam = cameraRef.current;
      // Proportional to the scroll distance, so trackpads glide instead of
      // jumping 14% per tiny event; ctrl+wheel is a trackpad pinch.
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const factor = Math.exp(clamp(-delta * (e.ctrlKey ? 0.01 : 0.0018), -0.5, 0.5));
      const newZoom = clamp(cam.zoom.target * factor, MIN_ZOOM, MAX_ZOOM);
      const before = screenToWorld(e.clientX, e.clientY);
      cam.zoom.target = newZoom;
      cam.x.target = before.x - (e.clientX - sizeRef.current.w / 2) / newZoom;
      cam.y.target = before.y - (e.clientY - sizeRef.current.h / 2) / newZoom;
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [screenToWorld]);

  // ── Controls exposed to the HUD ──
  const zoomIn = useCallback(() => {
    const cam = cameraRef.current;
    cam.zoom.target = clamp(cam.zoom.target * 1.35, MIN_ZOOM, MAX_ZOOM);
  }, []);
  const zoomOut = useCallback(() => {
    const cam = cameraRef.current;
    cam.zoom.target = clamp(cam.zoom.target / 1.35, MIN_ZOOM, MAX_ZOOM);
  }, []);
  const fitAndClear = useCallback(() => {
    onNodeFocus(null, []);
    panelsRef.current = { ...panelsRef.current, concept: false };
    fitView(true);
  }, [fitView, onNodeFocus]);

  useEffect(() => {
    if (!controlsRef) return;
    controlsRef.current = { zoomIn, zoomOut, fitView: fitAndClear };
    return () => { controlsRef.current = null; };
  }, [controlsRef, zoomIn, zoomOut, fitAndClear]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0"
      aria-label="Interactive concept map"
      role="img"
      style={{
        cursor: ambient ? "default" : "grab",
        opacity: ready ? 1 : 0,
        transition: "opacity 0.6s cubic-bezier(0.16, 1, 0.3, 1)",
        pointerEvents: ambient ? "none" : "auto",
        touchAction: "none",
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onDoubleClick={handleDoubleClick}
    />
  );
}

/** Build an arrowhead path at the target end of a curve, backed off the rim. */
function drawArrow(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, tx: number, ty: number, back: number, size: number,
) {
  const tanX = tx - cx, tanY = ty - cy;
  const tl = Math.hypot(tanX, tanY) || 1;
  const ux = tanX / tl, uy = tanY / tl;
  const ax = tx - ux * back, ay = ty - uy * back;
  const ang = Math.atan2(uy, ux);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(ax - size * Math.cos(ang - 0.42), ay - size * Math.sin(ang - 0.42));
  ctx.lineTo(ax - size * 0.65 * Math.cos(ang), ay - size * 0.65 * Math.sin(ang));
  ctx.lineTo(ax - size * Math.cos(ang + 0.42), ay - size * Math.sin(ang + 0.42));
  ctx.closePath();
}
