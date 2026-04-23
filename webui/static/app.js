// plugins/webui/static/app.js — Preact SPA with tab routing
const { h, render, useState, useEffect, useCallback, useRef, html } = window.__preact;

import { Sidebar } from "./components/sidebar.js";
import { Header } from "./components/header.js";
import { Footer } from "./components/footer.js";
import { Dashboard } from "./components/dashboard.js";
import { getConfig, getLogs, getCronJobs, sendChatMessage, getChatHistory, getSessions, getSessionMessages } from "./api.js";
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

// Collapsed tool badge component
// toolName: explicit tool name (overrides parseToolInfo)
// toolCall: a toolCall object { name, arguments, ... } (overrides parseToolInfo)
function ToolBadge({ role, content, toolName, toolCall }) {
  const [expanded, setExpanded] = useState(false);
  // Determine name and summary from explicit fields first, fall back to parseToolInfo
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
    }
  } else if (toolName) {
    name = toolName;
    summary = "";
  } else {
    ({ name, summary } = parseToolInfo(content));
  }
  const success = role === "toolResult" ? isToolSuccess(content) : null;
  const status = success === null ? "…" : success ? "✓" : "✗";
  const statusClass = success === false ? "tool-badge-fail" : "";

  return html`
    <div class="tool-badge ${statusClass}" onClick=${() => setExpanded(!expanded)}>
      <span>🔧 ${name}${summary ? html` → <span class="tool-badge-summary">${summary}</span>` : ""} ${status}</span>
      ${expanded && html`<pre class="tool-badge-detail">${typeof content === "string" ? content : JSON.stringify(content, null, 2)}</pre>`}
    </div>
  `;
}

