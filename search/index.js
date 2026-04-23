// plugins/search/index.js — Web search plugin using Microsoft Grounding API

export default function register(api) {
  const config = api.getConfig() || {};
  const apiKey = config.apiKey || process.env.MICROSOFT_SEARCH_API_KEY;

  if (!apiKey || apiKey === "your-key-here") {
    api.log.warn("Search plugin: no API key configured. Set MICROSOFT_SEARCH_API_KEY in .env.local or configure plugins.search.config.apiKey in isotopes.yaml");
    return;
  }

  const baseUrl = config.baseUrl || "https://api.microsoft.ai/v3/search";

  // -- web_search tool --
  api.registerTool({
    tool: {
      name: "web_search",
      description:
        "Search the web for current information. Returns titles, URLs, and content snippets.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Search query",
          },
          maxResults: {
            type: "number",
            description: "Max results to return (default 5, max 10)",
          },
          language: {
            type: "string",
            description: "Language code, e.g. 'en', 'zh' (default 'en')",
          },
        },
        required: ["query"],
      },
    },
    handler: async (args) => {
      const { query, maxResults = 5, language = "en" } = args;

      try {
        const res = await fetch(`${baseUrl}/web`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-apikey": apiKey,
            host: "api.microsoft.ai",
          },
          body: JSON.stringify({
            query,
            maxResults: Math.min(maxResults, 10),
            language,
            region: language === "zh" ? "CN" : "US",
            maxLength: 2000,
            contentFormat: "Text",
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          return JSON.stringify({ error: `Search API error ${res.status}: ${errText}` });
        }

        const data = await res.json();
        const results = (data.webResults || []).map((r) => ({
          title: r.title,
          url: r.url,
          snippet: (r.content || "").slice(0, 500),
        }));

        return JSON.stringify({ query, results });
      } catch (err) {
        return JSON.stringify({ error: `Search failed: ${err.message}` });
      }
    },
  });

  // -- browse tool --
  api.registerTool({
    tool: {
      name: "browse",
      description: "Retrieve content from a specific URL.",
      parameters: {
        type: "object",
        properties: {
          url: {
            type: "string",
            description: "URL to browse",
          },
          maxLength: {
            type: "number",
            description: "Max content length in chars (default 3000)",
          },
        },
        required: ["url"],
      },
    },
    handler: async (args) => {
      const { url, maxLength = 3000 } = args;

      try {
        const res = await fetch(`${baseUrl.replace("/search", "")}/search/browse`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-apikey": apiKey,
            host: "api.microsoft.ai",
          },
          body: JSON.stringify({
            url,
            maxLength,
            contentFormat: "Text",
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          return JSON.stringify({ error: `Browse API error ${res.status}: ${errText}` });
        }

        const data = await res.json();
        return JSON.stringify({ url, content: data.content || "" });
      } catch (err) {
        return JSON.stringify({ error: `Browse failed: ${err.message}` });
      }
    },
  });

  api.log.info("Search plugin loaded: web_search, browse tools registered");
}
