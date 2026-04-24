// plugins/browser/browser.test.js — Tests for browser plugin

import { describe, it, expect, vi, beforeEach } from "vitest";
import { processSnapshot, resolveRef } from "./snapshot.js";

// ---------------------------------------------------------------------------
// snapshot.js — processSnapshot
// ---------------------------------------------------------------------------
describe("processSnapshot", () => {
  it("assigns refs to interactive elements", () => {
    const raw = [
      '- navigation "Main":',
      '  - link "Home"',
      '  - link "About"',
      '- main:',
      '  - heading "Welcome"',
      '  - textbox "Search"',
      '  - button "Go"',
    ].join("\n");

    const { text, refs } = processSnapshot(raw);

    // Should have 5 refs: 2 links + 1 heading + 1 textbox + 1 button
    expect(Object.keys(refs)).toHaveLength(5);
    expect(refs.e1).toEqual({ role: "link", name: "Home" });
    expect(refs.e2).toEqual({ role: "link", name: "About" });
    expect(refs.e3).toEqual({ role: "heading", name: "Welcome" });
    expect(refs.e4).toEqual({ role: "textbox", name: "Search" });
    expect(refs.e5).toEqual({ role: "button", name: "Go" });

    // Annotations should appear in text
    expect(text).toContain('[ref=e1]');
    expect(text).toContain('[ref=e5]');
  });

  it("skips non-interactive unnamed elements", () => {
    const raw = [
      "- main:",
      "  - paragraph:",
      '  - button "OK"',
    ].join("\n");

    const { refs } = processSnapshot(raw);
    expect(Object.keys(refs)).toHaveLength(1);
    expect(refs.e1).toEqual({ role: "button", name: "OK" });
  });

  it("handles duplicate role+name with nth", () => {
    const raw = [
      '- button "Save"',
      '- button "Save"',
      '- button "Cancel"',
    ].join("\n");

    const { refs } = processSnapshot(raw);
    expect(refs.e1).toEqual({ role: "button", name: "Save" });
    expect(refs.e2).toEqual({ role: "button", name: "Save", nth: 1 });
    expect(refs.e3).toEqual({ role: "button", name: "Cancel" });
  });

  it("returns empty for blank input", () => {
    const { text, refs } = processSnapshot("");
    expect(text).toBe("(empty page)");
    expect(refs).toEqual({});
  });

  it("preserves trailing attributes", () => {
    const raw = '- textbox "Email" [disabled]';
    const { text } = processSnapshot(raw);
    expect(text).toContain('[ref=e1]');
    expect(text).toContain("[disabled]");
  });

  it("handles elements without names", () => {
    const raw = [
      "- button",
      '- button "OK"',
    ].join("\n");

    const { refs } = processSnapshot(raw);
    // unnamed button still gets a ref (interactive)
    expect(refs.e1).toEqual({ role: "button" });
    expect(refs.e2).toEqual({ role: "button", name: "OK" });
  });

  it("does not ref unnamed content roles", () => {
    const raw = [
      "- heading",
      '- heading "Title"',
      "- img",
      '- img "Logo"',
    ].join("\n");

    const { refs } = processSnapshot(raw);
    // unnamed heading/img should NOT get refs, named ones should
    expect(Object.keys(refs)).toHaveLength(2);
    expect(refs.e1).toEqual({ role: "heading", name: "Title" });
    expect(refs.e2).toEqual({ role: "img", name: "Logo" });
  });
});

// ---------------------------------------------------------------------------
// snapshot.js — resolveRef
// ---------------------------------------------------------------------------
describe("resolveRef", () => {
  const refs = {
    e1: { role: "button", name: "OK" },
    e2: { role: "textbox", name: "Email", nth: 1 },
  };

  it("resolves a simple ref", () => {
    expect(resolveRef(refs, "e1")).toEqual({ role: "button", name: "OK" });
  });

  it("resolves ref with nth", () => {
    expect(resolveRef(refs, "e2")).toEqual({ role: "textbox", name: "Email", nth: 1 });
  });

  it("throws on unknown ref", () => {
    expect(() => resolveRef(refs, "e99")).toThrow("Unknown ref");
  });

  it("strips ref= prefix", () => {
    expect(resolveRef(refs, "ref=e1")).toEqual({ role: "button", name: "OK" });
  });

  it("strips @ prefix", () => {
    expect(resolveRef(refs, "@e1")).toEqual({ role: "button", name: "OK" });
  });
});

