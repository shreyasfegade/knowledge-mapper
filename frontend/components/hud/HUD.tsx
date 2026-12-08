"use client";

import { useState, useEffect } from "react";
import type { CanvasControls } from "@/components/canvas/KnowledgeCanvas";

interface HUDProps {
  filename: string | null;
  nodeCount: number;
  edgeCount: number;
  controlsRef: React.RefObject<CanvasControls | null>;
  onUploadNew: () => void;
  onExport: () => void;
  onCopyLink: () => void;
  shareEnabled: boolean;
  studyOpen: boolean;
  onToggleStudy: () => void;
}

export default function HUD({
  filename, nodeCount, edgeCount, controlsRef, onUploadNew, onExport, onCopyLink, shareEnabled,
  studyOpen, onToggleStudy,
}: HUDProps) {
  const getControls = () => controlsRef.current;
  const [copied, setCopied] = useState(false);

  /* Resolved after mount so the server-rendered markup can't disagree with the
     client about which platform this is. */
  const [modKey, setModKey] = useState("Ctrl");
  useEffect(() => {
    const mac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
    setModKey(mac ? "⌘" : "Ctrl");
  }, []);

  const handleCopy = () => {
    onCopyLink();
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <>
      {/* Top-left: study toggle + document info, clearing the study drawer */}
      <div
        className={
          "ui-fade absolute top-5 z-30 flex items-center gap-2 animate-fade-in-up " +
          "transition-[left] duration-300 " +
          (studyOpen ? "left-5 md:left-[392px]" : "left-5")
        }
      >
        <button
          onClick={onToggleStudy}
          title="Study guide — summary, learning order, themes and domains"
          aria-pressed={studyOpen}
          className="glass-panel-subtle px-3 py-2 flex items-center gap-2 hover-border cursor-pointer shrink-0"
          style={studyOpen
            ? { borderColor: "rgba(185,168,255,0.35)", background: "rgba(185,168,255,0.10)" }
            : undefined}
        >
          <svg className="h-3.5 w-3.5" style={{ color: studyOpen ? "var(--accent)" : "var(--text-secondary)" }}
               fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25" />
          </svg>
          <span className="text-xs hidden sm:inline"
                style={{ color: studyOpen ? "var(--accent)" : "var(--text-secondary)" }}>
            Study
          </span>
        </button>

        <div className="glass-panel-subtle pl-3.5 pr-4 py-2 flex items-center gap-3
                        max-w-[calc(100vw-15rem)] sm:max-w-[min(50vw,24rem)] min-w-0">
        <svg className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent)" }}
             fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
        </svg>
        {/* leading-5 + py on the parent: `truncate` alone was clipping descenders. */}
        <span className="text-xs font-medium truncate leading-5 min-w-0" style={{ color: "var(--text-primary)" }}>
          {filename || "Knowledge map"}
        </span>
        {/* Spelled out — "39l" read as "391" in a lowercase-L monospace. */}
          <span className="text-[10px] shrink-0 tabular-nums leading-5 whitespace-nowrap hidden md:inline"
                style={{ color: "var(--text-muted)" }}>
            {nodeCount} concepts · {edgeCount} links
          </span>
        </div>
      </div>

      {/* Top-right: actions */}
      <div className="ui-fade absolute top-5 right-5 z-30 flex items-center gap-2 animate-fade-in-up">
        {shareEnabled && (
          <button
            onClick={handleCopy}
            title="Copy a shareable link to this graph"
            className="glass-panel-subtle px-3 py-2 flex items-center gap-2 hover-border cursor-pointer"
          >
            <svg className="h-3.5 w-3.5" style={{ color: copied ? "var(--accent)" : "var(--text-secondary)" }}
                 fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {copied ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="m4.5 12.75 6 6 9-13.5" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                      d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
              )}
            </svg>
            <span className="text-xs hidden sm:inline" style={{ color: copied ? "var(--accent)" : "var(--text-secondary)" }}>
              {copied ? "Copied" : "Share"}
            </span>
          </button>
        )}

        <button
          onClick={onExport}
          title="Export as Markdown (Obsidian-style wikilinks)"
          className="glass-panel-subtle px-3 py-2 flex items-center gap-2 hover-border cursor-pointer"
        >
          <svg className="h-3.5 w-3.5" style={{ color: "var(--text-secondary)" }}
               fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
          </svg>
          <span className="text-xs hidden sm:inline" style={{ color: "var(--text-secondary)" }}>Export</span>
        </button>

        <button
          onClick={onUploadNew}
          title="Map a new document"
          className="glass-panel-subtle px-3 py-2 flex items-center gap-2 hover-border cursor-pointer"
        >
          <svg className="h-3.5 w-3.5" style={{ color: "var(--text-secondary)" }}
               fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          <span className="text-xs hidden sm:inline" style={{ color: "var(--text-secondary)" }}>New</span>
        </button>
      </div>

      {/* Bottom-right: zoom controls */}
      <div className="ui-fade absolute bottom-6 right-5 z-30 glass-panel-subtle flex flex-col gap-0.5 p-1 animate-fade-in-up">
        {[
          { d: "M12 5v14m7-7H5", label: "Zoom in (+)", fn: () => getControls()?.zoomIn() },
          { d: "M19 12H5", label: "Zoom out (−)", fn: () => getControls()?.zoomOut() },
          {
            d: "M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9m6 0h3.5A1.5 1.5 0 0 1 20 5.5V9m0 6v3.5a1.5 1.5 0 0 1-1.5 1.5H15m-6 0H5.5A1.5 1.5 0 0 1 4 18.5V15",
            label: "Fit the whole graph (F)",
            fn: () => getControls()?.fitView(),
          },
        ].map(({ d, label, fn }) => (
          <button
            key={label}
            onClick={fn}
            title={label}
            aria-label={label}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover-chip"
            style={{ color: "var(--text-secondary)" }}
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d={d} />
            </svg>
          </button>
        ))}
      </div>

      {/* Bottom center: interaction hints */}
      <div className="ui-fade absolute bottom-6 left-1/2 -translate-x-1/2 z-30 animate-fade-in pointer-events-none
                      hidden 2xl:flex items-center gap-3 whitespace-nowrap"
           style={{ animationDelay: "0.8s" }}>
        <Hint keys={[modKey, "K"]} label="Search" />
        <Dot />
        <Hint keys={["F"]} label="Fit" />
        <Dot />
        <Hint label="Click a concept to focus" />
        <Dot />
        <Hint label="Drag to rearrange" />
      </div>
    </>
  );
}

function Dot() {
  return <span className="text-[10px]" style={{ color: "var(--text-ghost)" }}>·</span>;
}

function Hint({ keys, label }: { keys?: string[]; label: string }) {
  return (
    <span className="text-[10px] flex items-center gap-1.5" style={{ color: "var(--text-ghost)" }}>
      {keys?.map((k) => (
        <kbd key={k} className="px-1.5 py-0.5 rounded text-[9px]"
             style={{ background: "var(--void-surface)", border: "1px solid var(--glass-border)" }}>
          {k}
        </kbd>
      ))}
      <span>{label}</span>
    </span>
  );
}
