import { ImageResponse } from "next/og";

/**
 * Social preview card. Previously a shared link rendered as a blank tile,
 * which is a bad look for something whose whole point is that it's visual.
 *
 * Rendered at build/request time by Next's built-in OG runtime — no extra
 * dependency, and no external asset fetches (which the runtime disallows).
 */
export const alt = "Knowledge Mapper — a PDF rendered as a map of connected concepts";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/* A small, hand-placed constellation — enough to read as a knowledge graph.
   Deliberately kept clear of the lower-left, where the wordmark sits. */
const NODES: { x: number; y: number; r: number; c: string }[] = [
  { x: 700, y: 232, r: 27, c: "#8b8bf0" },
  { x: 519, y: 143, r: 17, c: "#5ec98a" },
  { x: 879, y: 152, r: 19, c: "#4fc0e0" },
  { x: 566, y: 330, r: 15, c: "#e0a848" },
  { x: 862, y: 342, r: 18, c: "#a878e8" },
  { x: 392, y: 224, r: 11, c: "#e86888" },
  { x: 1010, y: 246, r: 13, c: "#5ec98a" },
  { x: 700, y: 63,  r: 10, c: "#4fc0e0" },
  { x: 1063, y: 386, r: 11, c: "#8b8bf0" },
  { x: 302, y: 101, r: 8,  c: "#a878e8" },
  { x: 1148, y: 292, r: 10, c: "#e0a848" },
  { x: 1124, y: 146, r: 9,  c: "#e86888" },
];

const EDGES: [number, number][] = [
  [0, 1], [0, 2], [0, 3], [0, 4], [0, 7], [0, 6],
  [1, 5], [1, 7], [1, 9], [2, 7], [2, 6], [2, 11],
  [3, 5], [4, 6], [4, 8], [4, 10], [6, 8], [6, 11],
];

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: 1200,
          height: 630,
          display: "flex",
          position: "relative",
          background: "#080a11",
          fontFamily: "sans-serif",
        }}
      >
        {/* viewBox + explicit style dimensions are both required: without them
            Satori lays the SVG out by flex rules and stretches the circles into
            ellipses. */}
        <svg
          width={1200}
          height={630}
          viewBox="0 0 1200 630"
          preserveAspectRatio="xMidYMid meet"
          style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630 }}
        >
          {EDGES.map(([a, b], i) => (
            <line
              key={i}
              x1={NODES[a].x} y1={NODES[a].y}
              x2={NODES[b].x} y2={NODES[b].y}
              stroke="#96a2be" strokeOpacity={0.32} strokeWidth={1.6}
            />
          ))}
          {NODES.map((n, i) => (
            <circle key={i} cx={n.x} cy={n.y} r={n.r} fill={n.c} />
          ))}
        </svg>

        {/* Scrim under the wordmark. Satori needs explicit dimensions here —
            `inset: 0` alone collapses the element and the gradient never paints. */}
        <div
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            width: 1200,
            height: 268,
            display: "flex",
            background: "linear-gradient(to top, rgba(8,10,17,0.96) 24%, rgba(8,10,17,0) 100%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 72,
            bottom: 68,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div style={{ fontSize: 62, fontWeight: 700, color: "#e8e8f2", letterSpacing: -1.6 }}>
            Knowledge Mapper
          </div>
          <div style={{ fontSize: 27, color: "#8a8ab0", marginTop: 12 }}>
            Turn a PDF into a living map of how its ideas connect
          </div>
        </div>
      </div>
    ),
    size,
  );
}