// ---------------------------------------------------------------------------
// browser.js — handleBrowserAction (mocked playwright)
// ---------------------------------------------------------------------------
describe("handleBrowserAction", () => {
  let handleBrowserAction;
  let closeBrowser;
  let mockPage;

  beforeEach(async () => {
    mockPage = {
      goto: vi.fn().mockResolvedValue(undefined),
      title: vi.fn().mockResolvedValue("Test Page"),
      url: vi.fn().mockReturnValue("http://localhost:3000"),
      screenshot: vi.fn().mockResolvedValue(Buffer.from("fake-png")),
      evaluate: vi.fn().mockResolvedValue(42),
      isClosed: vi.fn().mockReturnValue(false),
      locator: vi.fn().mockReturnValue({
        ariaSnapshot: vi.fn().mockResolvedValue('- button "Click Me"\n- textbox "Name"'),
        click: vi.fn().mockResolvedValue(undefined),
        fill: vi.fn().mockResolvedValue(undefined),
      }),
      getByRole: vi.fn().mockReturnValue({
        click: vi.fn().mockResolvedValue(undefined),
        fill: vi.fn().mockResolvedValue(undefined),
        nth: vi.fn().mockReturnThis(),
      }),
      waitForLoadState: vi.fn().mockResolvedValue(undefined),
    };

    const mockBrowser = {
      isConnected: vi.fn().mockReturnValue(true),
      newPage: vi.fn().mockResolvedValue(mockPage),
      close: vi.fn().mockResolvedValue(undefined),
    };

    // Mock playwright-core
    vi.doMock("playwright-core", () => ({
      chromium: {
        launch: vi.fn().mockResolvedValue(mockBrowser),
      },
    }));

    // Re-import to pick up mocks
    const mod = await import("./browser.js");
    handleBrowserAction = mod.handleBrowserAction;
    closeBrowser = mod.closeBrowser;
  });

  it("navigates to a URL", async () => {
    const result = JSON.parse(await handleBrowserAction({ action: "navigate", url: "http://example.com" }));
    expect(result.title).toBe("Test Page");
    expect(mockPage.goto).toHaveBeenCalledWith("http://example.com", expect.any(Object));
  });

  it("takes a screenshot", async () => {
    // First navigate to init page
    await handleBrowserAction({ action: "navigate", url: "http://example.com" });
    const result = JSON.parse(await handleBrowserAction({ action: "screenshot" }));
    expect(result.type).toBe("image");
    expect(result.format).toBe("png");
    expect(result.data).toBe(Buffer.from("fake-png").toString("base64"));
  });

  it("returns snapshot with refs", async () => {
    await handleBrowserAction({ action: "navigate", url: "http://example.com" });
    const result = JSON.parse(await handleBrowserAction({ action: "snapshot" }));
    expect(result.snapshot).toContain("[ref=e1]");
    expect(result.refCount).toBe(2);
  });

  it("throws on unknown action", async () => {
    await expect(handleBrowserAction({ action: "fly" })).rejects.toThrow("Unknown action");
  });

  it("throws when action is missing", async () => {
    await expect(handleBrowserAction({})).rejects.toThrow('"action" is required');
  });

  it("throws navigate without url", async () => {
    await expect(handleBrowserAction({ action: "navigate" })).rejects.toThrow('"url" is required');
  });

  it("throws evaluate without expression", async () => {
    await expect(handleBrowserAction({ action: "evaluate" })).rejects.toThrow('"expression" is required');
  });
});
