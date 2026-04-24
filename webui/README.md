# WebUI Plugin

Cyberpunk-themed admin dashboard for Isotopes. Mounts at `/ui/webui`.

## Pages

| Page | Description |
|---|---|
| Dashboard | Agent status, uptime, usage stats |
| Chat | View Discord/Feishu sessions + interactive WebUI chat |
| Config | Read-only view of `isotopes.yaml` |
| Logs | Live-tailing log viewer (5s auto-refresh) |
| Cron | Scheduled job overview |

## Architecture

Pure client-side Preact SPA (no build step). Uses `htm` tagged templates, Marked for markdown, DOMPurify for sanitization, Lucide for icons.

```
static/
  index.html          # Entry point, loads vendor libs + app
  app.js              # Main SPA: ChatPage, ConfigPage, LogsPage, CronPage, App root
  api.js              # Fetch wrappers for /api/* endpoints
  style.css           # Cyberpunk theme
  components/
    sidebar.js        # Tab navigation
    header.js         # Top bar with connection status
    footer.js         # Bottom bar with version/usage
    dashboard.js      # Dashboard page
  utils/
    format.js         # Relative time formatting
```

## Chat Page

### Interactive chat (WebUI-created sessions)

- `POST /api/chat/sessions` creates a session
- `POST /api/chat/sessions/:id/message` returns an SSE stream
- SSE events: `text_delta` (token-by-token streaming), `tool_call`, `tool_result`, `agent_end`, `error`
- Real-time token-level streaming display during active conversation

### Discord/Feishu session viewing

- `GET /api/sessions` lists all transport sessions
- `GET /api/sessions/:id/messages` fetches message history

## Known Limitations / Tech Debt

### Polling fallback for non-chat sessions

Discord/Feishu sessions are polled every 4 seconds via `GET /api/sessions/:id/messages`. The session sidebar is polled every 10 seconds. This is a temporary workaround because the backend lacks an SSE subscription endpoint for passively observing a session.

**TODO:** When the core adds `GET /api/sessions/:id/stream` (see `docs/working/bugs/webui-discord-session-no-sse.md`), replace all polling with EventSource subscriptions and remove the `setInterval` calls in `app.js`.

### Session source tracking is client-side only

WebUI-created chat sessions are tracked in an in-memory `Set`. If you refresh the page, those sessions appear as Discord sessions (read-only) in the sidebar. A proper fix requires the backend to persist a `source` field on session metadata.
