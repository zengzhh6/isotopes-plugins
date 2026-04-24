// plugins/webui/static/app.js — Preact SPA with tab routing
const { h, render, useState, useEffect, useCallback, useRef, html } = window.__preact;

import { Sidebar } from "./components/sidebar.js";
import { Header } from "./components/header.js";
import { Footer } from "./components/footer.js";
import { Dashboard } from "./components/dashboard.js";
import { getConfig, getLogs, getCronJobs, getSessions, getSessionMessages, getStatus, getUsage, createChatSession, sendChatMessageSSE, getChatMessages, abortChat } from "./api.js";
import { formatRelativeTime } from "./utils/format.js";

// ---------------------------------------------------------------------------
// Chat Page
// ---------------------------------------------------------------------------
// Helper: parse tool info from toolCall/toolResult content
function parseToolInfo(content) {
  try {
    const obj = typeof content === "string" ? JSON.parse(content) : content;
    const name = obj?.name ?? obj?.toolName ?? "tool";
    let summary = "";
    const args = obj?.arguments ?? obj?.args ?? obj?.input ?? {};
    const argsObj = typeof args === "string" ? (() => { try { return JSON.parse(args); } catch { return {}; } })() : args;

    if (name === "exec" || name === "shell" || name === "bash") {
      summary = argsObj?.command ?? argsObj?.cmd ?? "";
      if (summary.length > 60) summary = summary.slice(0, 57) + "…";
    } else if (name === "read_file" || name === "write_file" || name === "edit" || name === "edit_file") {
      const p = argsObj?.path ?? argsObj?.file ?? argsObj?.file_path ?? "";
      summary = p.split(/[/\\]/).pop() || p;
    } else if (name === "list_dir" || name === "ls") {
      summary = argsObj?.path ?? argsObj?.dir ?? "";
    } else if (name === "subagent") {
      summary = argsObj?.task ?? argsObj?.prompt ?? "";
      if (summary.length > 50) summary = summary.slice(0, 47) + "…";
    }
    return { name, summary };
  } catch { return { name: "tool", summary: "" }; }
}

// Helper: check if tool result indicates success
function isToolSuccess(content) {
  try {
    const obj = typeof content === "string" ? JSON.parse(content) : content;
    if (obj?.exit_code !== undefined) return obj.exit_code === 0;
    if (obj?.error) return false;
    return true;
  } catch { return true; }
}

// Helper: strip <inbound_meta> XML tags from user message content
function stripInboundMeta(text) {
  if (typeof text !== "string") return text;
  // Remove <inbound_meta ...>...</inbound_meta> block and any leading whitespace after it
  return text.replace(/<inbound_meta[^>]*>[\s\S]*?<\/inbound_meta>\s*/g, "").trim();
}

// Helper: extract sender name from <inbound_meta> XML if present
function extractSenderName(text) {
  if (typeof text !== "string") return null;
  const match = text.match(/<inbound_meta[^>]*>[\s\S]*?author="([^"]*)"[\s\S]*?<\/inbound_meta>/);
  if (match) return match[1];
  const nameMatch = text.match(/<inbound_meta[^>]*>[\s\S]*?name="([^"]*)"[\s\S]*?<\/inbound_meta>/);
  return nameMatch ? nameMatch[1] : null;
}

