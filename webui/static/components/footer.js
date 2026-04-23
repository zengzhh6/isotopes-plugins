// plugins/webui/static/components/footer.js — Bottom bar with version, uptime, token stats
const { h, html } = window.__preact;
import { formatUptime, formatNumber } from "../utils/format.js";

export function Footer({ status, usage }) {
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
