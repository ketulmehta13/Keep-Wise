# Keep-Wise

**KeepWise** is an AI-powered "save everything" app — links, notes, screenshots, PDFs and YouTube videos — that organises itself, finds related saves, and lets you share collections.

Built with the MERN stack (MongoDB, Express, React, Node) in TypeScript.

> Status: **All 10 phases complete.** Deploy guide: [docs/deploy.md](docs/deploy.md) (Vercel + Render).

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    W["Web app / PWA<br/>React · Vite · TanStack Query"]
  end
  subgraph Vercel
    S["Static app + rewrites<br/>/api · /socket.io"]
  end
  subgraph Render["Render (Node 22)"]
    A["Express API<br/>auth · items · collections · admin"]
    Q["Job queue<br/>BullMQ or in-process"]
    J["Workers<br/>fetch · OCR · PDF · AI · embed"]
    C["Scheduler<br/>link health · weekly digest"]
    R["Socket.io<br/>live updates"]
  end
  DB[("MongoDB Atlas<br/>+ Vector Search")]
  CL[("Cloudinary<br/>uploads")]
  AI["Gemini or Claude"]
  M["SMTP"]
  W --> S --> A
  A --> Q --> J
  A --- R
  J --> DB
  A --> DB
  C --> DB
  A --> CL
  J --> AI
  C --> M
```

**Save flow:** quick-add / share target → item stored as `pending` → `process` job (SSRF-guarded fetch + Readability, PDF text, OCR, YouTube) → `enrich` job (AI summary/tags/category, local embedding, smart-collection suggestion) → Socket.io tells every open tab.

## Repository layout

```
KeepWise/
├── backend/     Express + TypeScript + Mongoose API
├── frontend/    React + Vite + TypeScript + Tailwind web app (PWA later)
├── docs/        Architecture and database schema
└── docker-compose.yml   Local MongoDB (Atlas Local, vector search) + Redis
```

## Quick start (local)

Requirements: Node.js 20+, Docker (for MongoDB/Redis) — or a MongoDB Atlas connection string.

```bash
# 1. Databases
docker compose up -d

# 2. Install
npm run install:all

# 3. Configure
cp backend/.env.example backend/.env      # then set JWT_ACCESS_SECRET / JWT_REFRESH_SECRET
cp frontend/.env.example frontend/.env

# 4. Run (two terminals)
npm run dev:backend    # http://localhost:4000
npm run dev:frontend   # http://localhost:5173

# Optional: demo account with sample data (demo@keepwise.app / demo12345)
npm --prefix backend run seed
```

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Useful scripts

| Command | What it does |
|---|---|
| `npm test` | Backend API tests (Jest + Supertest, in-memory MongoDB) |
| `npm run lint` | ESLint for backend and frontend |
| `npm run typecheck` | TypeScript checks for both apps |
| `npm run build` | Production builds |

## Background processing

Every save is processed in the background: `pending → processing → ready` (or `failed`, with a **Retry** button). Cards update on their own while this happens.

| Type | What happens |
|---|---|
| Link | Safe fetch → Mozilla Readability: title, description, site, favicon, cover image, author, clean text + sanitised HTML, reading time. Pages that need JavaScript fall back to headless Chrome (Puppeteer). Links that point at PDFs get their text extracted. |
| YouTube | Title, channel, duration and description; the transcript too when captions can be fetched (best effort — YouTube often blocks this). |
| Image | OCR with Tesseract.js (English by default; set `OCR_LANG`, e.g. `eng+hin`). Language data (~10 MB) downloads on first use into `backend/.cache`. |
| PDF | Text and page count via pdf.js (unpdf). |

- **Queue:** BullMQ + Redis when `REDIS_URL` is set (e.g. Upstash `rediss://…`); otherwise an in-process queue, so local development needs no Redis. Up to 3 attempts with exponential backoff; permanent errors (404, blocked address, unreadable file) fail immediately. Items left unfinished by a restart are re-queued automatically.
- **Workers:** run inside the API process by default. In production you can run them separately with `npm --prefix backend run worker` (requires Redis) and `RUN_WORKER_IN_PROCESS=false` on the API.
- **Security (SSRF):** the server only fetches public http(s) hosts on web ports. Loopback, private, link-local and cloud-metadata addresses are refused — checked on the URL, at DNS resolution time (defeating DNS rebinding) and on every redirect. Responses are size- and time-limited, and extracted HTML is sanitised before it is stored.

## AI features

All AI calls go through one service layer (`backend/src/services/ai`), with providers chosen in `.env`.