// Collapsed tool badge component — shows toolCall with optional merged toolResult
function ToolBadge({ role, content, toolName, toolCall, toolResult }) {
  const [expanded, setExpanded] = useState(false);
  let name, summary;
  if (toolCall) {
    name = toolCall.name || "tool";
    const args = toolCall.arguments ?? toolCall.args ?? toolCall.input ?? {};
    const argsObj = typeof args === "string" ? (() => { try { return JSON.parse(args); } catch { return {}; } })() : args;
    summary = "";
    if (name === "exec" || name === "shell" || name === "bash") {
      summary = argsObj?.command ?? argsObj?.cmd ?? "";
      if (summary.length > 60) summary = summary.slice(0, 57) + "…";
    } else if (name === "read_file" || name === "write_file" || name === "edit" || name === "edit_file") {
      const p = argsObj?.path ?? argsObj?.file ?? argsObj?.file_path ?? "";
      summary = p.split(/[/\\]/).pop() || p;
    } else if (name === "subagent") {
      summary = argsObj?.task ?? argsObj?.prompt ?? "";
      if (summary.length > 50) summary = summary.slice(0, 47) + "…";
    } else {
      // Generic: show first string arg value as summary
      const firstVal = Object.values(argsObj).find(v => typeof v === "string");
      if (firstVal && firstVal.length <= 60) summary = firstVal;
      else if (firstVal) summary = firstVal.slice(0, 57) + "…";
    }
  } else if (toolName) {
    name = toolName;
    summary = "";
  } else {
    ({ name, summary } = parseToolInfo(content));
  }

  // Determine success from merged toolResult
  const hasResult = !!toolResult;
  const success = hasResult ? isToolSuccess(toolResult.content) : (role === "toolResult" ? isToolSuccess(content) : null);
  const isErr = toolResult?.isError === true;
  const status = !hasResult && role !== "toolResult" ? "⏳" : (isErr || success === false) ? "✗" : "✓";
  const statusClass = (isErr || success === false) ? "tool-badge-fail" : "";

  return html`
    <div class="tool-badge ${statusClass}" onClick=${() => setExpanded(!expanded)}>
      <span>🔧 ${name}${summary ? html` → <span class="tool-badge-summary">${summary}</span>` : ""} ${status}</span>
      ${expanded && html`
        <div class="tool-badge-detail-group">
          ${toolCall && html`<div class="tool-badge-section"><span class="tool-badge-label">args</span><pre class="tool-badge-detail">${typeof toolCall.arguments === "string" ? toolCall.arguments : JSON.stringify(toolCall.arguments, null, 2)}</pre></div>`}
          ${hasResult && html`<div class="tool-badge-section"><span class="tool-badge-label">${isErr ? "error" : "result"}</span><pre class="tool-badge-detail ${isErr ? "tool-badge-error" : ""}">${typeof toolResult.content === "string" ? toolResult.content : JSON.stringify(toolResult.content, null, 2)}</pre></div>`}
          ${!toolCall && html`<pre class="tool-badge-detail">${typeof content === "string" ? content : JSON.stringify(content, null, 2)}</pre>`}
        </div>
      `}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// SSE helper — reads a fetch Response body as Server-Sent Events
// ---------------------------------------------------------------------------
async function readSSE(response, handlers) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // Split on double newline (SSE record separator)
    const parts = buffer.split("\n\n");
    buffer = parts.pop(); // last chunk may be incomplete

    for (const part of parts) {
      let event = "message";
      let data = "";
      for (const line of part.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice(7);
        else if (line.startsWith("data: ")) data = line.slice(6);
      }
      if (data && handlers[event]) {
        try { handlers[event](JSON.parse(data)); } catch { /* ignore parse errors */ }
      }
    }
  }
}

function ChatPage() {
  // --- State ---
  // Discord sessions (read-only browsing)
  const [sessions, setSessions] = useState([]);
  const [showSubagents, setShowSubagents] = useState(false);

  // Currently viewed session: either a Discord session (read-only) or a chat session
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [selectedMode, setSelectedMode] = useState(null); // "discord" | "chat"

  // Chat session state
  const [chatSessionId, setChatSessionId] = useState(null);
  const [chatSessionIds] = useState(() => new Set()); // track WebUI-created sessions

  // Messages (from either source)
  const [messages, setMessages] = useState([]);

  // Input & streaming
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState(""); // accumulates text_delta during SSE

  // Scroll
  const [userScrolledUp, setUserScrolledUp] = useState(false);
  const messagesRef = useRef(null);
  const prevMsgCountRef = useRef(0);
  const lastSeenCountRef = useRef(0);

  // --- Load Discord session list (one-shot + manual refresh) ---
  const [sessRefreshKey, setSessRefreshKey] = useState(0);
  useEffect(() => {
    let mounted = true;
    getSessions()
      .then(data => mounted && setSessions(Array.isArray(data) ? data : []))
      .catch(() => {});
    return () => { mounted = false; };
  }, [sessRefreshKey]);
  const refreshSessions = useCallback(() => setSessRefreshKey(k => k + 1), []);

  // Auto-refresh session list every 10s
  useEffect(() => {
    const iv = setInterval(refreshSessions, 10000);
    return () => clearInterval(iv);
  }, [refreshSessions]);

  // Sort sessions: newest first by lastActivityAt
  const isSubagent = s => (s.agentId || "").includes("subagent") || (s.channelName || "").toLowerCase().includes("subagent");
  const sortedSessions = [...sessions].sort((a, b) => {
    const aSub = isSubagent(a), bSub = isSubagent(b);
    if (aSub !== bSub) return aSub ? 1 : -1;
    // Sort by lastActivityAt descending (ISO strings compare correctly)
    return (b.lastActivityAt || "").localeCompare(a.lastActivityAt || "");
  });
  const mainSessions = sortedSessions.filter(s => !isSubagent(s));
  const subagentSessions = sortedSessions.filter(s => isSubagent(s));

  // --- Select a session from the sidebar ---
  const selectSession = useCallback((id) => {
    setSelectedSessionId(id);
    if (chatSessionIds.has(id)) {
      setSelectedMode("chat");
      setChatSessionId(id);
    } else {
      setSelectedMode("discord");
      setChatSessionId(null);
    }
    setMessages([]);
    setStreamingText("");
  }, [chatSessionIds]);

  // --- Load messages when selecting a session ---
  // Chat sessions that are actively streaming: skip (SSE handlers manage messages)
  // Chat sessions reopened from sidebar: load once via chat API
  // Discord sessions: poll every 4s
  useEffect(() => {
    if (!selectedSessionId) return;
    // Don't fetch while SSE is actively streaming
    if (selectedMode === "chat" && sending) return;
    let mounted = true;
    const parseMessages = (data) => {
      const msgs = data?.messages ?? data ?? [];
      return Array.isArray(msgs) ? msgs
        .filter(m => m.role === "user" || m.role === "assistant" || m.role === "toolResult")
        .map(m => ({
          role: m.role,
          content: m.content ?? "",
          toolName: m.toolName,
          toolCallId: m.toolCallId,
          toolCalls: m.toolCalls,
          isError: m.isError,
          timestamp: m.timestamp,
        })) : [];
    };
    const fetchMessages = selectedMode === "chat" ? getChatMessages : getSessionMessages;
    const load = () =>
      fetchMessages(selectedSessionId)
        .then(data => mounted && setMessages(parseMessages(data)))
        .catch(() => {});
    load();
    // Discord sessions: poll every 4s (no SSE subscription available)
    // Chat sessions: load once (SSE handles real-time during active send)
    const iv = selectedMode !== "chat" ? setInterval(load, 4000) : null;
    return () => { mounted = false; if (iv) clearInterval(iv); };
  }, [selectedMode, selectedSessionId, sending]);

  // --- Start new interactive chat ---
  const startNewChat = useCallback(async () => {
    try {
      const { sessionId, agentId } = await createChatSession();
      chatSessionIds.add(sessionId);
      setChatSessionId(sessionId);
      setSelectedSessionId(sessionId);
      setSelectedMode("chat");
      setMessages([]);
      setStreamingText("");
    } catch (e) {
      setMessages([{ role: "assistant", content: `Failed to create chat session: ${e.message}` }]);
    }
  }, []);

  // --- Send message via SSE ---
  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || sending) return;

    // Ensure we have a chat session
    let sid = chatSessionId;
    if (!sid) {
      try {
        const { sessionId } = await createChatSession();
        sid = sessionId;
        chatSessionIds.add(sessionId);
        setChatSessionId(sessionId);
        setSelectedSessionId(sessionId);
        setSelectedMode("chat");
      } catch (e) {
        setMessages(prev => [...prev, { role: "assistant", content: `Failed to create session: ${e.message}` }]);
        return;
      }
    }

    setInput("");
    setMessages(prev => [...prev, { role: "user", content: text }]);
    setSending(true);
    setStreamingText("");

    try {
      const response = await sendChatMessageSSE(sid, text);

      let fullText = "";
      const toolEvents = []; // collect tool_call + tool_result pairs

      await readSSE(response, {
        text_delta: ({ text: delta }) => {
          fullText += delta;
          setStreamingText(fullText);
        },
        tool_call: ({ toolName, args }) => {
          toolEvents.push({ type: "call", toolName, args });
          // Add a pending tool badge immediately
          setMessages(prev => [...prev, {
            role: "assistant",
            _display: "tool-badge",
            _toolCall: { name: toolName, arguments: args },
            _toolResult: null,
          }]);
        },
        tool_result: ({ toolName, result, isError }) => {
          // Update the last matching tool badge with its result
          setMessages(prev => {
            const updated = [...prev];
            // Find the last tool badge for this tool that has no result
            for (let i = updated.length - 1; i >= 0; i--) {
              const m = updated[i];
              if (m._display === "tool-badge" && m._toolCall?.name === toolName && !m._toolResult) {
                updated[i] = { ...m, _toolResult: { content: result, isError } };
                break;
              }
            }
            return updated;
          });
        },
        error: ({ message }) => {
          setMessages(prev => [...prev, { role: "assistant", content: `Error: ${message}` }]);
        },
        agent_end: () => {
          // Finalize: add the accumulated text as a proper assistant message
          if (fullText.trim()) {
            setMessages(prev => [...prev, { role: "assistant", content: fullText }]);
          }
          setStreamingText("");
        },
      });
    } catch (e) {
      setMessages(prev => [...prev, { role: "assistant", content: `Error: ${e.message}` }]);
      setStreamingText("");
    } finally {
      setSending(false);
    }
  }, [input, sending, chatSessionId]);

  const onKeyDown = useCallback((e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  }, [send]);

  const handleAbort = useCallback(() => {
    if (chatSessionId) abortChat(chatSessionId).catch(() => {});
  }, [chatSessionId]);

  // --- Display message pipeline ---
  // Single pipeline for both Discord and Chat sessions.
  // JSONL (via mapMessage) is the source of truth.
  // During SSE streaming, items with _display already set pass through as-is.
  const displayMessages = (() => {
    // Build toolResult map for merging into tool badges
    const resultMap = new Map();
    for (const m of messages) {
      if (m.role === "toolResult" && m.toolCallId) {
        resultMap.set(m.toolCallId, m);
      }
    }

    const items = [];
    for (const m of messages) {
      // SSE real-time: already-processed items pass through
      if (m._display) { items.push(m); continue; }

      if (m.role === "user") {
        const text = typeof m.content === "string" ? m.content.trim() : "";
        if (!text) continue;
        items.push({ ...m, _display: "bubble" });
        continue;
      }

      if (m.role === "toolResult") continue; // merged into badges

      if (m.role === "assistant") {
        const hasText = typeof m.content === "string" && m.content.trim().length > 0;
        const hasToolCalls = Array.isArray(m.toolCalls) && m.toolCalls.length > 0;

        if (hasText) items.push({ ...m, _display: "bubble", toolCalls: undefined });
        if (hasToolCalls) {
          for (const tc of m.toolCalls) {
            const result = tc.id ? resultMap.get(tc.id) : undefined;
            items.push({ ...m, _display: "tool-badge", _toolCall: tc, _toolResult: result ?? null });
          }
        }
        // Skip empty assistant messages (no text, no tool calls) — no empty bubbles
        continue;
      }

      // Skip unknown roles (system, context, etc.)
    }
    return items;
  })();

  // Auto-scroll only on new messages
  useEffect(() => {
    const el = messagesRef.current;
    if (!el) return;
    const count = displayMessages.length + (streamingText ? 1 : 0);
    if (count > prevMsgCountRef.current && !userScrolledUp) {
      el.scrollTop = el.scrollHeight;
    }
    prevMsgCountRef.current = count;
  });

  const onScroll = useCallback((e) => {
    const el = e.target;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setUserScrolledUp(!atBottom);
    if (atBottom) lastSeenCountRef.current = displayMessages.length;
  }, [displayMessages.length]);

  const scrollToBottom = useCallback(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    setUserScrolledUp(false);
    lastSeenCountRef.current = displayMessages.length;
  }, [displayMessages.length]);

  const isInteractive = selectedMode === "chat" || !selectedSessionId;

  return html`
    <div class="tab-page chat-layout" style="display:flex;gap:0;height:100%">
      <!-- Session sidebar -->
      <div class="chat-session-sidebar">
        <div class="chat-session-header">
          <span style="font-weight:600;font-size:13px;color:var(--fg-muted, #aaa)">Sessions</span>
          <div style="display:flex;gap:4px">
            <button class="refresh-btn" onClick=${refreshSessions} title="Refresh sessions" style="padding:4px 6px">
              <i data-lucide="refresh-cw" style="width:12px;height:12px"></i>
            </button>
            <button class="chat-send-btn" style="padding:4px 10px;font-size:12px" onClick=${startNewChat}>+ New</button>
          </div>
        </div>
        <div style="flex:1;overflow-y:auto">
          ${sessions.length === 0 && html`
            <div style="padding:16px;color:var(--fg-muted, #888);font-size:12px;text-align:center">No sessions</div>
          `}
          ${mainSessions.map(s => {
            // Display: channelName as title, agentId as subtitle
            const title = s.channelName || s.guildName || s.id.slice(0, 8);
            const subtitle = s.agentId || "agent";
            return html`
            <div
              key=${s.id}
              class=${selectedSessionId === s.id ? "chat-session-item selected" : "chat-session-item"}
              onClick=${() => selectSession(s.id)}
            >
              <div style="font-size:13px;font-weight:500;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                ${title}
              </div>
              <div style="font-size:11px;color:var(--cyan, #0ff);margin-top:2px">
                ${subtitle}
              </div>
              <div style="font-size:10px;color:var(--fg-muted, #666);margin-top:2px">
                ${s.lastActivityAt ? formatRelativeTime(s.lastActivityAt) : "—"}
              </div>
            </div>
          `; })}
          ${subagentSessions.length > 0 && html`
            <div class="chat-session-toggle" onClick=${() => setShowSubagents(!showSubagents)}>
              ${showSubagents ? "▾" : "▸"} Subagents (${subagentSessions.length})
            </div>
            ${showSubagents && subagentSessions.map(s => html`
              <div
                key=${s.id}
                class=${selectedSessionId === s.id ? "chat-session-item selected subagent" : "chat-session-item subagent"}
                onClick=${() => selectSession(s.id)}
              >
                <div style="font-size:12px;font-weight:500;color:var(--fg-muted, #999);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                  ${s.agentId || "agent"} <span class="badge" style="font-size:9px;padding:1px 4px;opacity:0.6">sub</span>
                </div>
                <div style="font-size:10px;color:var(--fg-muted, #666);margin-top:2px">
                  ${s.lastActivityAt ? formatRelativeTime(s.lastActivityAt) : "—"}
                </div>
              </div>
            `)}
          `}
        </div>
      </div>

      <!-- Chat area -->
      <div style="flex:1;display:flex;flex-direction:column;min-width:0;position:relative">
        <h2 class="page-title" style="padding:12px 16px;margin:0;border-bottom:1px solid var(--border, #333)">
          Chat${selectedSessionId ? html` — <span style="font-size:14px;color:var(--cyan,#0ff)">${
            selectedMode === "discord"
              ? (() => { const s = sessions.find(s => s.id === selectedSessionId); return s ? `${s.channelName || s.id.slice(0,8)} (${s.agentId || "agent"})` : selectedSessionId.slice(0,12); })()
              : "Interactive"
          }</span>${selectedMode === "discord" ? html` <span class="badge" style="font-size:10px;opacity:0.6">read-only</span>` : ""}` : ""}
        </h2>
        <div class="chat-messages" style="flex:1;overflow-y:auto;padding:16px;position:relative;display:flex;flex-direction:column;gap:12px" ref=${el => { if (el) messagesRef.current = el; }} onScroll=${onScroll}>
          ${displayMessages.length === 0 && !streamingText && html`
            <div class="empty-state">
              <i data-lucide="message-square" style="width:40px;height:40px"></i>
              <div>${selectedSessionId ? "No messages in this session" : "Select a session or start a new chat"}</div>
            </div>
          `}
          ${displayMessages.map((m, i) =>
            m._display === "tool-badge"
              ? html`<${ToolBadge} key=${i} role=${m.role} content=${m.content} toolName=${m.toolName} toolCall=${m._toolCall} toolResult=${m._toolResult} />`
              : m.role === "assistant"
                ? html`<div key=${i} class="chat-bubble assistant markdown-body" dangerouslySetInnerHTML=${{ __html: window.__DOMPurify ? window.__DOMPurify.sanitize(window.__marked(m.content || "")) : "" }} />`
                : html`<div key=${i} class=${"chat-bubble " + m.role}>${m.role === "user" ? html`${extractSenderName(m.content) ? html`<div class="chat-sender">${extractSenderName(m.content)}</div>` : ""}${stripInboundMeta(m.content)}` : m.content}</div>`
          )}
          ${streamingText && html`
            <div class="chat-bubble assistant markdown-body streaming" dangerouslySetInnerHTML=${{ __html: window.__DOMPurify ? window.__DOMPurify.sanitize(window.__marked(streamingText)) : "" }} />
          `}
        </div>
        ${userScrolledUp && html`
          <button class="scroll-to-bottom-btn" onClick=${scrollToBottom}>↓ ${displayMessages.length > lastSeenCountRef.current ? "New messages" : "Scroll to bottom"}</button>
        `}
        <div class="chat-input-row">
          <input
            class="chat-input"
            placeholder=${selectedMode === "discord" ? "Read-only session — start a new chat to send messages" : "Type a message…"}
            value=${input}
            onInput=${e => setInput(e.target.value)}
            onKeyDown=${onKeyDown}
            disabled=${sending || selectedMode === "discord"}
          />
          ${sending
            ? html`<button class="chat-send-btn chat-abort-btn" onClick=${handleAbort}>Stop</button>`
            : html`<button class="chat-send-btn" onClick=${send} disabled=${selectedMode === "discord"}>Send</button>`
          }
        </div>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Config Page
// ---------------------------------------------------------------------------
function ConfigPage() {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getConfig()
      .then(c => setConfig(c))
      .catch(e => setError(e.message));
  }, []);

  return html`
    <div class="tab-page">
      <h2 class="page-title">Configuration</h2>
      ${error && html`<div class="badge red">${error}</div>`}
      <pre class="config-viewer">${config ? JSON.stringify(config, null, 2) : "Loading…"}</pre>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Logs Page
// ---------------------------------------------------------------------------
function LogsPage() {
  const [logs, setLogs] = useState("");
  const [error, setError] = useState(null);
  const [userScrolledUp, setUserScrolledUp] = useState(false);
  const [live, setLive] = useState(true);
  const logsRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    const refresh = () =>
      getLogs(300)
        .then(data => {
          if (!mounted) return;
          if (Array.isArray(data?.lines)) setLogs(data.lines.join("\n"));
          else if (typeof data?.content === "string") setLogs(data.content);
          else if (typeof data === "string") setLogs(data);
          else setLogs(JSON.stringify(data, null, 2));
          setError(null);
        })
        .catch(e => mounted && setError(e.message));
    refresh();
    if (!live) return () => { mounted = false; };
    const iv = setInterval(refresh, 5000);
    return () => { mounted = false; clearInterval(iv); };
  }, [live]);

  useEffect(() => {
    const el = logsRef.current;
    if (el && !userScrolledUp) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs, userScrolledUp]);

  const onScroll = useCallback((e) => {
    const el = e.target;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setUserScrolledUp(!atBottom);
  }, []);

  return html`
    <div class="tab-page">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:20px">
        <h2 class="page-title" style="margin:0">Logs</h2>
        <button class="refresh-btn ${live ? "active" : ""}" onClick=${() => setLive(!live)} title=${live ? "Pause live" : "Resume live"}>
          <i data-lucide=${live ? "pause" : "play"} style="width:14px;height:14px"></i>
          ${live ? "Live" : "Paused"}
        </button>
      </div>
      ${error && html`<div class="badge red" style="margin-bottom:8px">${error}</div>`}
      <div class="log-viewer" ref=${el => { if (el) logsRef.current = el; }} onScroll=${onScroll}>${logs || "No logs available."}</div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Cron Page
