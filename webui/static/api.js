// plugins/webui/static/api.js — Fetch wrappers for all /api/* endpoints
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

// --- Status ---
export const getStatus = () => get("/status");

// --- Sessions ---
export const getSessions = () => get("/sessions");
export const getSession = (id) => get(`/sessions/${id}`);
export const getSessionMessages = (id) => get(`/sessions/${id}/messages`);

// --- Cron ---
export const getCronJobs = () => get("/cron");

// --- Config ---
export const getConfig = () => get("/config");

// --- Logs ---
export const getLogs = (lines = 200) => get(`/logs?lines=${lines}`);

// --- Usage ---
export const getUsage = () => get("/usage");
export const getSessionUsage = (id) => get(`/sessions/${id}/usage`);

// --- Chat ---
export const sendChatMessage = (agentId, message) =>
  post("/chat/message", { agentId, message });

export const getChatHistory = (sessionId) =>
  get(`/chat/history?sessionId=${sessionId}`);

// --- Agents (via agent manager) ---
export const getAgents = () => get("/status").then(s => s.agents ?? []);
