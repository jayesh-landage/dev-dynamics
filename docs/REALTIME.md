# Realtime Protocol Reference (Socket.IO & Yjs)

## 1. Yjs WebSocket (`/yjs/:roomId?token=<jwt>`)
- **Authentication:** `token` query parameter verified on HTTP `upgrade` against JWT access secret and MongoDB `Room` membership. Invalid/unauthorized requests fail with HTTP `401`/`403` and socket destruction.
- **Document Model:** One `Y.Doc` per room (`roomId`). Each file's content is a `Y.Text` named `"file:<fileId>"`. Collaborative breakpoints live in `Y.Map("breakpoints")` using `Y.RelativePosition`.
- **Viewer Read-Only Enforcement:** Viewers receive Sync Step 1/2/updates and can publish Awareness, while incoming Sync Step 2 and update frames from viewers are silently dropped on the server.
- **Awareness Shape:**
  ```js
  {
    user: { id, name, color, avatar },
    cursor: { fileId, line, column } | null,
    selection: { fileId, startLine, startColumn, endLine, endColumn } | null,
    isTyping: boolean,
    activeFileId: string,
    viewport: { fileId, topLine } | null
  }
  ```

## 2. Socket.IO (`/socket.io`, `auth: { token }`)

### Room & Presence
- **Client -> Server:** `room:join { roomId }`, `room:leave { roomId }`.
- **Server -> Client:** `room:joined`, `presence:update { roomId, onlineUsers }`, `member:joined`, `member:left`, `member:role-changed`, `member:kicked`, `room:updated`, `room:deleted`.

### Files, Snapshots & Activity
- **Server -> Room:** `files:changed { roomId, action, item }`, `snapshot:created`, `snapshot:restored`, `activity:new`.

### Live Chat
- **Client -> Server:** `chat:send { roomId, text, type, language?, tempId } (ack)`, `chat:typing { roomId, isTyping }`, `chat:react { roomId, messageId, emoji }`.
- **Server -> Room:** `chat:message`, `chat:typing`, `chat:reaction`, `chat:edited`, `chat:deleted`.

### Browser Execution
- **Client -> Server:** `run:start { roomId, fileId, language, shared }`.
- **Server -> Room:** `run:started`, `run:result` (private runs send full output only to `user:<userId>` and a minimal notice to others).

### RAG & Private AI
- **Client -> Server:** `ai:ask { roomId, conversationId?, question, action, currentFileId?, selection?, includeLastRun?, includeDebugState? } (ack)`, `ai:stop { messageId }`.
- **Server -> Room:** `rag:status`.
- **Server -> Requesting User Only (`user:<userId>`):** `ai:status`, `ai:token`, `ai:citations`, `ai:edit`, `ai:done`, `ai:error`.

### Shared Debugger
- **Client -> Server:** `debug:position { roomId, sessionId, step }` (controller only), `debug:handover { roomId, sessionId, toUserId }`, `debug:request-control`, `debug:take-control`.
- **Server -> Room:** `debug:started`, `debug:state`, `debug:controller`, `debug:ended`, `debug:control-requested`.
