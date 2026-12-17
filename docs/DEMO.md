# 3-Minute Demo Script & Media Checklist

## Seed Demo Data
```bash
npm --prefix server run seed:demo
```
Demo accounts:
- **Owner:** `demo.owner@devdynamics.dev` / `DemoPass123`
- **Collaborator:** `demo.dev@devdynamics.dev` / `DemoPass123`

Room seeded: **Order Calculator Demo** (contains an intentional bug in `src/calculator.js` where `discount` is added instead of subtracted).

---

## 3-Minute Walkthrough Order
1. **Two Browsers Join One Room (0:00–0:25):** Open Chrome (Owner) and an Incognito window (Collaborator). Sign in, open the demo room, show live presence avatars.
2. **Live Typing & Cursors (0:25–0:45):** Type in `src/calculator.js` in Browser 1; point out instant Yjs convergence, colored remote cursor label, and `"is typing..."` indicator in Browser 2.
3. **Live Chat & Code Snippet (0:45–1:05):** Send a message in Chat, click **Share Code**, and react with an emoji.
4. **Browser Sandbox Run (1:05–1:25):** Click **Run** (`Ctrl+Enter`) on `src/index.js` with **Share output** ON; show the failing test output appearing in both browsers with the `Ran in browser sandbox` badge.
5. **Shared Step Debugger + Follow Mode (1:25–1:55):** Set a breakpoint in `src/calculator.js`, click **Debug** (`F5`), step over (`F10`), and show Browser 2 following the paused line and inspecting call stack & variables.
6. **RAG AI Bug Fix & Diff Apply (1:55–2:30):** Open the **AI** tab, click **Fix this error**, point out the `[src/calculator.js:...]` citation, click **Apply**, and re-run to show tests passing.
7. **Snapshots & Restore (2:30–3:00):** Open **History**, save a snapshot, make a destructive edit, open the Snapshot Viewer diff, and click **Restore whole project** to watch both editors revert live.

---

## Recording Checklist
- [ ] Set browser zoom to 100%, 1440×900 resolution, Dark theme.
- [ ] Hide bookmarks bar and close unrelated tabs.
- [ ] Record 1080p MP4 / WebM and export 15fps GIFs for `docs/images/`.

## Screenshots List (`docs/images/`)
1. `docs/images/landing.png` — Landing page hero & mock preview
2. `docs/images/dashboard.png` — Dashboard with templates & filters
3. `docs/images/editor-collab.png` — Room editor with remote cursors & file explorer
4. `docs/images/debugger.png` — Shared debugger paused at breakpoint with variables
5. `docs/images/ai-apply.png` — AI assistant with citation & Apply Suggestion diff
6. `docs/images/history-diff.png` — Snapshot Viewer Monaco DiffEditor