- **Summaries and tags (Gemini or Claude):** after a save is processed, the model writes a 2–3 sentence summary, picks a category from a fixed list, and suggests 3–6 tags — reusing your existing tags where they fit. Screenshots and photos are read with the model's vision. Output is schema-validated; page text is treated as untrusted data, never as instructions. `AI_PROVIDER=auto` (default) uses **Gemini** (`gemini-flash-latest`, free tier) when `GEMINI_API_KEY` is set, else **Claude** (`claude-opus-5-5`) when `ANTHROPIC_API_KEY` is set; `AI_MODEL` overrides the model. Without either key everything else still works.
- **Reliability and limits:** transient failures retry with exponential backoff; if the provider is still down the item shows *Summary pending* with a *Retry now* button and the server retries within the hour. Each user gets `AI_DAILY_ENRICH_LIMIT` summaries per day (reset at midnight in their own time zone), under a global `AI_GLOBAL_DAILY_LIMIT`; Settings → AI shows *AI used today: X of Y*. Identical content is summarised once (cached by content hash).
- **Embeddings (related items and collection suggestions):** Anthropic has no embeddings API, so this is a separate provider — by default a small open model (`bge-small-en-v1.5`) running in-process with no key or per-call cost, or Voyage AI (`EMBEDDINGS_PROVIDER=voyage`). Run `npm --prefix backend run reembed` after seeding or switching provider.
- **Finding saves:** the top-bar box filters the Library (or the favourites, archive or collection you're on) by words, using the MongoDB text index, alongside the type, tag, read and date filters. There is no separate search page any more; old `/app/search?q=…` links open the Library filtered the same way. Vectors use **Atlas Vector Search** when available (the index is created automatically) and exact in-memory similarity on plain MongoDB.
- **Cost tracking:** every AI call (provider, model, tokens, latency, estimated cost) is logged to `AIUsageLog` with tokens, cost and latency (for the admin dashboard). AI runs as its own background job, so an AI outage never blocks saving.

## Organising your library

- **Pin to top:** a card's ⋯ menu → *Pin to top*. Pinned items lead the Library (and every filtered list they fit), most recently pinned first.
- **Sort:** the filter bar sorts by newest, oldest, title A–Z or shortest read (`GET /api/items?sort=newest|oldest|title|shortest`), with stable paging.
- **Remind me:** a card's ⋯ menu or the item page → *Remind me* (later today, tomorrow, this weekend, next week or any date and time). Due reminders appear in a **Reminders** card at the top of the Library with *Snooze* and *Done* (`GET /api/items/reminders`), as a browser notification while KeepWise is open (if allowed), and as **one email per person** from the scheduler when SMTP is configured.
- **Trash:** deleting moves items (with their highlights and files) to Trash (`/app/trash`) for 30 days, with an *Undo* toast. Restore puts them back where they were; the scheduler empties expired Trash.
- **Collection covers:** each collection shows a mosaic of its newest images (or one picked in *Edit collection*), tinted with its colour.
- **Drag and drop:** drag a card onto a collection in the sidebar to file it there; dragging a selected card moves the whole selection.
- **Save from your browser:** Settings → *Save from your browser* has a **bookmarklet** (drag it to the bookmarks bar) and a **Chrome/Edge/Brave extension** (`frontend/extension/`, packed to `/downloads/keepwise-extension.zip` at build time with the deployment's address: `KEEPWISE_URL`, else Vercel's production domain). Both open a small *Save to KeepWise* window (`/app/clip`) using your normal sign-in, with no tokens; the extension adds right-click *Save page / link / image / selection* and **Alt+Shift+S**.

## Reading, sharing & live updates

- **Reader view** (`/app/items/:id/read`): distraction-free article text (sanitised on the server and again in the browser), adjustable text size, resumes where you stopped, tracks reading time, and marks items read at the end. **Listen** reads the article aloud with the browser's own voices (free, no server): it starts at the paragraph on screen, follows along, and has pause, stop and 0.8×–2× speed.
- **Highlights:** select text → pick a colour or add a note. Stored as text-quote selectors (exact text + surrounding context) so they re-attach after small changes. Highlights are personal, even on shared items.
- **Sharing:** invite by email or link as **editor** or **viewer**; owners change roles and remove members; members can leave. Email invites can only be accepted by that address; re-creating a link revokes the old one. Without SMTP, invite links are shown in the app to copy.
- **Public collections:** owners can publish a read-only page at `/c/<slug>` — titles, links and summaries only, never notes or full text. Signed-in visitors can report a page (reviewed in the admin dashboard).
- **Live updates:** Socket.io pushes "item/collection changed" signals to your other tabs and to collaborators; clients refetch through the normal permission-checked API (no data is sent over the socket). Authenticated by the session cookie; with Redis, a Redis adapter/emitter lets several API instances and the standalone worker share sockets. Polling is only a fallback when disconnected.

## Discover & automate

- **Related items:** the item page lists the nearest saves by meaning (falls back to shared tags without embeddings).
- **Smart collections:** an unfiled item whose closest neighbours mostly live in one collection gets a “Move it to …” suggestion; clusters of related unfiled items are offered as new collections on the Library page. Both are plain vector maths, no extra AI calls.
- **Duplicates:** saving a URL you already have still saves it, but warns you and links to the earlier copy (`GET /api/discover/duplicates`).
- **Resurface:** up to three unread items older than two weeks appear on the Library page each day. *Later* backs off with spaced repetition (3 → 7 → 21 → 60 → 120 days); *Read* and *Don’t show again* retire them.

## Install as an app (PWA)

KeepWise is installable from Chrome, Edge and Android (Settings → App → **Install app**, or the browser menu). Once installed it appears in the system **Share** menu: links, text, screenshots and PDFs shared to it open a one-tap “Save to KeepWise” screen (`/app/share`). The hand-written service worker (`frontend/public/sw.js`) only runs in production builds (set `VITE_ENABLE_SW=true` to try it in dev); it downloads every build file (listed in `asset-manifest.json`, written at build time) and the app shell, so with no connection opening the site or the app goes straight to your offline articles (`/app/offline`); it never caches API responses.

**Offline reading** (`/app/offline`, Settings → Offline reading): each device keeps your newest unread articles (25 / 50 / 100, default 50) in IndexedDB — reader text, item details and highlights; private notes are never stored. Copies update when the app opens, when the connection returns, after new saves finish processing, and every 15 minutes. Offline, the reader opens the stored copy, and reading position, highlights (add / edit / delete) and *Mark as read* are queued, merged and replayed in order when you're back online. Everything is wiped on sign-out, *sign out everywhere*, account deletion, or when a different account signs in on the device. Production builds only (it needs the service worker). Offline copies are **text only**: images, videos, embeds and links are stripped before an article is stored (a link keeps its text), and the *Original* button is hidden while offline.

> iOS/Safari can install KeepWise to the home screen but doesn’t support web share targets.

## Import & export

Settings → **Import** accepts browser bookmark files (.html — folders become collections), Pocket / Instapaper / any CSV with a `url` column, KeepWise JSON backups and plain text with links. Up to 5,000 items per file; links you already have are skipped; imported items keep their original saved date and go through the normal fetch → AI pipeline in the background.

Settings → **Export** downloads everything as JSON (full backup incl. notes, collections and highlights), CSV (formula-safe), a browser bookmarks file, or your highlights as Markdown.

## Privacy & security

Full details and the production checklist (including restricting the **MongoDB Atlas IP access list**) are in [docs/security.md](docs/security.md).

- **Private notes:** toggle “Private” when writing a note (or on its page). The body is encrypted with AES-256-GCM before it reaches the database, never goes to AI or search embeddings, and can’t be added to collections. Set `DATA_ENCRYPTION_KEY` (`openssl rand -base64 32`) — required in production.
- **AI opt-out:** Settings → AI → “Use AI on my library”. Off means nothing is sent to Claude or embedded; you can also delete existing AI summaries and vectors.
- **Your data:** export everything (Settings → Export) or delete your account and all of its data, files and embeddings included (Settings → Privacy).
- **Admins see stats only:** `/api/admin/stats` returns totals, never anyone’s content; every admin request is audit-logged and actions on your account are listed under Settings → Privacy. Grant the role from the server with `npm --prefix backend run make-admin -- email`.
- **Site content without code:** Admin → **Site content** edits the home-page footer (tagline, up to 8 links, copyright line; `{year}` becomes the current year) and an announcement bar shown at the top of every page. Text is plain (never HTML) and links must be `https://`, `mailto:` or a site path like `/privacy`. Every save is versioned, audit-logged and can be restored from History; a stale save is refused instead of overwriting someone else's. Visitors get the change within a minute (`GET /api/site-content`).
- **Ownership checks:** every lookup is scoped to the signed-in account; `backend/tests/security.test.ts` attempts cross-account access on every route.
- **Privacy Policy** at `/privacy` (set `VITE_PRIVACY_CONTACT` for the contact address).

## Authentication design

- Access token (JWT, 15 min) and refresh token (JWT, 30 days) in **httpOnly cookies**; the refresh cookie is scoped to `/api/auth`.
- Refresh tokens **rotate** on every use; only their SHA-256 hash is stored. Replaying an old token revokes the session.
- Passwords hashed with bcrypt (cost 12); login responses are timing-equalised and generic.
- CSRF: state-changing requests must send `X-Requested-With: KeepWise`, which cross-site pages can't do without passing CORS.
- **Forgot password:** "Forgot password?" on the sign-in page emails a reset link (`/reset-password#token=…`). The link works once and expires after 30 minutes. Only its SHA-256 hash is stored. The reply is the same whether or not the email has an account, and each address gets at most one email a minute. A reset signs out every session and sends a "password changed" email. **Production needs SMTP** for this: without it the page tells users to ask an admin (`npm --prefix backend run reset-password -- email`). In development the link is printed to the server log.
- Optional **Google OAuth** (enable by setting `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`).
- Helmet, CORS allow-list, rate limiting, NoSQL-injection sanitising, Zod validation on every input.

## Deploy

**Vercel (web) + Render (API) in ~20 minutes:** follow [docs/deploy.md](docs/deploy.md). In short:

1. MongoDB Atlas M0 cluster → connection string. Cloudinary account → keys.
2. Render → **New → Blueprint** → this repo (`render.yaml`) → fill in `MONGODB_URI`, Cloudinary keys, `GEMINI_API_KEY` (free) or `ANTHROPIC_API_KEY`, and your Vercel URL as `CLIENT_URL` + `SERVER_URL`.
3. Vercel → import repo → **Root Directory `frontend`** → deploy (`frontend/vercel.json` proxies `/api` to Render, so cookies stay first-party).
4. Put the final Vercel URL into Render's `CLIENT_URL` / `SERVER_URL`.
5. Optional, all free: UptimeRobot on `/api/health`, Sentry DSNs for API and web, Cloudinary fetch for external covers — see [docs/deploy.md §6–7](docs/deploy.md).

## Monitoring & performance

- **Health:** `GET /api/health` → `200` with `status` `ok` (or `degraded` if the job queue is down), `db`, `queue` and `uptime`; `503` when MongoDB is down; for UptimeRobot (free, 5-minute checks).
- **Errors:** Sentry on API and web when `SENTRY_DSN` / `VITE_SENTRY_DSN` are set (off and unbundled otherwise). Events are scrubbed: no cookies, headers, bodies, IPs, emails or query strings — only the user id.
- **Lighthouse CI:** every push runs Lighthouse (mobile and desktop) on the landing, login and a public collection page; the build fails below 90 for performance, accessibility, best practices or SEO.
- **Library at scale:** grid and list views are virtualised (only visible rows are in the DOM), keep their scroll position, support arrow/Home/End/Page keys and load more pages as you near the end. Saves, deletes, moves, tag edits and read/favourite toggles apply instantly and roll back with a toast if the server refuses. Hovering or focusing a card prefetches its detail page.
- **Images:** sized `srcset` 1x/2x, lazy, async-decoded, fixed aspect ratio with a placeholder. Uploads are served through Cloudinary `f_auto,q_auto`; external covers optionally too (`VITE_CLOUDINARY_FETCH`), otherwise as-is with a fallback.

## Docker

```bash
docker compose up -d                                # just MongoDB (Atlas Local) + Redis for development
docker compose --profile full up -d --build         # whole stack → http://localhost:8080
```

The full profile builds `backend/Dockerfile` (API + workers) and `frontend/Dockerfile` (nginx serving the app and proxying `/api`), reading secrets from `backend/.env`.

## CI

`.github/workflows/ci.yml` runs on every push / PR: backend lint, type check, **Jest + Supertest suite** (in-memory MongoDB) and build; frontend lint, type check, unit tests and build; then Lighthouse CI (mobile + desktop, ≥ 90 on every category).

## Design

"Paper & Ink" theme — calm and reading-focused. Background `#FAF7F2`, ink `#1F1D1A`, accent burnt orange `#C2410C`; Fraunces for headings, Inter for body. Light and dark modes, responsive from phones to wide monitors (iOS safe areas, touch-sized controls).

## Roadmap

- [x] **Phase 1** — Setup, auth (register/login/refresh/logout, Google OAuth), base layout, theme system
- [x] **Phase 2** — Items CRUD, collections, tags, quick-add, item list + detail
- [x] **Phase 3** — Background jobs: scraping, OCR, PDF text, YouTube transcripts
- [x] **Phase 4** — AI layer: tags, summaries, categories, embeddings (a separate search page was later removed)
- [x] **Phase 5** — Reader view, highlights, sharing + roles, public collections, live updates
- [x] **Phase 6** — Smart collections, duplicates, resurface (Ask My Library was later removed: KeepWise is for saving, not chatting; `/app/ask` redirects to the Library)
- [x] **Phase 7** — PWA share target, import/export
- [x] **Phase 8** — Privacy & security: ownership audit (IDOR), encrypted private notes, AI opt-out, full account deletion, admin access audit log, Atlas network access, Privacy Policy page
- [x] **Phase 9** — Admin dashboard (stats only), link health, weekly digest
- [x] **Phase 10** — Tests, Docker, CI, deployment, full README with architecture diagram

Database schema: [docs/schema.md](docs/schema.md)
