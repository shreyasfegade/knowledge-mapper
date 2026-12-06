import { EXAMPLE_SUMMARIES, isExampleId, loadExample } from "./examples";

export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

/** How long to wait on a plain GET before deciding the backend isn't there. */
const REQUEST_TIMEOUT_MS = 12_000;

/**
 * Turn a transport/HTTP failure into something worth showing a human.
 *
 * Raw response bodies used to be rendered verbatim in the UI, so a backend 500
 * put a wall of HTML in front of the user.
 */
function friendlyError(status: number, body: string): string {
  const snippet = body.trim().slice(0, 200);
  if (status === 404) return "That graph could not be found — it may have been removed.";
  if (status === 400 || status === 422) {
    // These carry a real, human-written message from the backend.
    return snippet || "The server could not process that document.";
  }
  if (status === 413) return "That file is too large. The limit is 50 MB.";
  if (status === 429) return "The server is rate-limited right now. Try again in a moment.";
  if (status >= 500) return "The server hit an error processing that. Try again in a moment.";
  return snippet || `Request failed (${status}).`;
}

export class ApiUnreachableError extends Error {
  constructor() {
    super("Can't reach the processing server. Bundled examples still work.");
    this.name = "ApiUnreachableError";
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      headers: { "Content-Type": "application/json", ...options?.headers },
      signal: controller.signal,
      ...options,
    });
  } catch {
    // Network failure, DNS failure, CORS rejection, or timeout — from the
    // caller's point of view these are all "the backend isn't reachable".
    throw new ApiUnreachableError();
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw new Error(friendlyError(res.status, await res.text().catch(() => "")));
  }
  return res.json();
}

// ── Types ──

export interface Theme {
  name: string;
  description: string;
  importance: number;
}

export interface ConceptualDomain {
  name: string;
  scope: string;
  weight: number;
  key_terms: string[];
}

export interface RootConcept {
  name: string;
  definition: string;
}

export interface GlobalUnderstanding {
  document_summary: string;
  major_themes: Theme[];
  conceptual_domains: ConceptualDomain[];
  root_concepts: RootConcept[];
  educational_structure: string;
  learning_flow: string;
}

export interface Concept {
  id: string;
  label: string;
  summary: string;
  confidence: number;
  concept_type: "foundation" | "mechanism" | "process" | "application" | "abstraction" | "derived";
  abstraction_level: "root" | "branch" | "leaf";
  educational_role: "central" | "supporting" | "detail";
  importance: number;
  parent_id: string | null;
  children_ids: string[];
  domain: string;
  theme: string;
  prerequisite_labels: string[];
}

export interface Relationship {
  id: string;
  source_id: string;
  target_id: string;
  source_label: string;
  target_label: string;
  relationship_type: string;
  strength: number;
  reasoning: string;
  cross_domain: boolean;
}

export interface HubConcept {
  concept_id: string;
  label: string;
  hub_score: number;
  degree: number;
  cross_domain_edges: number;
}

export interface GraphNode {
  id: string;
  label: string;
  summary: string;
  concept_type: string;
  abstraction_level: string;
  educational_role: string;
  importance: number;
  domain: string;
  theme: string;
  hub_score: number;
  is_hub: boolean;
  parent_id: string | null;
  children_ids: string[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relationship_type: string;
  strength: number;
  hierarchy_edge: boolean;
  cross_domain: boolean;
  reasoning: string;
}

export interface GraphData {
  nodes: { data: GraphNode; position: { x: number; y: number } }[];
  edges: { data: GraphEdge }[];
  hub_concept_ids: string[];
}

export interface UploadResponse {
  document_id: string;
  filename: string;
  char_count: number;
  text: string;
  text_truncated: boolean;
  global_understanding: GlobalUnderstanding;
  concepts: Concept[];
  relationships?: Relationship[];
  hub_concepts?: HubConcept[];
  graph?: GraphData;
  /** Set on the graphs bundled with the app; absent on user uploads. */
  is_example?: boolean;
  example_title?: string;
}

export interface ExampleSummary {
  id: string;
  slug: string;
  title: string;
  summary: string;
  node_count: number;
  edge_count: number;
  domains: string[];
}

export interface HealthInfo {
  status: string;
  version: string;
  server_has_key: boolean;
}

// ── API methods ──

const UPLOAD_TIMEOUT_MS = 300_000; // 5 minutes for large PDFs with many chunks

export async function uploadDocument(
  file: File,
  onProgress?: (message: string) => void,
  apiKey?: string
): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);

  // A per-request key (bring-your-own-key) lets a visitor process a PDF without
  // the server holding a key. Never logged or persisted server-side.
  const headers: Record<string, string> = {};
  if (apiKey && apiKey.trim()) headers["X-API-Key"] = apiKey.trim();

  try {
    let res: Response;
    try {
      res = await fetch(`${API_URL}/upload`, {
        method: "POST",
        body: formData,
        headers,
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      throw new ApiUnreachableError();
    }
    if (!res.ok) {
      throw new Error(friendlyError(res.status, await res.text().catch(() => "")));
    }
    const { job_id } = await res.json();
    
    if (onProgress) onProgress("Initializing...");

    return await new Promise<UploadResponse>((resolve, reject) => {
      const es = new EventSource(`${API_URL}/stream/${job_id}`);
      
      const cleanup = () => {
        es.close();
        clearTimeout(timer);
      };

      es.addEventListener("progress", (e) => {
        if (onProgress) onProgress(e.data);
      });

      es.addEventListener("complete", (e) => {
        cleanup();
        try {
          const raw = JSON.parse(e.data);
          
          // Validate and normalize critical fields
          const validated: UploadResponse = {
            document_id: String(raw.document_id ?? ""),
            filename: String(raw.filename ?? ""),
            char_count: Number(raw.char_count ?? 0),
            text: String(raw.text ?? ""),
            text_truncated: Boolean(raw.text_truncated ?? false),
            global_understanding: raw.global_understanding && typeof raw.global_understanding === "object"
              ? raw.global_understanding
              : { document_summary: "", major_themes: [], conceptual_domains: [], root_concepts: [], educational_structure: "", learning_flow: "" },
            concepts: Array.isArray(raw.concepts) ? raw.concepts : [],
            relationships: Array.isArray(raw.relationships) ? raw.relationships : [],
            hub_concepts: Array.isArray(raw.hub_concepts) ? raw.hub_concepts : [],
            graph: raw.graph && raw.graph.nodes ? raw.graph : undefined,
          };
          resolve(validated);
        } catch (err) {
          reject(new Error("Failed to parse completion result"));
        }
      });

      es.addEventListener("error", (e: any) => {
        cleanup();
        reject(new Error(e.data || "Stream disconnected or failed"));
      });
      
      es.addEventListener("ping", () => {
        // Just keeping connection alive
      });
    });
    
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(
        "Request timed out after 5 minutes. The document may be too large or the API is slow."
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch a processed document by id.
 *
 * Example ids resolve from the bundle that ships with the app, so the demo
 * graphs open instantly and keep working when the backend is down or cold.
 * Only real, user-uploaded documents go over the network.
 */
export async function getDocument(docId: string): Promise<UploadResponse> {
  if (isExampleId(docId)) return loadExample(docId);
  return request(`/document/${docId}`);
}

/**
 * The example gallery. Served straight from the bundle — synchronous, offline,
 * and immune to a cold Railway dyno.
 */
export function getExamples(): ExampleSummary[] {
  return EXAMPLE_SUMMARIES;
}

/** Backend health — includes whether the server has its own API key. */
export function getHealth(): Promise<HealthInfo> {
  return request(`/health`);
}
