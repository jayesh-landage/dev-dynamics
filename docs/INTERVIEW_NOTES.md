# Engineering & Interview Notes

## 30-Second Pitch
DevDynamics is a real-time collaborative engineering workspace built with React, Node.js, Yjs CRDTs, Socket.IO, and MongoDB. Multiple engineers can edit multi-file projects simultaneously with live cursors and follow mode, chat with code snippets, run JavaScript and Python in an isolated browser sandbox, step-debug traces together, restore snapshots without breaking cursors, and ask a room-isolated RAG AI assistant grounded in their live code.

## 5 Hardest Technical Problems Solved
1. **Conflict-Free Concurrent Editing + Persistence (`Yjs` + `RoomDoc` + `File.content`)**
   - *Challenge:* Keeping CRDT state fast in memory while persisting plain-text files for search, execution, and snapshots without duplicate starter-code seeding.
   - *Solution:* One `Y.Doc` per room (`file:<fileId>` `Y.Text`s + `meta` `Y.Map`), server-side seeding on first load, debounced/max-wait persistence to both binary `RoomDoc.state` and `File.content`, and immediate flush on last disconnect or `SIGINT`/`SIGTERM`.
2. **Server-Enforced Read-Only Mode (`yjsServer.js`)**
   - *Challenge:* Client UI disabling is easily bypassed over WebSockets.
   - *Solution:* Custom `ws` upgrade handler authenticates JWT + DB membership and attaches `{ userId, role }` to each socket. Viewers receive Sync Step 1/2/updates and can send Awareness, while incoming Sync Step 2 and update frames from viewers are dropped silently on the server. Live role changes update active connections immediately.
3. **Zero-Server-Execution Browser Sandbox (`sandboxHost.js`)**
   - *Challenge:* Running untrusted JS and Python without Docker or executing user code on the Node server.
   - *Solution:* Ephemeral `iframe sandbox="allow-scripts"` (no `allow-same-origin` -> opaque origin, no cookies/localStorage/tokens) + strict `<meta>` CSP + Blob Web Worker + stripped network globals + parent timeout hard-kill removing the `iframe` from the DOM.
4. **Room-Isolated RAG & Prompt-Injection Defense**
   - *Challenge:* Ensuring cross-room data never leaks and untrusted code/output cannot hijack the AI agent.
   - *Solution:* Every `Chunk` query in MongoDB filters strictly by `roomId`; tool calls (`read_file`, `search_code`, `get_last_run`, `propose_edit`) bind `roomId` from the authenticated server session; all code/run/search blocks are wrapped in XML data delimiters with explicit untrusted-data instructions.
5. **Record-and-Replay Shared Debugger**
   - *Challenge:* Letting multiple collaborators step through the same JS/Python execution simultaneously without running user code on the server.
   - *Solution:* The controller executes once in their sandboxed worker with `sys.settrace` (Python) or `js-interpreter` + Babel (JS), uploads a gzipped `version: 1` trace (`validateTrace.js`), and all room participants replay the trace locally via pure `debugEngine.js` while syncing only the step index over Socket.IO.

## Load Test Metrics
See the Load Test Results section in `README.md` (run `npm --prefix server run load` for live numbers on your machine).

## Likely Interview Questions & Short Answers
- **Why Yjs over OT?** Yjs is decentralized, handles offline/reconnect merges cleanly without a central transform server bottleneck, and pairs directly with `y-monaco`.
- **How do you prevent an AI edit from overwriting someone else's typing?** `checkEditStale()` reads the exact `startLine..endLine` from the live Monaco model and compares it to `originalText` captured at proposal time before calling `executeEdits`.
- **What happens if MongoDB is your only database for RAG?** MongoDB `$text` search (plus identifier regex fallback) handles keyword mode out-of-the-box with zero API keys, and optional `EMBEDDING_PROVIDER` adds cosine similarity fused via Reciprocal Rank Fusion.
- **How would you scale beyond 1 Node instance?** Add `@socket.io/redis-adapter`, sticky room routing (or `y-redis`), and Redis-backed presence/rate-limit/queue stores.