function ChatPage() {
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [agentId] = useState("default");
  const [showSubagents, setShowSubagents] = useState(false);
  const [userScrolledUp, setUserScrolledUp] = useState(false);
  const messagesRef = useRef(null);
  const prevMsgCountRef = useRef(0);

  // Load session list
  useEffect(() => {
    let mounted = true;
    const refresh = () =>
      getSessions()
        .then(data => mounted && setSessions(Array.isArray(data) ? data : []))
        .catch(() => {});
    refresh();
    const iv = setInterval(refresh, 10000);
    return () => { mounted = false; clearInterval(iv); };
  }, []);

  // Sort sessions: newest first, subagents at bottom
  const isSubagent = s => (s.channelName || "").toLowerCase().includes("subagent");
  const sortedSessions = [...sessions].sort((a, b) => {
    const aSub = isSubagent(a), bSub = isSubagent(b);
    if (aSub !== bSub) return aSub ? 1 : -1;
    return (b.lastActivityAt || 0) - (a.lastActivityAt || 0);
  });
  const mainSessions = sortedSessions.filter(s => !isSubagent(s));
  const subagentSessions = sortedSessions.filter(s => isSubagent(s));

  // Load messages when a session is selected
  useEffect(() => {
    if (!selectedSessionId) return;
    let mounted = true;
    getSessionMessages(selectedSessionId)
      .then(data => {
        if (!mounted) return;
        const msgs = data?.messages ?? data ?? [];
        setMessages(Array.isArray(msgs) ? msgs.map(m => ({
          role: m.role,
          content: m.content ?? "",
          type: m.type,
          toolName: m.toolName,
          toolCallId: m.toolCallId,
          toolCalls: m.toolCalls,
        })) : []);
      })
      .catch(() => mounted && setMessages([]));
    return () => { mounted = false; };
  }, [selectedSessionId]);

  // Filter messages for display
  // Assistant messages can have both text content AND toolCalls — show both.
  const displayMessages = messages.flatMap(m => {
    if (m.role === "toolResult" || m.type === "toolResult") {
      return [{ ...m, _display: "tool-badge" }];
    }
    if (m.role === "assistant") {
      const hasText = typeof m.content === "string" && m.content.trim().length > 0;
      const hasToolCalls = Array.isArray(m.toolCalls) && m.toolCalls.length > 0;
      const isToolCallType = m.type === "toolCall";

      if (hasText && (hasToolCalls || isToolCallType)) {
        // Both text and tool calls — show bubble then badges
        const items = [{ ...m, _display: "bubble", toolCalls: undefined }];
        if (hasToolCalls) {
          for (const tc of m.toolCalls) {
            items.push({ ...m, _display: "tool-badge", _toolCall: tc, content: m.content });
          }
        }
        return items;
      }
      if (!hasText && (hasToolCalls || isToolCallType)) {
        // Only tool calls, no text
        if (hasToolCalls) {
          return m.toolCalls.map(tc => ({ ...m, _display: "tool-badge", _toolCall: tc }));
        }
        return [{ ...m, _display: "tool-badge" }];
      }
      return [{ ...m, _display: "bubble" }];
    }
    if (m.role === "user") return [{ ...m, _display: "bubble" }];
    return [{ ...m, _display: "tool-badge" }];
  });

  // Auto-scroll only on new messages
  useEffect(() => {
    const el = messagesRef.current;
    if (!el) return;
    if (displayMessages.length > prevMsgCountRef.current && !userScrolledUp) {
      el.scrollTop = el.scrollHeight;
    }
    prevMsgCountRef.current = displayMessages.length;
  });

  const onScroll = useCallback((e) => {
    const el = e.target;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setUserScrolledUp(!atBottom);
  }, []);

  const scrollToBottom = useCallback(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    setUserScrolledUp(false);
  }, []);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || sending) return;
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: text }]);
    setSending(true);
    try {
      const res = await sendChatMessage(agentId, text);
      setMessages(prev => [...prev, { role: "assistant", content: res.reply ?? res.content ?? "…" }]);
    } catch (e) {
      setMessages(prev => [...prev, { role: "assistant", content: `Error: ${e.message}` }]);
    } finally {
      setSending(false);
    }
  }, [input, sending, agentId]);

  const onKeyDown = useCallback((e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  }, [send]);

  const startNewChat = useCallback(() => {
    setSelectedSessionId(null);
    setMessages([]);
  }, []);

  return html`
    <div class="tab-page chat-layout" style="display:flex;gap:0;height:100%">
      <!-- Session sidebar -->
      <div class="chat-session-sidebar">
        <div class="chat-session-header">
          <span style="font-weight:600;font-size:13px;color:var(--fg-muted, #aaa)">Sessions</span>
          <button class="chat-send-btn" style="padding:4px 10px;font-size:12px" onClick=${startNewChat}>+ New</button>
        </div>
        <div style="flex:1;overflow-y:auto">
          ${sessions.length === 0 && html`
            <div style="padding:16px;color:var(--fg-muted, #888);font-size:12px;text-align:center">No sessions</div>
          `}
          ${mainSessions.map(s => html`
            <div
              key=${s.id}
              class=${selectedSessionId === s.id ? "chat-session-item selected" : "chat-session-item"}
              onClick=${() => setSelectedSessionId(s.id)}
            >
              <div style="font-size:13px;font-weight:500;color:var(--cyan, #0ff);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                ${s.agentId || "agent"}
              </div>
              <div style="font-size:11px;color:var(--fg-muted, #888);margin-top:2px">
                ${s.channelName || s.key || s.id.slice(0, 12)}
              </div>
              <div style="font-size:10px;color:var(--fg-muted, #666);margin-top:2px">
                ${s.lastActivityAt ? formatRelativeTime(s.lastActivityAt) : "—"}
              </div>
            </div>
          `)}
          ${subagentSessions.length > 0 && html`
            <div class="chat-session-toggle" onClick=${() => setShowSubagents(!showSubagents)}>
              ${showSubagents ? "▾" : "▸"} Subagents (${subagentSessions.length})
            </div>
            ${showSubagents && subagentSessions.map(s => html`
              <div
                key=${s.id}
                class=${selectedSessionId === s.id ? "chat-session-item selected subagent" : "chat-session-item subagent"}
                onClick=${() => setSelectedSessionId(s.id)}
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
          Chat${selectedSessionId ? html` — <span style="font-size:14px;color:var(--cyan,#0ff)">${sessions.find(s => s.id === selectedSessionId)?.agentId ?? selectedSessionId.slice(0, 12)}</span>` : ""}
        </h2>
        <div class="chat-messages" style="flex:1;overflow-y:auto;padding:16px;position:relative" ref=${el => { if (el) messagesRef.current = el; }} onScroll=${onScroll}>
          ${displayMessages.length === 0 && html`
            <div class="empty-state">
              <i data-lucide="message-square" style="width:40px;height:40px"></i>
              <div>${selectedSessionId ? "No messages in this session" : "Select a session or send a message to start chatting"}</div>
            </div>
          `}
          ${displayMessages.map((m, i) =>
            m._display === "tool-badge"
              ? html`<${ToolBadge} key=${i} role=${m.role} content=${m.content} toolName=${m.toolName} toolCall=${m._toolCall} />`
              : m.role === "assistant"
                ? html`<div key=${i} class="chat-bubble assistant markdown-body" dangerouslySetInnerHTML=${{ __html: window.__DOMPurify ? window.__DOMPurify.sanitize(window.__marked(m.content || "")) : window.__marked(m.content || "") }} />`
                : html`<div key=${i} class=${"chat-bubble " + m.role}>${m.role === "user" ? stripInboundMeta(m.content) : m.content}</div>`
          )}
        </div>
        ${userScrolledUp && html`
          <button class="scroll-to-bottom-btn" onClick=${scrollToBottom}>↓ New messages</button>
        `}
        <div class="chat-input-row">
          <input
            class="chat-input"
            placeholder="Type a message…"
            value=${input}
            onInput=${e => setInput(e.target.value)}
            onKeyDown=${onKeyDown}
            disabled=${sending}
          />
          <button class="chat-send-btn" onClick=${send} disabled=${sending}>
            ${sending ? "…" : "Send"}
          </button>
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

  useEffect(() => {
    let mounted = true;
    const refresh = () =>
      getLogs(300)
        .then(data => {
          if (!mounted) return;
          // API may return { lines: [...] } or { content: "..." }
          if (Array.isArray(data?.lines)) setLogs(data.lines.join("\n"));
          else if (typeof data?.content === "string") setLogs(data.content);
          else if (typeof data === "string") setLogs(data);
          else setLogs(JSON.stringify(data, null, 2));
          setError(null);
        })
        .catch(e => mounted && setError(e.message));
    refresh();
    const iv = setInterval(refresh, 2000);
    return () => { mounted = false; clearInterval(iv); };
  }, []);

  return html`
    <div class="tab-page">
      <h2 class="page-title">Logs</h2>
      ${error && html`<div class="badge red" style="margin-bottom:8px">${error}</div>`}
      <div class="log-viewer" ref=${el => el && (el.scrollTop = el.scrollHeight)}>${logs || "No logs available."}</div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Cron Page
// ---------------------------------------------------------------------------
function CronPage() {
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;
    const refresh = () =>
      getCronJobs()
        .then(data => {
          if (!mounted) return;
          setJobs(Array.isArray(data) ? data : data?.jobs ?? []);
          setError(null);
        })
        .catch(e => mounted && setError(e.message));
    refresh();
    const iv = setInterval(refresh, 10000);
    return () => { mounted = false; clearInterval(iv); };
  }, []);

  return html`
    <div class="tab-page">
      <h2 class="page-title">Cron Jobs</h2>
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
// App Root
// ---------------------------------------------------------------------------
function App() {
  const [tab, setTab] = useState("dashboard");

  // Re-initialize Lucide icons after render
  useEffect(() => {
    if (window.lucide) {
      setTimeout(() => lucide.createIcons(), 50);
    }
  });

  const pages = {
    dashboard: html`<${Dashboard} />`,
    chat:      html`<${ChatPage} />`,
    config:    html`<${ConfigPage} />`,
    logs:      html`<${LogsPage} />`,
    cron:      html`<${CronPage} />`,
  };

  return html`
    <${Sidebar} activeTab=${tab} onTabChange=${setTab} />
    <div class="layout">
      <${Header} />
      <div class="main-content">
        ${pages[tab] ?? pages.dashboard}
      </div>
      <${Footer} />
    </div>
  `;
}

export function mount(root) {
  render(html`<${App} />`, root);
  // Init Lucide icons
  if (window.lucide) {
    setTimeout(() => lucide.createIcons(), 100);
  }
}
