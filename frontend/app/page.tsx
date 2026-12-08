"use client";

import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import {
  uploadDocument,
  getDocument,
  ApiUnreachableError,
  type UploadResponse,
  type GraphNode,
  type GraphEdge,
  type GraphData,
} from "@/lib/api";
import { DEFAULT_EXAMPLE_ID, loadExample } from "@/lib/examples";
import { graphToMarkdown, downloadText } from "@/lib/export";
import KnowledgeCanvas, { type CanvasControls } from "@/components/canvas/KnowledgeCanvas";
import ConceptPanel from "@/components/panels/ConceptPanel";
import UploadPanel from "@/components/panels/UploadPanel";
import SearchPalette from "@/components/panels/SearchPalette";
import StudyPanel from "@/components/panels/StudyPanel";
import HUD from "@/components/hud/HUD";
import GraphControls, { type GraphSettings, DEFAULT_SETTINGS } from "@/components/hud/GraphControls";
import Legend from "@/components/hud/Legend";
import { domainColorMap } from "@/lib/palette";

type AppState = "awaiting" | "processing" | "exploring";

export default function KnowledgeMapperApp() {
  const [appState, setAppState] = useState<AppState>("awaiting");
  const [result, setResult] = useState<UploadResponse | null>(null);
  const [graphData, setGraphData] = useState<GraphData | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /* The landing card floats over a real, already-running graph. Until it's
     dismissed the canvas is ambient: it drifts, but swallows no input. */
  const [isPreview, setIsPreview] = useState(true);

  const [focusedNode, setFocusedNode] = useState<GraphNode | null>(null);
  const [focusedEdges, setFocusedEdges] = useState<GraphEdge[]>([]);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [studyOpen, setStudyOpen] = useState(false);
  const [highlightIds, setHighlightIds] = useState<string[] | null>(null);
  const [settings, setSettings] = useState<GraphSettings>(DEFAULT_SETTINGS);

  const canvasControlsRef = useRef<CanvasControls | null>(null);

  /* Chrome dims after a few still seconds, so the map has the stage. */
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (appState !== "exploring") { setIdle(false); return; }
    let t = window.setTimeout(() => setIdle(true), 4000);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), 4000);
    };
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    window.addEventListener("wheel", wake, { passive: true });
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      window.removeEventListener("wheel", wake);
    };
  }, [appState]);

  // ── Enter a fully-processed graph ──
  const enterGraph = useCallback((data: UploadResponse) => {
    setResult(data);
    setGraphData(data.graph ?? null);
    setFileName(data.filename || null);
    setIsPreview(false);
    setAppState("exploring");
  }, []);

  // ── Upload handler ──
  const handleUpload = useCallback(async (file: File, apiKey?: string) => {
    setFileName(file.name);
    setAppState("processing");
    setError(null);
    setFocusedNode(null);
    setFocusedEdges([]);
    setFocusedNodeId(null);
    setProgressMessage(null);

    try {
      const data = await uploadDocument(file, setProgressMessage, apiKey);
      if (data.graph?.nodes?.length) {
        enterGraph(data);
        if (data.document_id) {
          window.history.replaceState(null, "", `?doc=${data.document_id}`);
        }
      } else {
        setError("No concepts could be extracted from this document. Try a denser, text-based PDF.");
        setAppState("awaiting");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong while processing the document.");
      setAppState("awaiting");
    }
  }, [enterGraph]);

  // ── Load a bundled example (instant, no key, no network) ──
  const loadExampleGraph = useCallback((docId: string) => {
    setError(null);
    loadExample(docId)
      .then((data) => {
        if (!data.graph?.nodes?.length) throw new Error("empty");
        enterGraph(data);
        window.history.replaceState(null, "", `?doc=${docId}`);
      })
      .catch(() => setError("This example could not be loaded."));
  }, [enterGraph]);

  // ── First paint: a real graph, immediately ──
  // Either the shared ?doc= graph, or the default example running as ambient
  // backdrop behind the landing card. Never a blank screen.
  useEffect(() => {
    const docId = new URLSearchParams(window.location.search).get("doc");
    let cancelled = false;

    if (!docId) {
      loadExample(DEFAULT_EXAMPLE_ID)
        .then((data) => {
          if (cancelled || !data.graph?.nodes?.length) return;
          setResult(data);
          setGraphData(data.graph);
          setFileName(data.filename || null);
        })
        .catch(() => {/* backdrop is decorative; failure is not worth surfacing */});
      return () => { cancelled = true; };
    }

    setAppState("processing");
    setProgressMessage("Loading saved graph…");

    getDocument(docId)
      .then((data) => {
        if (cancelled) return;
        if (data.graph?.nodes?.length) {
          enterGraph(data);
        } else {
          setError("This saved graph is empty or could not be loaded.");
          setAppState("awaiting");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiUnreachableError
            ? "Can't reach the server for that saved graph — but the bundled examples below work offline."
            : "Couldn't find that saved graph. It may have been removed."
        );
        window.history.replaceState(null, "", window.location.pathname);
        setAppState("awaiting");
      });

    return () => { cancelled = true; };
  }, [enterGraph]);

  // ── Promote the ambient backdrop into a real exploration ──
  const exploreBackdrop = useCallback(() => {
    if (!graphData) return;
    setIsPreview(false);
    setAppState("exploring");
    if (result?.document_id) {
      window.history.replaceState(null, "", `?doc=${result.document_id}`);
    }
  }, [graphData, result]);

  const handleNodeFocus = useCallback((node: GraphNode | null, edges: GraphEdge[]) => {
    setFocusedNode(node);
    setFocusedEdges(edges);
    setFocusedNodeId(node?.id ?? null);
  }, []);

  const navigateToConcept = useCallback((nodeId: string) => {
    if (!graphData) return;
    const nodeEntry = graphData.nodes.find((n) => n.data.id === nodeId);
    if (!nodeEntry) return;

    const connectedEdges = graphData.edges
      .filter((e) => e.data.source === nodeId || e.data.target === nodeId)
      .map((e) => e.data);

    setFocusedNode(nodeEntry.data);
    setFocusedEdges(connectedEdges);
    setFocusedNodeId(nodeId);
    // A hover spotlight from the row just clicked would otherwise outlive it.
    setHighlightIds(null);
  }, [graphData]);

  const handleExport = useCallback(() => {
    if (!result) return;
    const base = (result.filename || "knowledge-map").replace(/\.pdf$/i, "");
    downloadText(`${base}.md`, graphToMarkdown(result));
  }, [result]);

  const handleCopyLink = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href).catch(() => {});
    }
  }, []);

  const dismissFocus = useCallback(() => {
    setFocusedNode(null);
    setFocusedEdges([]);
    setFocusedNodeId(null);
    setHighlightIds(null);
  }, []);

  // ── Back to the landing card, with the backdrop running again ──
  const handleUploadNew = useCallback(() => {
    setAppState("awaiting");
    setError(null);
    dismissFocus();
    window.history.replaceState(null, "", window.location.pathname);

    loadExample(DEFAULT_EXAMPLE_ID)
      .then((data) => {
        if (!data.graph?.nodes?.length) return;
        setResult(data);
        setGraphData(data.graph);
        setFileName(data.filename || null);
        setIsPreview(true);
      })
      .catch(() => { setGraphData(null); setIsPreview(true); });
  }, [dismissFocus]);

  // ── Keyboard shortcuts ──
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // `e.key` is "K" under shift or capslock, so compare case-insensitively.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (appState === "exploring") setSearchOpen((v) => !v);
      }
      // Single-key canvas shortcuts — but never while typing in a field.
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (appState === "exploring" && !searchOpen && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const c = canvasControlsRef.current;
        if (e.key === "f" || e.key === "F" || e.key === "0") { e.preventDefault(); c?.fitView(); return; }
        if (e.key === "=" || e.key === "+") { e.preventDefault(); c?.zoomIn(); return; }
        if (e.key === "-" || e.key === "_") { e.preventDefault(); c?.zoomOut(); return; }
        if (e.key === "/") { e.preventDefault(); setSearchOpen(true); return; }
      }
      if (e.key === "Escape") {
        if (searchOpen) setSearchOpen(false);
        else if (focusedNode) dismissFocus();
        else if (studyOpen) { setStudyOpen(false); setHighlightIds(null); }
        else if (appState === "awaiting" && graphData) exploreBackdrop();
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [appState, searchOpen, focusedNode, dismissFocus, graphData, exploreBackdrop, studyOpen]);

  const nodesById = useMemo(
    () => new Map((graphData?.nodes ?? []).map((n) => [n.data.id, n.data] as const)),
    [graphData],
  );

  /** Domain → colour, shared by the canvas, legend and every panel. */
  const domainColors = useMemo(
    () => domainColorMap((graphData?.nodes ?? []).map((n) => n.data.domain)),
    [graphData],
  );

  const toggleDomain = useCallback((domain: string) => {
    setSettings((s) => ({
      ...s,
      hiddenDomains: s.hiddenDomains.includes(domain)
        ? s.hiddenDomains.filter((d) => d !== domain)
        : [...s.hiddenDomains, domain],
    }));
  }, []);

  const searchItems = graphData?.nodes.map((n) => ({
    id: n.data.id,
    label: n.data.label,
    domain: n.data.domain,
    concept_type: n.data.concept_type,
  })) ?? [];

  const showCard = appState === "awaiting" || appState === "processing";

  return (
    <div className={`fixed inset-0 overflow-hidden ${idle ? "ui-idle" : ""}`} style={{ background: "var(--void)" }}>
      {/* ── Knowledge Canvas — always mounted once a graph exists, so the very
             first paint already shows a living map behind the landing card. ── */}
      {graphData && (
        <div className="absolute inset-0" style={{ zIndex: 5 }}>
          <KnowledgeCanvas
            graphData={graphData}
            onNodeFocus={handleNodeFocus}
            focusedNodeId={focusedNodeId}
            controlsRef={canvasControlsRef}
            settings={settings}
            ambient={isPreview}
            highlightIds={highlightIds}
            conceptPanelOpen={!!focusedNode && appState === "exploring"}
            studyPanelOpen={studyOpen && appState === "exploring"}
          />
        </div>
      )}

      <UploadPanel
        visible={showCard}
        isProcessing={appState === "processing"}
        progressMessage={progressMessage}
        serverError={error}
        onUpload={handleUpload}
        onLoadExample={loadExampleGraph}
        onDismiss={graphData ? exploreBackdrop : undefined}
        backdropTitle={result?.example_title ?? null}
      />

      {appState === "exploring" && (
        <>
          <HUD
            filename={fileName}
            nodeCount={graphData?.nodes.length ?? 0}
            edgeCount={graphData?.edges.length ?? 0}
            controlsRef={canvasControlsRef}
            onUploadNew={handleUploadNew}
            onExport={handleExport}
            onCopyLink={handleCopyLink}
            shareEnabled={!!result?.document_id}
            studyOpen={studyOpen}
            onToggleStudy={() => setStudyOpen((v) => !v)}
          />
          <GraphControls
            settings={settings}
            onChange={setSettings}
            graphData={graphData}
            hasFocus={!!focusedNodeId}
          />
          <StudyPanel
            open={studyOpen}
            onClose={() => { setStudyOpen(false); setHighlightIds(null); }}
            result={result}
            graphData={graphData}
            domainColors={domainColors}
            onNavigate={navigateToConcept}
            onHighlight={setHighlightIds}
          />
          {!focusedNode && (
            <Legend
              graphData={graphData}
              domainColors={domainColors}
              hiddenDomains={settings.hiddenDomains}
              onToggleDomain={toggleDomain}
              offsetForStudy={studyOpen}
            />
          )}
          <ConceptPanel
            node={focusedNode}
            edges={focusedEdges}
            nodesById={nodesById}
            domainColors={domainColors}
            onNavigate={navigateToConcept}
            onDismiss={dismissFocus}
            onHighlight={setHighlightIds}
            offsetForStudy={studyOpen}
          />
        </>
      )}

      <SearchPalette
        visible={searchOpen}
        items={searchItems}
        domainColors={domainColors}
        onSelect={navigateToConcept}
        onClose={() => setSearchOpen(false)}
      />
    </div>
  );
}
