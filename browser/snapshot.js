// plugins/browser/snapshot.js — ARIA snapshot post-processor
// Parses Playwright's ariaSnapshot() YAML-like output, assigns refs (e1, e2, ...)
// to interactive elements, and returns annotated text + ref map.

const INTERACTIVE_ROLES = new Set([
  "button", "link", "textbox", "checkbox", "radio", "combobox",
  "switch", "slider", "spinbutton", "searchbox", "menuitem",
  "menuitemcheckbox", "menuitemradio", "option", "tab",
]);

const CONTENT_ROLES = new Set([
  "heading", "img", "cell", "columnheader", "rowheader",
]);

// Parse a single ARIA snapshot line:
//   "  - button "Submit" [disabled]"
// into { indent, role, name, attrs }
const LINE_RE = /^(\s*-\s*)(\w+)(?:\s+"([^"]*)")?(.*)$/;

/**
 * Process a raw ARIA snapshot string into a ref-annotated tree.
 * @param {string} raw - Raw ariaSnapshot() output
 * @returns {{ text: string, refs: Record<string, { role: string, name?: string, nth?: number }> }}
 */
export function processSnapshot(raw) {
  if (!raw || !raw.trim()) {
    return { text: "(empty page)", refs: {} };
  }

  const lines = raw.split("\n");
  const refs = {};
  let refCounter = 0;

  // Track role+name occurrences for nth disambiguation
  const occurrences = new Map(); // "role:name" -> count seen so far

  const output = lines.map((line) => {
    const match = line.match(LINE_RE);
    if (!match) return line;

    const [, indent, role, name, rest] = match;
    const shouldRef = INTERACTIVE_ROLES.has(role) || (CONTENT_ROLES.has(role) && name);

    if (!shouldRef) return line;

    // Track duplicates
    const key = `${role}:${name ?? ""}`;
    const count = occurrences.get(key) ?? 0;
    occurrences.set(key, count + 1);

    refCounter++;
    const ref = `e${refCounter}`;
    refs[ref] = { role, ...(name && { name }), ...(count > 0 && { nth: count }) };

    // Inject ref annotation before any trailing attributes
    const trimmedRest = rest.trim();
    const annotation = `[ref=${ref}]`;
    if (trimmedRest) {
      return `${indent}${role}${name ? ` "${name}"` : ""} ${annotation} ${trimmedRest}`;
    }
    return `${indent}${role}${name ? ` "${name}"` : ""} ${annotation}`;
  });

  return { text: output.join("\n"), refs };
}

/**
 * Resolve a ref string to { role, name, nth } for use with getByRole.
 * @param {Record<string, { role: string, name?: string, nth?: number }>} refs
 * @param {string} ref - e.g. "e3"
 */
export function resolveRef(refs, ref) {
  const normalized = ref.startsWith("e") ? ref : ref.replace(/^(ref=|@)/, "");
  const entry = refs[normalized];
  if (!entry) {
    throw new Error(`Unknown ref "${ref}". Run a new snapshot to get current refs.`);
  }
  return entry;
}
