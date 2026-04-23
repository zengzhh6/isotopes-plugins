// plugins/webui/static/components/sidebar.js — Icon sidebar with tab switching
const { h, html } = window.__preact;

const TABS = [
  { id: "dashboard", icon: "layout-dashboard", label: "Dashboard" },
  { id: "chat",      icon: "message-square",   label: "Chat" },
  { id: "config",    icon: "settings",          label: "Config" },
  { id: "logs",      icon: "terminal",          label: "Logs" },
  { id: "cron",      icon: "clock",             label: "Cron" },
];

export function Sidebar({ activeTab, onTabChange }) {
  return html`
    <nav class="sidebar">
      <div class="sidebar-logo">
        <i data-lucide="atom" style="width:24px;height:24px"></i>
      </div>
      ${TABS.map(tab => html`
        <button
          key=${tab.id}
          class=${"sidebar-btn" + (activeTab === tab.id ? " active" : "")}
          title=${tab.label}
          onClick=${() => onTabChange(tab.id)}
        >
          <i data-lucide=${tab.icon} style="width:20px;height:20px"></i>
        </button>
      `)}
    </nav>
  `;
}

export { TABS };
