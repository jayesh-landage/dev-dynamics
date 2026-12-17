# System Architecture & Request Lifecycles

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

## 1. Typing a Character (CRDT Sync + Persistence + RAG)
1. User types in Monaco; `y-monaco` applies a local delta to `ydoc.getText("file:<fileId>")` and sends a binary Sync Update over `/yjs/:roomId?token=...`.
2. `yjsServer.js` checks the connection's `role`: if `viewer`, the frame is dropped silently; otherwise `docManager` applies the update to the room's `Y.Doc` and broadcasts it to all other connections in that room.
3. `yjsPersistence.js` schedules a debounced save (`2s` debounce, `10s` max wait), writing `RoomDoc.state` and bulk-updating `File.content`.
4. After persistence flushes, `rag/indexer.js` schedules a debounced `indexFile()` update (`5s`), re-chunking changed files and updating MongoDB `chunks`.

## 2. Running Code (Browser Sandbox + Shared History)
1. User clicks **Run** (`Ctrl/Cmd+Enter`). `useRun.js` verifies the active file is `javascript` or `python`, reads live file text from `ydoc`, and emits Socket.IO `run:start` so collaborators see `"Ravi is running main.py..."`.
2. `runInPlainSandbox()` creates a fresh `iframe` with `sandbox="allow-scripts"` (opaque origin, strict CSP) and a Blob Web Worker, stripping `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `importScripts`, `Worker`, and `SharedWorker`.
3. On completion (or hard timeout kill at `10s`), the client POSTs `{ fileId, language, stdin, shared, status, stdout, stderr, truncated, exitCode, timeMs }` to `POST /api/rooms/:roomId/runs`.
4. `run.service.js` validates with Zod, enforces role (`403` for viewers) and rate limit (`10/min`), truncates streams to `64 KB`, saves `Run` (`source: "browser"`), and broadcasts `run:result` respecting `shared` visibility.

## 3. Asking the AI Assistant
1. Client emits Socket.IO `ai:ask` with `{ roomId, question, action, currentFileId, selection, includeLastRun }`.
2. `aiService` flushes live `ydoc` state, then `contextBuilder.js` reads the room tree, active file, selection, last run, and `retrieve()` chunks (keyword or hybrid RRF), wrapping all context blocks as untrusted data delimiters (`<file>`, `<chunk>`, `<last_run>`).
3. `llmProvider.streamChat()` streams tokens and tool calls (`read_file`, `search_code`, `get_last_run`, `propose_edit`) in a bounded loop (`AI_MAX_TOOL_ROUNDS=4`), emitting `ai:token`, `ai:citations`, `ai:edit`, and `ai:done` exclusively to `user:<userId>`.

## 4. Applying an AI Suggestion
1. User clicks **Apply** on an `EditSuggestionCard`.
2. `applyEdit.js` runs `checkEditStale()`, comparing the editor's current line range against `edit.originalText`. If lines changed, it warns and asks for confirmation.
3. `editor.executeEdits('ai-suggestion', ...)` inserts `edit.newText` into Monaco in a single undoable transaction (`Ctrl+Z` reverts it) and syncs live to collaborators through `y-monaco` + Yjs.
4. Client calls `POST /api/rooms/:roomId/ai/edits/:editId/status` (`{ status: "applied" }`), logging `ai.edit_applied` to the room's Activity timeline.
