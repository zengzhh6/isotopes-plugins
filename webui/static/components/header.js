// plugins/webui/static/components/header.js — Top bar with branding + status pill
const { h, html, useState, useEffect } = window.__preact;
import { getStatus } from "../api.js";

export function Header() {
  const [online, setOnline] = useState(false);

  useEffect(() => {
    let mounted = true;
    const check = () =>
      getStatus()
        .then(() => mounted && setOnline(true))
        .catch(() => mounted && setOnline(false));
    check();
    const iv = setInterval(check, 5000);
    return () => { mounted = false; clearInterval(iv); };
  }, []);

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
