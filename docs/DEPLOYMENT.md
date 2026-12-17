# Deployment Guide (No Docker)

DevDynamics runs cleanly with only **Node.js 20+** and **MongoDB** (Atlas or local/VPS).

---

## Option A: Single Service (Recommended, Easiest)

Deploy the Node server with `SERVE_CLIENT=true` on **Render** or **Railway**. Both REST, Socket.IO, Yjs WebSockets, and the built React client are served from one origin, keeping cookies strictly same-site.

### 1. MongoDB Atlas Setup
1. Create a free **M0** cluster at [cloud.mongodb.com](https://cloud.mongodb.com).
2. Under **Database Access**, create a database user with `readWrite` privileges.
3. Under **Network Access**, allow your host's outbound IPs (or `0.0.0.0/0` during initial setup).
4. Copy the `mongodb+srv://...` connection string and append `/devdynamics`.

### 2. Render Web Service (or `render.yaml` Blueprint)
- **Build Command:** `npm --prefix server install && npm --prefix client install && npm --prefix client run build`
- **Start Command:** `npm --prefix server run start`
- **Health Check Path:** `/api/health`
- **WebSockets:** Enabled automatically on Render and Railway.
- **Free Tier Warning:** Free tiers sleep on inactivity and drop active WebSocket/Yjs connections. Use an always-on paid plan (e.g. Render Starter) for real team usage.
- **Custom Domain & HTTPS:** Add your domain in the host dashboard; TLS terminates at the proxy (`app.set('trust proxy', 1)` is enabled).

---

## Option B: Split Hosting (Vercel/Netlify + Render/Railway + Atlas)

- **Frontend (Vercel / Netlify):**
  - Build command: `npm run build` (root directory `client`)
  - Output directory: `dist`
  - Add SPA rewrite (`/* -> /index.html`, status `200`).
  - Set `VITE_API_URL=https://api.example.com/api`, `VITE_SOCKET_URL=https://api.example.com`, `VITE_YJS_URL=wss://api.example.com/yjs`.
- **Backend (Render / Railway):**
  - Set `SERVE_CLIENT=false`, `CLIENT_URL=https://app.example.com`.
  - **Cross-site cookies:** If frontend and backend are on *different* registrable domains (e.g. `vercel.app` + `onrender.com`), set `COOKIE_SAMESITE=none` (requires HTTPS `Secure`). Prefer subdomains of one parent domain (`app.example.com` and `api.example.com`) so `COOKIE_SAMESITE=lax` remains same-site and avoids third-party cookie blocking.
  - Refresh/logout endpoints enforce `X-Requested-With` and `Origin` checks against `CLIENT_URL`.

---

## Option C: Own VPS Without Docker (Ubuntu 22.04/24.04)

1. **Install Node 20 & PM2:**
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt-get install -y nodejs nginx certbot python3-certbot-nginx ufw
   sudo npm install -g pm2
   ```
2. **Build & Start with PM2:**
   ```bash
   git clone <repo-url> devdynamics && cd devdynamics
   npm --prefix server install --omit=dev
   npm --prefix client install && npm --prefix client run build
   # Configure server/.env with NODE_ENV=production, SERVE_CLIENT=true, CLIENT_URL=https://code.example.com
   pm2 start server/src/server.js --name devdynamics
   pm2 save && pm2 startup
   ```
3. **Nginx Reverse Proxy (`/etc/nginx/sites-available/devdynamics`):**
   ```nginx
   server {
       server_name code.example.com;

       location / {
           proxy_pass http://127.0.0.1:5000;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection "upgrade";
           proxy_set_header Host $host;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_read_timeout 86400s;
           proxy_send_timeout 86400s;
       }
   }
   ```
   ```bash
   sudo ln -s /etc/nginx/sites-available/devdynamics /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d code.example.com
   sudo ufw allow 'Nginx Full' && sudo ufw allow OpenSSH && sudo ufw enable
   ```
4. **Automated Backups (Cron):**
   ```cron
   0 3 * * * cd /home/ubuntu/devdynamics && npm --prefix server run backup >> /var/log/dd-backup.log 2>&1
   ```

---

## Environment Variable Mapping

| Variable | Where Set | Required | Default |
|---|---|---|---|
| `NODE_ENV` | Server | Yes | `development` |
| `PORT` | Server | No | `5000` |
| `MONGODB_URI` | Server | Yes | — |
| `JWT_ACCESS_SECRET` | Server | Yes (32+ chars in prod) | — |
| `JWT_REFRESH_SECRET` | Server | Yes (32+ chars, distinct) | — |
| `CLIENT_URL` | Server | Yes (`https://` in prod) | `http://localhost:5173` |
| `SERVE_CLIENT` | Server | No | `false` |
| `COOKIE_SAMESITE` | Server | No (`lax`/`strict`/`none`) | `lax` |
| `ALLOW_INSECURE` | Server | No (local prod test only) | `false` |
| `EMBEDDING_PROVIDER` | Server | No | `none` |
| `LLM_PROVIDER` / `LLM_MODEL` | Server | Only for AI assistant | `ollama` / `""` |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` | Server | Only if chosen | `""` |
| `VITE_API_URL` / `VITE_YJS_URL` | Client build | Split hosting only | `http://localhost:5000/...` |

---

## Scaling Notes (Honest Limits)

DevDynamics runs as **one Node.js process** because Yjs in-memory `Y.Doc` rooms, Socket.IO presence maps, active debug sessions, rate limiters, and RAG/auto-snapshot timers live in memory. To scale horizontally across multiple instances, you would add:
1. `@socket.io/redis-adapter` for Socket.IO cross-node broadcasts.
2. Sticky room routing (consistent hashing on `roomId`) or a shared Yjs persistence/pub-sub layer (`y-redis`).
3. Redis-backed presence, debug session store, rate limiters, and BullMQ job queues.

---

## Operations & Incident Checklist

- **Backups:** `npm --prefix server run backup` writes a gzipped JSON archive to `server/backups/`. Restore with `npm --prefix server run restore -- server/backups/<file>.json.gz`.
- **Secret Rotation:** Updating `JWT_ACCESS_SECRET` invalidates short-lived 15m access tokens; updating `JWT_REFRESH_SECRET` forces all users to sign in again cleanly.
- **MongoDB unreachable:** Check `GET /api/health/ready`, verify Atlas IP allowlist and `MONGODB_URI`.
- **LLM key invalid:** AI panel shows a friendly error; RAG keyword search, editor, chat, and browser execution continue working normally.
- **High memory:** Check `/api/health/ready`, monitor idle Yjs document eviction and active room count, or restart gracefully (`SIGTERM` flushes open Yjs docs and dirty snapshots).
