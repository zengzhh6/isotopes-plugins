// plugins/webui/static/components/footer.js — Bottom bar with version, uptime, token stats
const { h, html, useState, useEffect } = window.__preact;
import { getStatus, getUsage } from "../api.js";
import { formatUptime, formatNumber } from "../utils/format.js";

export function Footer() {
  const [status, setStatus] = useState(null);
  const [usage, setUsage] = useState(null);

  useEffect(() => {
    let mounted = true;
    const refresh = () => {
      getStatus().then(s => mounted && setStatus(s)).catch(() => {});
      getUsage().then(u => mounted && setUsage(u)).catch(() => {});
    };
    refresh();
    const iv = setInterval(refresh, 5000);
    return () => { mounted = false; clearInterval(iv); };
  }, []);

  return html`
    <footer class="footer">
      <span class="footer-item">
        <span class="label">VER</span>
        <span class="value">${status?.version ?? "—"}</span>
      </span>
      <span class="footer-item">
        <span class="label">UP</span>
        <span class="value">${status ? formatUptime(status.uptime) : "—"}</span>
      </span>
      <div class="footer-spacer" />
      <span class="footer-item">
        <span class="label">IN</span>
        <span class="value">${usage?.totalInputTokens != null ? formatNumber(usage.totalInputTokens) : "—"}</span>
      </span>
      <span class="footer-item">
        <span class="label">OUT</span>
        <span class="value">${usage?.totalOutputTokens != null ? formatNumber(usage.totalOutputTokens) : "—"}</span>
      </span>
    </footer>
  `;
}