// ---------------------------------------------------------------------------
function CronPage() {
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let mounted = true;
    getCronJobs()
      .then(data => {
        if (!mounted) return;
        setJobs(Array.isArray(data) ? data : data?.jobs ?? []);
        setError(null);
      })
      .catch(e => mounted && setError(e.message));
    return () => { mounted = false; };
  }, [refreshKey]);

  return html`
    <div class="tab-page">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:20px">
        <h2 class="page-title" style="margin:0">Cron Jobs</h2>
        <button class="refresh-btn" onClick=${() => setRefreshKey(k => k + 1)} title="Refresh">
          <i data-lucide="refresh-cw" style="width:14px;height:14px"></i>
        </button>
      </div>
      ${error && html`<div class="badge red" style="margin-bottom:8px">${error}</div>`}
      ${jobs.length === 0 ? html`
        <div class="empty-state">
          <i data-lucide="clock" style="width:40px;height:40px"></i>
          <div>No cron jobs configured</div>
        </div>
      ` : html`
        <table class="data-table">
          <thead>
            <tr>
              <th>Agent</th>
              <th>Schedule</th>
              <th>Next Run</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${jobs.map((j, i) => html`
              <tr key=${i}>
                <td style="color:var(--cyan)">${j.agentId ?? j.id ?? "—"}</td>
                <td style="font-family:var(--font-mono)">${j.schedule ?? j.cron ?? "—"}</td>
                <td>${j.nextRun ? formatRelativeTime(j.nextRun) : "—"}</td>
                <td><span class=${"badge " + (j.enabled !== false ? "green" : "red")}>${j.enabled !== false ? "active" : "disabled"}</span></td>
              </tr>
            `)}
          </tbody>
        </table>
      `}
    </div>
  `;
}

