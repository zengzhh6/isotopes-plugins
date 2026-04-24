// plugins/browser/browser.js — Playwright browser wrapper
// Manages a single browser instance with lazy launch, provides actions.

import { processSnapshot, resolveRef } from "./snapshot.js";

let _browser = null;
let _page = null;
let _refs = {}; // Current snapshot refs

async function getPlaywright() {
  try {
    return await import("playwright-core");
  } catch {
    throw new Error(
      "playwright-core is not installed. Run: npm install -g playwright-core && npx playwright install chromium",
    );
  }
}

async function ensurePage() {
  if (_page && !_page.isClosed()) return _page;

  const pw = await getPlaywright();
  if (!_browser || !_browser.isConnected()) {
    _browser = await pw.chromium.launch({ headless: false });
  }
  _page = await _browser.newPage();
  return _page;
}

function resolveLocator(page, { ref, selector }) {
  if (ref) {
    const info = resolveRef(_refs, ref);
    const locator = info.name
      ? page.getByRole(info.role, { name: info.name, exact: true })
      : page.getByRole(info.role);
    return info.nth !== undefined ? locator.nth(info.nth) : locator;
  }
  if (selector) {
    return page.locator(selector);
  }
  throw new Error('Either "ref" (from snapshot) or "selector" (CSS) is required.');
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function navigate(args) {
  const { url } = args;
  if (!url) throw new Error('"url" is required for navigate action.');
  const page = await ensurePage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  return JSON.stringify({ title: await page.title(), url: page.url() });
}

async function screenshot(args) {
  const page = await ensurePage();
  const buffer = await page.screenshot({
    fullPage: args.fullPage !== false,
    type: "png",
  });
  return JSON.stringify({
    type: "image",
    format: "png",
    data: buffer.toString("base64"),
  });
}

async function snapshot() {
  const page = await ensurePage();
  const raw = await page.locator(":root").ariaSnapshot();
  const result = processSnapshot(raw);
  _refs = result.refs;
  return JSON.stringify({
    snapshot: result.text,
    refCount: Object.keys(result.refs).length,
    url: page.url(),
    title: await page.title(),
  });
}

async function click(args) {
  const page = await ensurePage();
  const locator = resolveLocator(page, args);
  await locator.click({ timeout: 5000 });
  // Return updated page info after click
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  return JSON.stringify({ ok: true, url: page.url(), title: await page.title() });
}

async function fill(args) {
  const { value } = args;
  if (value === undefined) throw new Error('"value" is required for fill action.');
  const page = await ensurePage();
  const locator = resolveLocator(page, args);
  await locator.fill(value, { timeout: 5000 });
  return JSON.stringify({ ok: true });
}

async function evaluate(args) {
  const { expression } = args;
  if (!expression) throw new Error('"expression" is required for evaluate action.');
  const page = await ensurePage();
  const result = await page.evaluate(expression);
  return JSON.stringify({ result });
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

const ACTIONS = { navigate, screenshot, snapshot, click, fill, evaluate };

export async function handleBrowserAction(args) {
  const { action } = args;
  if (!action) throw new Error('"action" is required.');
  const handler = ACTIONS[action];
  if (!handler) throw new Error(`Unknown action "${action}". Valid: ${Object.keys(ACTIONS).join(", ")}`);
  return handler(args);
}

export async function closeBrowser() {
  if (_browser) {
    await _browser.close().catch(() => {});
    _browser = null;
    _page = null;
    _refs = {};
  }
}
