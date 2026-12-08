"use client";

import { useState, useRef, useEffect, type DragEvent } from "react";
import { getExamples, getHealth, type ExampleSummary } from "@/lib/api";

interface UploadPanelProps {
  visible: boolean;
  isProcessing: boolean;
  progressMessage?: string | null;
  serverError?: string | null;
  onUpload: (file: File, apiKey?: string) => void;
  onLoadExample: (docId: string) => void;
  /** Dismiss the card and explore the graph already running behind it. */
  onDismiss?: () => void;
  backdropTitle?: string | null;
}

const API_KEY_STORAGE = "km_api_key";

export default function UploadPanel({
  visible,
  isProcessing,
  progressMessage,
  serverError,
  onUpload,
  onLoadExample,
  onDismiss,
  backdropTitle,
}: UploadPanelProps) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverHasKey, setServerHasKey] = useState<boolean | null>(null);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [showKeyField, setShowKeyField] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Examples ship with the app — no fetch, no loading state, no failure mode.
  const examples: ExampleSummary[] = getExamples();

  useEffect(() => {
    getHealth()
      .then((h) => { setServerHasKey(h.server_has_key); setApiOnline(true); })
      .catch(() => { setServerHasKey(null); setApiOnline(false); });
    try {
      const saved = localStorage.getItem(API_KEY_STORAGE);
      if (saved) { setApiKey(saved); setShowKeyField(true); }
    } catch {}
  }, []);

  if (!visible) return null;

  const shownError = serverError ?? error;
  const keyRequired = serverHasKey === false;
  const uploadDisabled = apiOnline === false;

  const persistKey = (v: string) => {
    setApiKey(v);
    try {
      if (v.trim()) localStorage.setItem(API_KEY_STORAGE, v.trim());
      else localStorage.removeItem(API_KEY_STORAGE);
    } catch {}
  };

  const handleFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Only PDF files are supported.");
      return;
    }
    if (uploadDisabled) {
      setError("The processing server is unreachable right now, so uploads are offline. The example maps below still work.");
      return;
    }
    if (keyRequired && !apiKey.trim()) {
      setError("Add your own API key below to process a PDF — or explore an example, which needs no key.");
      setShowKeyField(true);
      return;
    }
    setError(null);
    onUpload(file, apiKey.trim() || undefined);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  return (
    <div
      className="absolute inset-0 z-40 overflow-y-auto animate-fade-in"
      /* Light enough that the live graph behind stays readable — it's the
         strongest thing on the page. No backdrop-filter here: nesting one
         under the card's own blur made Chromium composite the canvas on top
         of the card's text. */
      style={{ background: "radial-gradient(ellipse at center, rgba(4,4,11,0.42) 0%, rgba(4,4,11,0.12) 45%, rgba(4,4,11,0.5) 100%)" }}
      onMouseDown={(e) => {
        // Click the backdrop to dismiss into the live graph behind it.
        if (e.target === e.currentTarget && onDismiss && !isProcessing) onDismiss();
      }}
    >
      {/* min-h-full + flex centring, rather than centring the scroller itself:
          a centred overflow container clips its top on short screens. */}
      <div
        className="min-h-full flex items-center justify-center px-4 py-10"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && onDismiss && !isProcessing) onDismiss();
        }}
      >
      <div className="glass-panel landing-card w-full max-w-[34rem] overflow-hidden animate-crystallize">
        <div className="px-8 pt-8 pb-1 text-center">
          {/* The mark is a tiny graph — the product in one glyph. */}
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-2xl"
               style={{
                 background: "radial-gradient(circle at 50% 40%, rgba(124,58,237,0.35), rgba(14,116,144,0.12) 70%)",
                 border: "1px solid rgba(185,168,255,0.28)",
                 boxShadow: "0 0 28px rgba(185,168,255,0.18)",
               }}>
            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none">
              <path d="M6 7.5 12 5l6 4.5M6 7.5l2 9.5m10-7.5-2 8M8 17l8-.5M12 5l-4 12" stroke="rgba(200,206,255,0.55)" strokeWidth="1.1" />
              <circle cx="6" cy="7.5" r="2.2" fill="#a78bfa" />
              <circle cx="12" cy="5" r="1.7" fill="#22d3ee" />
              <circle cx="18" cy="9.5" r="2" fill="#34d399" />
              <circle cx="8" cy="17" r="1.9" fill="#fbbf24" />
              <circle cx="16" cy="16.5" r="2.3" fill="#f0509a" />
            </svg>
          </div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]" style={{ color: "var(--text-bright)" }}>
            Knowledge Mapper
          </h1>
          <p className="mt-2 text-[13.5px] leading-relaxed max-w-sm mx-auto" style={{ color: "var(--text-secondary)" }}>
            Turn a PDF into a living map of how its ideas connect — concepts, prerequisites and causes, inferred by an LLM.
          </p>
        </div>

        <div className="px-7 pb-7 pt-5">
          {isProcessing ? (
            <div className="rounded-xl p-10 text-center" style={{ background: "var(--void-raised)", border: "1px solid var(--glass-border)" }}>
              <div className="mx-auto h-8 w-8 rounded-full border-2 animate-spin mb-4"
                   style={{ borderColor: "rgba(185,168,255,0.15)", borderTopColor: "var(--accent)" }} />
              <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                {progressMessage || "Analyzing document structure..."}
              </p>
              <p className="text-xs mt-1.5" style={{ color: "var(--text-muted)" }}>
                Extracting concepts and inferring relationships
              </p>
              <p className="text-[11px] mt-3" style={{ color: "var(--text-ghost)" }}>
                Typically 10–30 seconds, depending on document length
              </p>
            </div>
          ) : (
            <>
              {/* ── Example gallery — bundled, instant, offline-safe ── */}
              <div className="mb-5">
                <p className="text-[10.5px] font-medium uppercase tracking-[0.12em] mb-2.5" style={{ color: "var(--text-muted)" }}>
                  Explore an example · no key needed
                </p>
                <div className="flex flex-col gap-2">
                  {examples.map((ex) => (
                    <button
                      key={ex.id}
                      onClick={() => onLoadExample(ex.id)}
                      className="group text-left rounded-xl px-4 py-3 transition-all duration-200 hover-card example-card"
                      style={{ background: "var(--void-raised)", border: "1px solid var(--glass-border)" }}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[13.5px] font-medium" style={{ color: "var(--text-bright)" }}>{ex.title}</span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                            {ex.node_count} concepts · {ex.edge_count} links
                          </span>
                          <svg className="h-3.5 w-3.5 example-arrow" style={{ color: "var(--accent)" }}
                               fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="m9 5 7 7-7 7" />
                          </svg>
                        </span>
                      </div>
                      {ex.domains?.length > 0 && (
                        <p className="mt-1 text-[11.5px] truncate" style={{ color: "var(--text-muted)" }}>
                          {ex.domains.join(" · ")}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3 mb-4">
                <div className="h-px flex-1" style={{ background: "var(--glass-border)" }} />
                <span className="text-[11px]" style={{ color: "var(--text-ghost)" }}>or upload your own</span>
                <div className="h-px flex-1" style={{ background: "var(--glass-border)" }} />
              </div>

              {/* ── Drop zone ── */}
              <div
                onDrop={onDrop}
                onDragOver={(e) => { e.preventDefault(); if (!uploadDisabled) setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onClick={() => {
                  if (uploadDisabled) {
                    setError("The processing server is unreachable right now, so uploads are offline. The example maps below still work.");
                    return;
                  }
                  fileInputRef.current?.click();
                }}
                className="cursor-pointer rounded-xl px-6 py-5 text-center transition-all duration-300 flex items-center gap-4"
                style={{
                  background: dragging ? "rgba(185,168,255,0.04)" : "var(--void-raised)",
                  border: `1px solid ${dragging ? "rgba(185,168,255,0.3)" : "var(--glass-border)"}`,
                  boxShadow: dragging ? "0 0 40px rgba(185,168,255,0.08)" : "none",
                  opacity: uploadDisabled ? 0.55 : 1,
                }}
              >
                <input ref={fileInputRef} type="file" accept=".pdf" className="hidden"
                       onChange={() => { const f = fileInputRef.current?.files?.[0]; if (f) handleFile(f); }} />
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                     style={{ background: "var(--void-surface)", border: "1px solid var(--glass-border)" }}>
                  <svg className="h-5 w-5" style={{ color: "var(--text-muted)" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                          d="M7 16a4 4 0 0 1-.88-7.903A5 5 0 1 1 15.9 6L16 6a5 5 0 0 1 1 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                </div>
                <div className="text-left">
                  <p className="text-[13.5px]" style={{ color: "var(--text-primary)" }}>
                    Drop a PDF here, or <span style={{ color: "var(--accent)" }} className="font-medium">browse files</span>
                  </p>
                  <p className="text-[11.5px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                    Text-based PDF · up to 50 MB{keyRequired ? " · needs an API key" : ""}
                  </p>
                </div>
              </div>

              {/* ── Backend unreachable: say so, instead of hiding UI ── */}
              {uploadDisabled && (
                <div className="mt-3 rounded-lg px-4 py-2.5 text-[11px] flex items-start gap-2 leading-relaxed"
                     style={{ color: "#d8a040", background: "rgba(210,140,20,0.06)", border: "1px solid rgba(210,140,20,0.15)" }}>
                  <svg className="h-3.5 w-3.5 mt-px shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                          d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                  </svg>
                  <span>Live PDF processing is offline right now — every example map below still works.</span>
                </div>
              )}

              {!uploadDisabled && (
                <div className="mt-3">
                  {!showKeyField ? (
                    <button onClick={() => setShowKeyField(true)} className="text-xs transition-colors"
                            style={{ color: "var(--text-muted)" }}>
                      {keyRequired ? "Add your API key to upload →" : "Use your own API key →"}
                    </button>
                  ) : (
                    <div className="rounded-lg p-3" style={{ background: "var(--void-raised)", border: "1px solid var(--glass-border)" }}>
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => persistKey(e.target.value)}
                        placeholder="DeepSeek / OpenAI-compatible API key"
                        spellCheck={false}
                        autoComplete="off"
                        className="w-full rounded-md px-3 py-2 text-sm outline-none"
                        style={{ background: "var(--void-surface)", border: "1px solid var(--glass-border)", color: "var(--text-primary)" }}
                      />
                      <p className="text-[11px] mt-2 leading-relaxed" style={{ color: "var(--text-ghost)" }}>
                        Stored only in your browser and sent solely with your upload — never logged.
                        {keyRequired
                          ? " The public demo has no shared key, so uploading your own PDF needs one. Examples always work without a key."
                          : ""}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {shownError && (
                <div className="mt-3 rounded-lg px-4 py-3 text-sm flex items-start gap-2.5"
                     style={{ color: "#e87a86", background: "rgba(220,50,80,0.06)", border: "1px solid rgba(220,50,80,0.15)" }}>
                  <svg className="h-4 w-4 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                          d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                  </svg>
                  <span className="leading-relaxed">{shownError}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* ── Dismiss into the graph already running behind this card ──
             Always rendered while the card is up, so its space is reserved and
             it doesn't pop in a beat after paint once the backdrop finishes
             loading. Disabled until there's actually a graph to explore. */}
        {!isProcessing && (
          <button
            onClick={onDismiss}
            disabled={!onDismiss}
            className="w-full px-8 py-3 text-[11px] flex items-center justify-center gap-2 border-t
                       transition-opacity duration-300 hover-chip disabled:cursor-default"
            style={{
              color: "var(--text-muted)",
              borderColor: "rgba(255,255,255,0.04)",
              opacity: onDismiss ? 1 : 0.35,
            }}
          >
            <span>
              Explore the map behind this{backdropTitle ? ` — ${backdropTitle}` : ""}
            </span>
            <kbd className="px-1.5 py-0.5 rounded text-[9px]"
                 style={{ background: "var(--void-surface)", border: "1px solid var(--glass-border)" }}>Esc</kbd>
          </button>
        )}
      </div>
      </div>
    </div>
  );
}
