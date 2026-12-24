import { authClient } from "./auth/client";
import type { TripPreferences } from "./preferences";
import type { ProfileRequest } from "./profile";
import { preparePicture, type Attachment } from "./attachments";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export type Message = { id: string; role: "user" | "assistant"; content: string; error?: boolean; request_id?: string; trip_map?: unknown };
export type Conversation = { id: string; title: string; created_at?: string; updated_at: string };
export type PendingRequest = { id: string; question: string; status: "running" | "failed"; lease_expires_at: string };
export type QueryRequest = { question: string; thread_id: string; request_id: string; preferences?: TripPreferences & ProfileRequest };
export type QueryResponse = { answer: string; trip_map?: unknown; thread_id: string; request_id: string };

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  // Neon Auth 0.6 caches /token as a session-shaped response. Force this request
  // through the SDK fetch path so the separate API always receives { token }.
  const { data, error } = await authClient.token({ fetchOptions: { headers: { "X-Force-Fetch": "true" } } });
  if (error || !data?.token) throw new Error("Please sign in again.");
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init, cache: "no-store", signal: AbortSignal.timeout(path === "/query" ? 135000 : path.startsWith("/attachments") ? 100000 : 15000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.token}`, ...init.headers },
    });
  } catch {
    throw new Error("The server could not be reached or the request timed out. Retry to check for your saved answer.");
  }
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => undefined);
  if (response.status === 401) await authClient.signOut();
  if (!response.ok) throw new Error(result?.error ?? `Request failed (HTTP ${response.status}).`);
  if (result === undefined) throw new Error("The server returned an invalid response.");
  return result as T;
}

export const sendQuery = (body: QueryRequest) => api<QueryResponse>("/query", { method: "POST", body: JSON.stringify(body) });

/**
 * Calls onSteps with what the planner is doing for a running request, until the returned stop() is called.
 * One sign-in token is fetched for the whole wait, instead of one per check. Failures only end the updates.
 */
export function watchProgress(requestId: string, onSteps: (steps: string[]) => void): () => void {
  let stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => { stopped = true; clearTimeout(timer); };
  void (async () => {
    const { data } = await authClient.token({ fetchOptions: { headers: { "X-Force-Fetch": "true" } } }).catch(() => ({ data: null }));
    const check = async () => {
      if (stopped || !data?.token) return;
      try {
        const response = await fetch(`${API_URL}/query/${requestId}/progress`, {
          cache: "no-store", signal: AbortSignal.timeout(5000), headers: { Authorization: `Bearer ${data.token}` } });
        if (response.status === 401 || response.status === 403) return stop();
        const result = response.ok ? await response.json() : null;
        if (!stopped && Array.isArray(result?.steps)) onSteps(result.steps.filter((s: unknown) => typeof s === "string"));
      } catch { /* try again on the next tick */ }
      if (!stopped) timer = setTimeout(check, 1500);
    };
    timer = setTimeout(check, 800);
  })();
  return stop;
}
// Titles are the start of the first message; leave out what was attached to it.
export const listConversations = async () => (await api<Conversation[]>("/conversations"))
  .map((c) => ({ ...c, title: c.title.replace(/\s+Attached: [\s\S]*$/, "") || c.title }));
export const loadMessages = (id: string) => api<Message[]>(`/conversations/${id}/messages`);
export const loadPending = (id: string) => api<PendingRequest | null>(`/conversations/${id}/pending`);
export const deleteConversation = (id: string) => api<void>(`/conversations/${id}`, { method: "DELETE" });

export type PlaceDetails = {
  title: string; summary: string; link: string | null;
  photo: { url: string; source: string; author: string; license: string } | null;
};
export const loadPlaceDetails = (places: { name: string; area: string; lat: number; lon: number }[]) =>
  api<{ enabled: boolean; places: (PlaceDetails | null)[] }>("/places", { method: "POST", body: JSON.stringify({ places }) });

export async function readFile(file: File, kind: "file" | "receipt"): Promise<Attachment> {
  const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (pdf && file.size > 5_000_000) throw new Error("That file is too big. PDFs can be up to 5 MB.");
  if (!pdf && !file.type.startsWith("image/")) throw new Error("Add a JPG, PNG or WebP picture, or a PDF.");
  const body = pdf ? file : await preparePicture(file);
  return api<Attachment>(`/attachments/file?kind=${kind}`, { method: "POST", body, headers: { "Content-Type": pdf ? "application/pdf" : "image/jpeg" } });
}
export const readLink = (url: string) => api<Attachment>("/attachments/link", { method: "POST", body: JSON.stringify({ url }) });

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/ready`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    return res.ok;
  } catch { return false; }
}
