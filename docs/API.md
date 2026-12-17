# REST API Reference

All responses follow `{ success: true, data }` on success or `{ success: false, message, errors? }` on error. Protected routes require `Authorization: Bearer <accessToken>`.

## Health
- `GET /api/health` — Liveness (`200 { status: "ok" }`).
- `GET /api/health/ready` — Readiness (`mongodb`, `embedding`, `llm` status).

## Auth (`/api/auth`)
- `POST /register` — `{ name, email, password }` -> `{ user, accessToken }` + sets httpOnly `refreshToken` cookie.
- `POST /login` — `{ email, password }` -> `{ user, accessToken }` + cookie.
- `POST /refresh` — Cookie + `X-Requested-With` header -> rotates cookie + `{ user, accessToken }`.
- `POST /logout` — Cookie + `X-Requested-With` header -> revokes refresh token & clears cookie.
- `GET /me` — Returns current user.

## User Profile (`/api/users`)
- `PATCH /me` — Update `{ name?, color? }`.
- `POST /me/password` — `{ currentPassword, newPassword }` (revokes other sessions).
- `POST /me/logout-others` — Revokes all other refresh tokens.
- `DELETE /me` — `{ email }` deletes account, owned rooms, chunks, and anonymizes chat.
- `PUT /me/favorites/:roomId` & `DELETE /me/favorites/:roomId` — Pin/unpin favorite rooms.

## Rooms (`/api/rooms`)
- `POST /` — Create room `{ name, description?, language?, template?, isPrivate?, password? }`.
- `GET /` — List member rooms (`?search=&filter=all|owned|shared|favorites&sort=updated|created|name&page=1&limit=24`).
- `GET /:roomId` — Get room details (non-members get `403 { requiresJoin, requiresPassword }`).
- `POST /:roomId/join` — Join room `{ password? }`.
- `POST /:roomId/leave` — Leave room (non-owners).
- `POST /:roomId/duplicate` — Clone room & files into a new room owned by requester.
- `PATCH /:roomId` — Owner: update room settings.
- `PATCH /:roomId/members/:userId` — Owner: change role (`editor` | `viewer`).
- `DELETE /:roomId/members/:userId` — Owner: kick member.
- `DELETE /:roomId` — Owner: delete room and all room resources.

## Files (`/api/rooms/:roomId/files`)
- `GET /` — Flat list of files and folders.
- `POST /` — Editor/Owner: create `{ name, type, parentId? }`.
- `PATCH /:fileId` — Editor/Owner: rename/move `{ name?, parentId? }`.
- `DELETE /:fileId` — Editor/Owner: delete file or folder subtree.
- `GET /download` — Any member: download project ZIP (flushes live Yjs state first).

## Chat (`/api/rooms/:roomId/messages`)
- `GET /?before=&limit=30` — Cursor-paginated messages.
- `PATCH /:messageId` — Author: edit message text.
- `DELETE /:messageId` — Author or Owner: soft-delete message.

## Runs (`/api/rooms/:roomId`)
- `POST /runs` — Editor/Owner (rate-limited 10/min): record & broadcast browser-sandbox run `{ fileId, language, stdin?, shared, status, stdout, stderr, truncated, exitCode, timeMs }`.
- `GET /runs?limit=20` — List shared + own private runs.
- `GET /runs/:runId` — Get full run details.

## RAG & AI (`/api/rooms/:roomId/ai`)
- `POST /index` — Editor/Owner: queue full/incremental MongoDB chunk index (`202`).
- `GET /index` — Member: get `RagIndex` status (`mode: "keyword" | "hybrid"`).
- `POST /search` — Member: search room chunks `{ query, topK?, currentFileId? }`.
- `GET /conversations` — List requester's private AI threads in the room.
- `GET /conversations/:id/messages` — Paginated messages of requester's thread.
- `DELETE /conversations/:id` — Delete requester's thread.
- `POST /edits/:editId/status` — Mark proposed edit `applied` or `dismissed`.
- `POST /messages/:messageId/share` — Share an AI answer to room chat.

## Debugger (`/api/rooms/:roomId/debug`)
- `POST /sessions` — Editor/Owner: upload gzipped trace (`application/octet-stream`) to start replay session.
- `GET /session` — Get active debug session metadata.
- `GET /sessions/:sessionId/trace` — Download gzipped trace.
- `DELETE /session` — Controller/Owner: stop active debug session.

## Snapshots & Activity (`/api/rooms/:roomId`)
- `GET /snapshots`, `POST /snapshots`, `GET /snapshots/:id`, `GET /snapshots/:id/download`, `POST /snapshots/:id/restore`, `DELETE /snapshots/:id`.
- `GET /activity?before=&limit=30` — Cursor-paginated room audit timeline.
