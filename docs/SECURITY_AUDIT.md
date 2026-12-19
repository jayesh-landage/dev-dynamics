# DevDynamics Defensive Security Audit Report

**Audit Date:** 2026-12-19  
**Scope:** Authorized defensive security audit of the DevDynamics codebase (`client/` + `server/`, plain JavaScript, deployed on Vercel + Render + MongoDB Atlas).  
**Disclaimer:** A completed security audit reduces known risks but does **not** prove an application is secure against all possible attacks, zero-day dependency vulnerabilities, or misconfigured cloud environments.

---

## 1. Findings & Remediation Status

| ID | Category | Severity | Finding | Modified Files | Final Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **F-01** | Session Management / JWT | **High** | `changePassword` & `logoutOtherSessions` filtered only legacy `refreshTokens`, leaving `refreshSessions` active | [user.service.js](../server/src/services/user.service.js), [user.controller.js](../server/src/controllers/user.controller.js) | **Fixed** |
| **F-02** | Broken Access Control | **High** | `POST /api/rooms/:roomId/ai/edits/:editId/status` allowed `viewer` role to mark edits `applied` | [ai.routes.js](../server/src/routes/ai.routes.js) | **Fixed** |
| **F-03** | WebSocket Hijacking / DoS | **High** | `/yjs/:roomId` upgrade lacked `Origin` validation and per-user connection cap (`10` max) | [yjsServer.js](../server/src/services/yjs/yjsServer.js) | **Fixed** |
| **F-04** | JWT Hardening | **Medium** | `jwt.sign` / `jwt.verify` did not pin `HS256`, `issuer`, or distinct `audience` claims | [token.service.js](../server/src/services/token.service.js) | **Fixed** |
| **F-05** | Prototype Pollution | **Medium** | `sanitizeNoSql` did not block `__proto__`, `constructor`, or `prototype` keys | [sanitize.middleware.js](../server/src/middleware/sanitize.middleware.js) | **Fixed** |
| **F-06** | XSS / CSS Injection | **Medium** | `useAwareness.js` interpolated `userColor` into `<style>` without `#RRGGBB` validation | [color.js](../client/src/utils/color.js), [useAwareness.js](../client/src/hooks/useAwareness.js) | **Fixed** |
| **F-07** | Auth & Rate Limiting | **Medium** | `DELETE /api/users/me` lacked password re-auth; `POST /api/auth/refresh` lacked rate limiting | [rateLimit.middleware.js](../server/src/middleware/rateLimit.middleware.js), [auth.routes.js](../server/src/routes/auth.routes.js), [user.validator.js](../server/src/validators/user.validator.js), [user.service.js](../server/src/services/user.service.js), [user.controller.js](../server/src/controllers/user.controller.js), [user.service.js (client)](../client/src/services/user.service.js), [authStore.js](../client/src/store/authStore.js), [ProfileSettings.jsx](../client/src/pages/ProfileSettings.jsx) | **Fixed** |
| **F-08** | Dependency Advisories | **Medium** | Remaining `npm audit` advisories requiring breaking major upgrades | [server/package.json](../server/package.json), [client/package.json](../client/package.json) | **Deferred (Upgrade Plan Below)** |

> **Deployment Note (F-04):** Because `verifyAccessToken` and `verifyRefreshToken` now enforce `issuer: 'devdynamics'` and `audience` (`devdynamics:access` / `devdynamics:refresh`), **all users will be logged out once after deploying this update** and will sign in again cleanly via the normal `401` → `/login` flow.

---

## 2. Verification & Test Results

- **`npm run check`**: Passed (`exit code 0`):
  - Server ESLint: `0` errors.
  - Server Vitest: `13` test files, `47/47` tests passed, including new regression tests in [security.test.js](../server/tests/security/security.test.js), [realtime.test.js](../server/tests/realtime/realtime.test.js), and [sessionAndCsrf.test.js](../server/tests/unit/sessionAndCsrf.test.js).
  - Client ESLint: `0` errors (`1` pre-existing Fast Refresh warning in `ReactionBar.jsx`).
  - Client Vitest: `5` test files, `22/22` tests passed, including CSS hex-color sanitization tests in [utils.test.js](../client/src/test/utils.test.js) and session hardening tests in [session.test.js](../client/src/test/session.test.js).
