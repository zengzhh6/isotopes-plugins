// plugins/browser/index.js — Browser plugin entry point

import { handleBrowserAction, closeBrowser } from "./browser.js";

export function register(api) {
  api.registerTool({
    tool: {
      name: "browser",
      description: `Interact with a web browser for testing and debugging.

Actions:
- navigate: Open a URL. Params: url (string)
- snapshot: Get ARIA accessibility tree of current page. Returns ref-annotated tree (e1, e2, ...) for use in click/fill.
- screenshot: Take a screenshot. Params: fullPage (boolean, default true)
- click: Click an element. Params: ref (e.g. "e3" from snapshot) OR selector (CSS)
- fill: Fill an input. Params: ref OR selector, value (string)
- evaluate: Run JS in page. Params: expression (string)

Workflow: navigate → snapshot (read the page) → click/fill (interact) → screenshot (verify)
Use refs from snapshot for reliable element targeting.`,
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["navigate", "screenshot", "snapshot", "click", "fill", "evaluate"],
            description: "The browser action to perform",
          },
          url: {
            type: "string",
            description: "URL to navigate to (navigate action)",
          },
          ref: {
            type: "string",
            description: "Element ref from snapshot, e.g. 'e3' (click/fill actions)",
          },
          selector: {
            type: "string",
            description: "CSS selector (click/fill actions, alternative to ref)",
          },
          value: {
            type: "string",
            description: "Value to fill (fill action)",
          },
          expression: {
            type: "string",
            description: "JavaScript expression to evaluate (evaluate action)",
          },
          fullPage: {
            type: "boolean",
            description: "Capture full page screenshot (default true)",
          },
        },
        required: ["action"],
      },
    },
    handler: async (args) => {
      try {
        return await handleBrowserAction(args);
      } catch (err) {
        return JSON.stringify({ error: err.message });
      }
    },
  });

  api.log.info("Browser plugin loaded: browser tool registered");
}

export async function unregister() {
  await closeBrowser();
}
