// plugins/webui/index.js — WebUI plugin entry point
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @param {import("../../src/plugins/types.js").IsotopesPluginApi} api */
export function register(api) {
  api.registerUI({
    id: "webui",
    label: "WebUI Dashboard",
    staticDir: path.join(__dirname, "static"),
    mountPath: "/ui/webui",
    spaFallback: true,
  });
  api.log.info("WebUI plugin registered at /ui/webui");
}