- **`npm --prefix client run build`**: Passed (`vite build` succeeded cleanly).
- **Secret Scan (`git ls-files`, `git log`)**: Confirmed `.env` files are git-ignored and were never committed in git history; `VITE_*` client variables contain only public URLs and sandbox limits.

---

## 3. Dependency Audit (`npm audit fix` without `--force`)

`npm audit fix` (without `--force`) was run on both `server/` (`changed 1 package`) and `client/` (`up to date`). The remaining advisories all require breaking major upgrades:

### Server Remaining Advisories
- **`mongodb` (Critical — via `mongoose`)**:
  - `GHSA-c5cf-gf4q-92vj` (OIDC `ENVIRONMENT` confusion): **Not reachable** — DevDynamics uses standard username/password `MONGODB_URI` auth, not MongoDB OIDC.
  - `GHSA-qmhq-mh7j-xr7c` (SRV validation): **Low practical reachability** — `MONGODB_URI` is a server-only operator env var, never user-supplied.
  - `GHSA-77w5-j825-v4qm` (timeout reply exposure): **Potentially reachable** at the wire-protocol level if a query/socket times out on a shared process.
- **`tar <=8.0.1` (Critical/High — via `@mapbox/node-pre-gyp` → `bcrypt@5`) & `glob` (Moderate)**: **Not reachable at runtime** — invoked only during `npm install` binary extraction.
- **`zod <4.6.6` (High)** & **`archiver` / `readdir-glob` / `minimatch` (Moderate)**: `archiver` uses `archive.append()` with explicit DB paths (no user globs).

### Client Remaining Advisories
- **`dompurify <=3.4.18` (High — via `monaco-editor`)**: DevDynamics loads Monaco from CDN at runtime and does not call `DOMPurify` with `SAFE_FOR_TEMPLATES`.
- **`react-router` / `react-router-dom` (High/Moderate)** & **`zod <4.6.6` (High)**.

### Separate Major Upgrade Plan (One Package Per Step)
1. **`zod` → `4.6.7+`** (server + client): Review `.safeParse` / `.flatten()` error shapes and `z.preprocess` behavior; run `npm run check`.
2. **`archiver` → `7.0.1`** (server): Verify `streamRoomZip` and `downloadSnapshot` ZIP streaming and integration tests.
3. **`bcrypt` → `6.0.0`** (server): Verify Node.js native/prebuilt compatibility on Render Linux and password hash/compare tests.
4. **`mongoose` → `9.13.6+`** (server): Audit schema middleware, `toJSON`, `.lean()`, and `$text` index queries against Mongoose 9 breaking changes; run full integration + realtime suites.
5. **`react-router-dom` → `7.18.8+`** (client): Address React Router v7 future flags (`v7_startTransition`, `v7_relativeSplatPath`) and run E2E navigation tests.
6. **`monaco-editor`** (client): Update pinned `@monaco-editor/react` / `monaco-editor` when compatible with CDN version `0.55.1+`.

---

## 4. Remaining Risks & Unverified Areas

- **Cloud Runtime Configuration (Unverified locally)**: Live Render TLS/proxy headers, Vercel `client/vercel.json` destination URL, and MongoDB Atlas dashboard settings cannot be verified from localhost.
- **In-Memory Rate Limiters & Debug Sessions**: `express-rate-limit` and `debugService` active sessions are in-memory per Render instance (a process restart resets counters and ends active debug sessions).

---

## 5. Deployment Recommendations (Render, Vercel, MongoDB Atlas)

- **Rotate Production Secrets**: Rotate `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (32+ random characters each, distinct), `MONGODB_URI` database password, and any configured `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` in the Render dashboard if ever shared or exposed.
- **MongoDB Atlas**: Create a dedicated database user with `readWrite` on the DevDynamics database only (never `atlasAdmin`), and restrict Network Access IP Allowlist to Render's outbound IPs.
- **Vercel & Render**: Set `VITE_API_URL=/api` on Vercel, point [client/vercel.json](../client/vercel.json) `/api/:path*` to your Render backend, set `COOKIE_SAMESITE=lax`, `NODE_ENV=production`, and `CLIENT_URL=https://<your-vercel-domain>`.
- **Monitoring & Disclosure**: Enable GitHub Dependabot alerts and add a `/.well-known/security.txt` contact note on your production domain for vulnerability reports.
