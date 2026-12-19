# DevDynamics

[![CI](https://github.com/your-org/devdynamics/actions/workflows/ci.yml/badge.svg)](https://github.com/your-org/devdynamics/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-indigo.svg)](LICENSE)

> **Code together. In real time.**  
> A real-time collaborative code platform built in plain JavaScript with Monaco + Yjs CRDT editing, live cursors & follow mode, multi-file explorer, team chat, browser-sandboxed execution, a shared step debugger, version snapshots, and a room-isolated RAG AI assistant.

---

## Screenshots & Demo

- **Demo Video:** _Add link to recorded walkthrough (`docs/DEMO.md`)_
- **Screenshots (`docs/images/`):**
  - `docs/images/landing.png` — Landing page & live preview
  - `docs/images/dashboard.png` — Workspace dashboard with templates, filters & favorites
  - `docs/images/editor-collab.png` — Multi-file Monaco editor with remote cursors & follow mode
  - `docs/images/debugger.png` — Shared record-and-replay step debugger
  - `docs/images/ai-apply.png` — RAG AI assistant with citations & Apply Suggestion diff
  - `docs/images/history-diff.png` — Snapshot Viewer side-by-side diff

---

## Features

- **Real-Time CRDT Collaboration:** Conflict-free multi-file editing via Yjs + `y-monaco`, live colored cursors, selection highlights, typing indicators, active collaborators bar, and smooth **Follow Mode**.
- **Server-Enforced Roles & Presence:** Owner / Editor / Viewer permissions enforced on both REST and Yjs WebSocket frames (viewer updates are dropped server-side).
- **Multi-File Explorer:** Folders, inline create/rename, drag-and-drop move, right-click context menu, live tree sync, editor tabs, and project ZIP download.
- **Live Room Chat:** Cursor-paginated history, code snippet sharing & one-click editor insertion, emoji reactions, typing indicators, system messages, and unread badges.
- **Browser-Sandboxed Code Execution:** Run **JavaScript** and **Python** (Pyodide) inside an opaque-origin `iframe` (`sandbox="allow-scripts"`) + Web Worker with blocked network APIs, `stdin`, `64 KB` output cap, `10s` timeout kill, shared/private output, and run history.
- **Shared Step Debugger:** Record-and-replay debugger for JavaScript and Python with Yjs-synced breakpoints, call stack/variable inspection, step-back, and controller handover.
- **MongoDB RAG & AI Pair Programmer:** `Chunk` collection with keyword search (`EMBEDDING_PROVIDER=none`, zero API keys) and optional hybrid Reciprocal Rank Fusion (`openai`, `ollama`, `gemini`), private per-user AI threads, tool calling (`read_file`, `search_code`, `get_last_run`, `propose_edit`), citations, and single-undo `Apply` edits.
- **Version History & Activity Log:** Manual, automatic, and `pre-restore` snapshots with live Yjs minimal-diff restore; TTL-indexed coalesced room activity timeline.
- **Polish & Resilience:** Light/Dark/System app themes, 7 Monaco themes, Command Palette (`Ctrl/Cmd+K`, `Ctrl/Cmd+P`), Keyboard Shortcuts (`?`), Error Boundaries, Pino log redaction, and single-process `SERVE_CLIENT=true` deployment.

---

## Architecture

```text
+-------------------------------------------------------------------+
|                      React 18 + Vite Client                       |
|  Explorer | Monaco + Yjs | Cursors/Follow | Chat | AI | History   |
|  Browser Sandbox (iframe sandbox="allow-scripts" + Blob Worker)   |
+--------+---------------------+---------------------+--------------+
         | Yjs WS (/yjs/:roomId)| Socket.IO           | REST (/api)
         v                     v                     v
+-------------------------------------------------------------------+
|                   Node.js 20 + Express Server                     |
|  yjsServer/docManager  | socketServer  | Controllers & Services   |
|  yjsPersistence        | presence/debug| chunkStore + retriever   |
+------------------------+---------------+--------------------------+
         |                               | Optional external APIs
         v                               v (server-side fetch only)
+--------------------+          +-----------------------------------+
|     MongoDB        |          | Embedding / LLM Providers         |
|  Users, Rooms,     |          | OpenAI / Anthropic / Gemini /     |
|  Files, RoomDocs,  |          | Ollama (or none for keyword RAG)  |
|  Chunks, Runs, ... |          +-----------------------------------+
+--------------------+
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detailed request lifecycles, [docs/API.md](docs/API.md) for REST endpoints, [docs/REALTIME.md](docs/REALTIME.md) for Socket.IO/Yjs events, and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for no-Docker deployment.

---

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 18, Vite, Tailwind CSS, Zustand | Fast SPA builds, clean dark/light theming, minimal boilerplate |
| Editor & CRDT | `@monaco-editor/react`, `yjs`, `y-monaco` | VS Code-grade editing with conflict-free CRDT convergence |
| Backend | Node.js 20, Express, `ws`, Socket.IO | Single-process HTTP + WebSocket server with low latency |
| Database | MongoDB + Mongoose | Stores users, rooms, files, Yjs binaries, chat, snapshots, and RAG `chunks` |
| Validation & Logging | Zod, Helmet, Pino (`pino-http`) | Strict schema validation, production CSP, and secret-redacted logs |
| Execution & Debug | Sandboxed `iframe` + Web Worker + Pyodide / JS-Interpreter | Zero-server-execution isolation with no Docker dependency |

---

## Quick Start (Node.js + MongoDB Only)

```bash
# 1. Copy environment templates and set MONGODB_URI + JWT secrets in server/.env
cp server/.env.example server/.env
cp client/.env.example client/.env

# 2. Install dependencies
npm install && npm --prefix server install && npm --prefix client install

# 3. Start backend (http://localhost:5000) and frontend (http://localhost:5173)
npm --prefix server run dev
npm --prefix client run dev
# 4. Run full lint and unit/integration tests from the repository root
npm run check
```

Optional demo data: `npm --prefix server run seed:demo` (see [docs/DEMO.md](docs/DEMO.md)).

---

## Environment Variables

### Server (`server/.env`)
| Variable | Default | Required | Description |
|---|---|---|---|
| `NODE_ENV` | `development` | No | `development` \| `production` \| `test` |
| `PORT` | `5000` | No | HTTP & WebSocket server port |
| `MONGODB_URI` | — | **Yes** | MongoDB connection string |
| `JWT_ACCESS_SECRET` | — | **Yes** | 16+ chars (32+ in production) |
| `JWT_REFRESH_SECRET` | — | **Yes** | Distinct from access secret (32+ in prod) |
| `CLIENT_URL` | `http://localhost:5173` | **Yes** | Allowed CORS origin (`https://` in prod unless `ALLOW_INSECURE=true`) |
| `SERVE_CLIENT` | `false` | No | Serve `client/dist` from Express on one origin |
| `COOKIE_SAMESITE` | `lax` | No | `lax` \| `strict` \| `none` (requires HTTPS) |
| `ALLOW_INSECURE` | `false` | No | Allow non-HTTPS `CLIENT_URL` for local prod testing |
| `RUN_MAX_RUNTIME_MS` | `10000` | No | Browser run timeout hint |
| `EMBEDDING_PROVIDER` | `none` | No | `none` (keyword) \| `ollama` \| `openai` \| `gemini` |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` | `""` | No | Server-only API keys for optional AI/embeddings |
| `GEMINI_EMBED_MODEL` / `GEMINI_EMBED_DIMENSIONS` | `gemini-embedding-001` / `768` | No | Gemini embedding model & vector size |
| `LLM_PROVIDER` / `LLM_MODEL` | `ollama` / `""` | No | `ollama` \| `openai` \| `anthropic` \| `gemini` |
| `LOG_LEVEL` | `info` | No | Pino log level |

### Client (`client/.env`)
| Variable | Default | Required | Description |
|---|---|---|---|
| `VITE_API_URL` | `http://localhost:5000/api` | No | REST API base URL |
| `VITE_SOCKET_URL` | `VITE_API_URL` origin | No | Optional explicit Socket.IO origin |
| `VITE_YJS_URL` | `ws://localhost:5000/yjs` | No | Yjs WebSocket URL (`wss://` in prod) |
| `VITE_RUN_MAX_RUNTIME_MS` | `10000` | No | Browser run timeout (ms) |
| `VITE_PYODIDE_URL` / `VITE_BABEL_URL` | Pinned CDNs | No | Lazy-loaded runtime CDN scripts |

---

## Testing & Load Testing

```bash
npm run check                        # Lint + server & client tests
npm --prefix server run test:coverage # Server unit, integration, realtime & security coverage
npm run test:e2e                     # Playwright 2-user E2E suite (uses fake AI/embedder)
npm --prefix server run load         # Virtual-user Yjs/Socket.IO load test
```

**Sample Load Test Results** (`20` virtual users across `5` rooms, `109` edits, `27` chat messages):
- Connect success rate: `100.0%`
- Edit broadcast latency: `p50 = 1 ms`, `p95 = 2 ms`
- Room convergence: `5/5` rooms converged to identical text
- Heap memory: `34.93 MB` start -> `39.29 MB` end

### Known Gaps & Limitations
- **Single-Instance State:** Yjs docs, presence, debug sessions, and rate limiters live in memory (`docs/DEPLOYMENT.md` covers scaling with Redis).
- **Browser Sandbox Scope:** Run and Debug support JavaScript and Python only (no native C/C++/Rust execution without adding a server-side executor behind the `Run` model).
- **Coverage Notes:** Real third-party LLM/embedding HTTP calls are mocked in offline tests (`E2E_FAKE_LLM`/`E2E_FAKE_EMBEDDER`); Python Pyodide execution requires CDN reachability in the browser.

---

## Keyboard Shortcuts

| Shortcut | Scope | Action |
|---|---|---|
| `Ctrl/Cmd + K` | Room | Command Palette |
| `Ctrl/Cmd + P` | Room | Quick Open File |
| `?` | Room (outside inputs) | Keyboard Shortcuts modal |
| `Ctrl/Cmd + Enter` | Editor | Run active file |
| `Ctrl/Cmd + S` | Editor | Auto-save notice |
| `Escape` | Room | Stop Follow Mode / close palette |
| `F2` / `Delete` | Explorer | Rename / Delete selected item |
| `F5` / `Shift + F5` | Editor / Debugger | Start or Continue / Stop Debugging |
| `F9` / `F10` / `F11` / `Shift+F11` | Editor / Debugger | Breakpoint / Step Over / Into / Out |
| `Alt + Left` | Editor / Debugger | Step Back |

---

## Project Structure

```text
devdynamics/
├── .github/workflows/ci.yml   # Lint, coverage, build, audit, Playwright E2E
├── client/                    # React 18 + Vite SPA (plain JSX)
├── server/                    # Node 20 + Express + Socket.IO + Yjs (plain JS)
│   ├── scripts/               # seedDemo, backup-mongo, restore-mongo, loadTest, eval*
│   └── tests/                 # unit/, integration/, realtime/, security/
├── e2e/                       # Playwright multi-user E2E specs
├── docs/                      # API.md, REALTIME.md, ARCHITECTURE.md, DEPLOYMENT.md, DEMO.md, INTERVIEW_NOTES.md
├── render.yaml                # Render single-service blueprint
├── Procfile                   # Process start file
└── LICENSE                    # MIT License
```

## Contributing & License
## Sessions and cookies

DevDynamics uses short-lived JWT access tokens in memory (`ACCESS_TOKEN_TTL`, default `15m`) paired with an `httpOnly` refresh cookie (`REFRESH_TOKEN_TTL`, default `7d`, or `30d` when **Remember me** is checked; session cookie when unchecked) scoped to `path=/api/auth`.

| Variable | Default | Description |
| --- | --- | --- |
| `COOKIE_SAMESITE` | `lax` | `lax` \| `strict` \| `none` |
| `COOKIE_DOMAIN` | *(unset)* | Optional domain attribute (leave unset for host-only cookies) |
| `ACCESS_TOKEN_TTL` | `15m` | Access token lifetime (e.g. `15m`, `60s`) |
| `REFRESH_TOKEN_TTL` | `7d` | Refresh token lifetime (e.g. `7d`) |
| `REFRESH_GRACE_WINDOW_MS` | `10000` | Grace window (ms) for parallel/StrictMode refresh rotation |

### Deployment topologies

1. **Same-origin deployment (`SERVE_CLIENT=true`)** — Express serves `client/dist` directly on the same origin as `/api`. `COOKIE_SAMESITE=lax` works out of the box with no proxy rewrites needed.
2. **Vercel frontend + Render backend (`client/vercel.json`)** — [client/vercel.json](client/vercel.json) rewrites `/api/:path*` to your Render backend URL (set `VITE_API_URL=/api` on Vercel and `VITE_SOCKET_URL` / `VITE_YJS_URL` to the Render WebSocket origin). Because `/api/auth/*` is first-party on the Vercel origin, `COOKIE_SAMESITE=lax` works reliably and avoids third-party cookie blocking.
3. **Custom domain (`app.example.com` + `api.example.com`)** — Set `COOKIE_DOMAIN=.example.com`, `CLIENT_URL=https://app.example.com`, and `COOKIE_SAMESITE=lax`.
4. **Cross-site fallback (`COOKIE_SAMESITE=none`)** — If the frontend calls a different domain directly without a proxy, set `COOKIE_SAMESITE=none` (requires HTTPS `Secure`). Note: Safari ITP, Firefox ETP, and Chrome Privacy Sandbox frequently block third-party cookies, so prefer the Vercel rewrite or same-origin deployment; the server logs a startup warning in production when `COOKIE_SAMESITE=none` is set.

## Security

See [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) for the defensive security audit findings, applied remediations, dependency upgrade plan, and Render/Vercel/Atlas hardening recommendations.

Pull requests are welcome. Run `npm run check` before submitting. Licensed under [MIT](LICENSE).