// ---------------------------------------------------------------------------
// App Root — one-shot data loading with manual refresh
// ---------------------------------------------------------------------------

function useOneShotData() {
  const [status, setStatus] = useState(null);
  const [usage, setUsage] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let mounted = true;
    getStatus().then(s => mounted && setStatus(s)).catch(() => {});
    getUsage().then(u => mounted && setUsage(u)).catch(() => {});
    return () => { mounted = false; };
  }, [refreshKey]);

  const refresh = useCallback(() => setRefreshKey(k => k + 1), []);
  return { status, usage, refresh };
}

function App() {
  const [tab, setTab] = useState("dashboard");
  const { status, usage, refresh: refreshGlobal } = useOneShotData();

  // Re-initialize Lucide icons only when tab changes
  useEffect(() => {
    if (window.lucide) {
      setTimeout(() => lucide.createIcons(), 50);
    }
  }, [tab]);

  const pages = {
    dashboard: html`<${Dashboard} status=${status} usage=${usage} onRefresh=${refreshGlobal} />`,
    chat:      html`<${ChatPage} />`,
    config:    html`<${ConfigPage} />`,
    logs:      html`<${LogsPage} />`,
    cron:      html`<${CronPage} />`,
  };

  return html`
    <${Sidebar} activeTab=${tab} onTabChange=${setTab} />
    <div class="layout">
      <${Header} status=${status} />
      <div class="main-content">
        ${pages[tab] ?? pages.dashboard}
      </div>
      <${Footer} status=${status} usage=${usage} />
    </div>
  `;
}

export function mount(root) {
  render(html`<${App} />`, root);
  // Init Lucide icons once
  if (window.lucide) {
    setTimeout(() => lucide.createIcons(), 100);
  }
}
