# Browser Tool

A browser automation tool for interacting with web pages. Use it to navigate, inspect, and interact with web UIs.

## Quick Start

```
browser action=navigate url="http://localhost:2712/ui/webui"
browser action=snapshot
browser action=click ref=e3
browser action=screenshot
```

## Actions

### navigate
Open a URL in the browser.
- `url` (required): The URL to open.

### snapshot
Get the current page's accessibility tree with ref annotations. **Always run this before click/fill** — it gives you the ref handles you need.

Returns a tree like:
```
- navigation "Main":
  - link "Home" [ref=e1]
  - link "Settings" [ref=e2]
- main:
  - heading "Dashboard" [ref=e3]
  - textbox "Search" [ref=e4]
  - button "Go" [ref=e5]
```

### click
Click an element.
- `ref`: Element ref from snapshot (e.g. `e3`). **Preferred.**
- `selector`: CSS selector (alternative to ref).

### fill
Type into an input field.
- `ref` or `selector`: Target element.
- `value` (required): Text to enter.

### screenshot
Capture the current page as a PNG image.
- `fullPage`: Whether to capture the full scrollable page (default: true).

### evaluate
Execute JavaScript in the page context.
- `expression` (required): JS code to run. Returns the result.

## Workflow

1. **navigate** to the target page
2. **snapshot** to read the page structure and get refs
3. **click** / **fill** using refs to interact
4. **snapshot** again if the page changed (refs may be stale)
5. **screenshot** to visually verify the result
6. **evaluate** for anything not covered above (check state, read values, trigger JS)

## Tips

- Refs (e1, e2, ...) are invalidated when the page changes. Run a new `snapshot` after navigation or significant interaction.
- Prefer `ref` over `selector` — refs come from the accessibility tree and are more reliable than CSS selectors.
- `snapshot` is cheap and fast. Use it liberally.
- `screenshot` returns base64 PNG. Use it to confirm visual state.
- If `click` triggers a navigation, the tool waits for the new page to load before returning.
