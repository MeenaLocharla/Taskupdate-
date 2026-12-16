# Daily Task Updates

A standalone, self-hosted task tracker. No claude.ai dependency — it's a small Node.js web app with its own SQLite database and file storage, which you run yourself.

## What it does

- Date-wise task log: add a task with date, status (Done / In progress / Blocked), optional module, reference notes, and attached files.
- Summary tiles: total tasks, completed, days reported, files attached.
- Filters: text search, status, date range.
- "Copy report" copies the filtered list as plain text.
- Data lives in a local SQLite file (`data/tasks.db`) and uploaded files on disk (`uploads/`) — nothing leaves your machine/server.
- Access control: anyone who can reach the URL can **read** the list and open files. Only someone signed in with the admin password can **add, edit, or delete** tasks. Share the URL (and never the password) with your manager for read-only access.

## Database

- **Engine**: [`node:sqlite`](https://nodejs.org/api/sqlite.html), the SQLite implementation built into Node.js itself (v22.5+). Not a third-party package, not a separate database server — nothing to install or start.
- **Where**: a single file at `data/tasks.db`, created automatically the first time you run `npm start`. See the schema and queries in `server.js`.
- **What's stored there**: one `tasks` table — `id, date, status, title, module, notes, files (JSON), createdAt, updatedAt`.
- **Uploaded files**: not in the database. They're saved as plain files in `uploads/`, and each task's `files` column just holds the name/URL/type pointing at them.
- **Backup / move the whole app**: copy `data/tasks.db` and the `uploads/` folder — that's the entire state.

## Requirements

- Node.js 22.5 or newer (uses the built-in `node:sqlite` module, so there's nothing to compile).

## Setup

```bash
cd TaskUpdate
npm install
cp .env.example .env
```

Edit `.env` and set a real password:

```
PORT=3000
ADMIN_PASSWORD=pick-a-real-password
SESSION_SECRET=any-long-random-string
```

## Run

```bash
npm start
```

Then open **http://localhost:3000**. Click "Sign in" (top right) and enter `ADMIN_PASSWORD` to get write access. Anyone else who opens the same URL without signing in sees the same data read-only.

## Deploying to Render (live URL)

This repo includes `render.yaml` so Render can deploy it automatically:

1. Push this repo to GitHub.
2. On [render.com](https://render.com), choose **New > Blueprint**, pick this repo. Render reads `render.yaml`.
3. When prompted, set the `ADMIN_PASSWORD` environment variable (it's marked `sync: false` so Render asks you for it rather than storing it in the file).
4. Render builds and starts the app, and gives you a public URL like `https://daily-task-updates.onrender.com`.

**Important — storage persistence**: `render.yaml` requests a paid "Starter" instance with a persistent disk mounted at `/var/data` (via the `STORAGE_ROOT` env var), because Render's **free** web service plan has an *ephemeral* filesystem — your SQLite database and uploaded files are wiped every time the service restarts or redeploys, and free services also spin down after 15 minutes of inactivity. If you want to try it free first, delete the `disk:` block from `render.yaml` (and the `plan: starter` line), but understand that tasks and files won't survive a restart under that plan.

## Sharing it with your manager

This app has no built-in internet exposure — it only listens on your machine by default. To let your manager open it from their own computer, do one of:

- Run it on a machine reachable from your office network and share `http://<that machine's IP>:3000`.
- Deploy it to any small host you control (a VPS, Render, Railway, Fly.io, etc.) and share that public URL.
- Use a tunnel tool (e.g. `ngrok http 3000`) for a temporary public link.

Whichever way you expose it, only ever share the URL — never the admin password — with people who should have read-only access.

## Project layout

```
server.js          Express server: auth, task CRUD, file upload, serves /public
public/            Frontend: index.html, app.js, styles.css
data/tasks.db       SQLite database (created on first run, gitignored)
uploads/            Uploaded files (created on first run, gitignored)
.env                Your local config (gitignored) — copy from .env.example
```

## Change log

- **2026-12-16** — Rebuilt as a standalone Node/Express + SQLite app (previously a claude.ai-hosted artifact) per request to drop the claude.ai dependency and own the storage. Verified end-to-end: admin login, file upload, task create, anonymous read access, and that writes are rejected without admin login.

## Next steps / ideas not yet built

- Weekly summary with a "next week plan" section
- Hours/effort per task
- Priority tag
- "Manager comment" per day
- HTTPS / reverse proxy setup if exposing this beyond your local network
