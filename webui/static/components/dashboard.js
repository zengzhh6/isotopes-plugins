// plugins/webui/static/components/dashboard.js — 4 cards: Status, Usage, Sessions, Agents
const { h, html, useState, useEffect } = window.__preact;
import { getStatus, getSessions, getUsage } from "../api.js";
import { formatUptime, formatNumber } from "../utils/format.js";

export function Dashboard() {
  const [status, setStatus] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;
    const refresh = () => {
      Promise.all([
        getStatus().catch(() => null),
        getSessions().catch(() => []),
        getUsage().catch(() => null),
      ]).then(([s, sess, u]) => {
        if (!mounted) return;
        if (s) setStatus(s);
        setSessions(Array.isArray(sess) ? sess : []);
        if (u) setUsage(u);
        setError(null);
      }).catch(e => mounted && setError(e.message));
    };
    refresh();
    const iv = setInterval(refresh, 5000);
    return () => { mounted = false; clearInterval(iv); };
  }, []);

  const activeSessions = sessions.filter(s => s.status === "active").length;
  const uniqueAgents = [...new Set(sessions.map(s => s.agentId))];

  return html`
    <div class="tab-page">
      <h2 class="page-title">Dashboard</h2>
      ${error && html`<div class="badge red" style="margin-bottom:12px">${error}</div>`}
      <div class="card-grid">
        <!-- Status Card -->
        <div class="card">
          <div class="card-header">
            <div class="card-icon cyan">
              <i data-lucide="activity" style="width:20px;height:20px"></i>
            </div>
            <div class="card-title">Status</div>
          </div>
          <div class="card-value glow-cyan">${status ? "ONLINE" : "—"}</div>
          <div class="card-sub">Uptime: ${status ? formatUptime(status.uptime) : "—"}</div>
        </div>

        <!-- Usage Card -->
        <div class="card">
          <div class="card-header">
            <div class="card-icon magenta">
              <i data-lucide="zap" style="width:20px;height:20px"></i>
            </div>
            <div class="card-title">Usage</div>
          </div>
          <div class="card-value glow-magenta">${usage?.totalTokens != null ? formatNumber(usage.totalTokens) : (usage?.input != null ? formatNumber(usage.input + (usage.output ?? 0)) : "—")}</div>
          <div class="card-sub">Total tokens (in + out)${usage?.cost ? ` · $${usage.cost.toFixed(4)}` : ""}</div>
        </div>

        <!-- Sessions Card -->
        <div class="card">
          <div class="card-header">
            <div class="card-icon green">
              <i data-lucide="messages-square" style="width:20px;height:20px"></i>
            </div>
            <div class="card-title">Sessions</div>
          </div>
          <div class="card-value glow-green">${formatNumber(sessions.length)}</div>
          <div class="card-sub">${activeSessions} active</div>
        </div>

        <!-- Agents Card -->
        <div class="card">
          <div class="card-header">
            <div class="card-icon yellow">
              <i data-lucide="bot" style="width:20px;height:20px"></i>
            </div>
            <div class="card-title">Agents</div>
          </div>
          <div class="card-value" style="color:var(--yellow);text-shadow:0 0 8px rgba(255,204,0,0.4)">${uniqueAgents.length}</div>
          <div class="card-sub">${uniqueAgents.join(", ") || "—"}</div>
        </div>
      </div>
    </div>
  `;
}
