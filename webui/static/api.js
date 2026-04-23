// plugins/webui/static/api.js — Fetch wrappers for all /api/* endpoints
// Matches actual backend routes in src/api/routes.ts and src/api/chat.ts
const BASE = "/api";

async function get(path) {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
  return res.json();
}

async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path}: ${res.status}`);
  return res.json();
}

async function del(path) {
  const res = await fetch(`${BASE}${path}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`DELETE ${path}: ${res.status}`);
  return res.json();
}

// --- GET /api/status ---
export const getStatus = () => get("/status");

// --- GET /api/sessions (Discord sessions list) ---
export const getSessions = () => get("/sessions");

// --- GET /api/sessions/:id ---
export const getSession = (id) => get(`/sessions/${id}`);

// --- GET /api/sessions/:id/messages (Discord session history — read-only) ---
export const getSessionMessages = (id) => get(`/sessions/${id}/messages`);

// --- GET /api/cron ---
export const getCronJobs = () => get("/cron");

// --- GET /api/config ---
export const getConfig = () => get("/config");

// --- GET /api/logs ---
export const getLogs = (lines = 200) => get(`/logs?lines=${lines}`);

// --- GET /api/usage ---
export const getUsage = () => get("/usage");

// --- GET /api/sessions/:id/usage ---
export const getSessionUsage = (id) => get(`/sessions/${id}/usage`);

// ---------------------------------------------------------------------------
// Chat API (SSE streaming) — src/api/chat.ts
// ---------------------------------------------------------------------------

// POST /api/chat/sessions — create a new chat session
export const createChatSession = (agentId) =>
  post("/chat/sessions", { agentId });

// POST /api/chat/sessions/:id/message — send message, returns SSE stream
// Returns the raw Response so the caller can read the SSE event stream.
export async function sendChatMessageSSE(sessionId, message) {
  const res = await fetch(`${BASE}/chat/sessions/${sessionId}/message`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`POST /chat/sessions/${sessionId}/message: ${res.status} ${text}`);
  }
  return res; // caller reads res.body as SSE
}

// GET /api/chat/sessions/:id/messages — chat session history
export const getChatMessages = (sessionId) =>
  get(`/chat/sessions/${sessionId}/messages`);

// POST /api/chat/sessions/:id/abort — abort current response
export const abortChat = (sessionId) =>
  post(`/chat/sessions/${sessionId}/abort`, {});

// DELETE /api/chat/sessions/:id — delete chat session
export const deleteChatSession = (sessionId) =>
  del(`/chat/sessions/${sessionId}`);

// --- Agents (derived from status) ---
export const getAgents = () => get("/status").then(s => s.agents ?? []);
