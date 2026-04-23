// plugins/webui/static/components/header.js — Top bar with branding + status pill
const { h, html } = window.__preact;

export function Header({ status }) {
  const online = !!status;

  return html`
    <header class="header">
      <div class="header-brand">
        ISOTOPES <span>// WebUI</span>
      </div>
      <div class="header-spacer" />
      <div class=${"status-pill " + (online ? "online" : "offline")}>
        <span class="status-dot" />
        ${online ? "ONLINE" : "OFFLINE"}
      </div>
    </header>
  `;
}
