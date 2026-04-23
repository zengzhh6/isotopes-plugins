// plugins/webui/static/components/dashboard.js — 4 cards: Status, Usage, Sessions, Agents
const { h, html, useState, useEffect, useCallback } = window.__preact;
import { getSessions } from "../api.js";
import { formatUptime, formatNumber } from "../utils/format.js";

export function Dashboard({ status, usage, onRefresh }) {
  const [sessions, setSessions] = useState([]);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let mounted = true;
    getSessions()
      .then(sess => {
        if (!mounted) return;
        setSessions(Array.isArray(sess) ? sess : []);
        setError(null);
      })
      .catch(e => mounted && setError(e.message));
    return () => { mounted = false; };
  }, [refreshKey]);

  const refresh = useCallback(() => {
    setRefreshKey(k => k + 1);
    if (onRefresh) onRefresh();
  }, [onRefresh]);

  const activeSessions = sessions.filter(s => s.status === "active").length;
  const uniqueAgents = [...new Set(sessions.map(s => s.agentId))];

  return html`
    <div class="tab-page">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:20px">
        <h2 class="page-title" style="margin:0">Dashboard</h2>
        <button class="refresh-btn" onClick=${refresh} title="Refresh">
          <i data-lucide="refresh-cw" style="width:14px;height:14px"></i>
        </button>
      </div>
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
