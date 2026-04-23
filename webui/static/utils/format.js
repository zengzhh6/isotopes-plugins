// plugins/webui/static/utils/format.js — Formatting utilities

/**
 * Format seconds into human-readable uptime string.
 * e.g. 90061 -> "1d 1h 1m 1s"
 */
export function formatUptime(seconds) {
  if (seconds == null || isNaN(seconds)) return "—";
  const s = Math.floor(seconds);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${sec}s`);
  return parts.join(" ");
}

/**
 * Format a number with locale-aware separators.
 */
export function formatNumber(n) {
  if (n == null || isNaN(n)) return "—";
  return Number(n).toLocaleString();
}

/**
 * Format an ISO timestamp to relative time.
 * e.g. "2 min ago", "3h ago"
 */
export function formatRelativeTime(iso) {
  if (!iso) return "—";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

/**
 * Format an ISO timestamp to local time string.
 */
export function formatTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString();
}

/**
 * Format an ISO timestamp to local date+time.
 */
export function formatDateTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

/**
 * Truncate a string to maxLen characters.
 */
export function truncate(str, maxLen = 40) {
  if (!str) return "";
  return str.length > maxLen ? str.slice(0, maxLen) + "…" : str;
}
