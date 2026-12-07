# Keep-Wise

**KeepWise** is an AI-powered "save everything" app — links, notes, screenshots, PDFs and YouTube videos — that organises itself and lets you search by meaning, chat with your library, and share collections.

Built with the MERN stack (MongoDB, Express, React, Node) in TypeScript.

> Status: **All 10 phases complete.** Deploy guide: [docs/deploy.md](docs/deploy.md) (Vercel + Render).

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    W["Web app / PWA<br/>React · Vite · TanStack Query"]
    X["Chrome extension<br/>MV3"]
  end
  subgraph Vercel
    S["Static app + rewrites<br/>/api · /socket.io"]
  end
  subgraph Render["Render (Node 22)"]
    A["Express API<br/>auth · items · search · chat · admin"]
    Q["Job queue<br/>BullMQ or in-process"]
    J["Workers<br/>fetch · OCR · PDF · AI · embed"]
    C["Scheduler<br/>link health · weekly digest"]
    R["Socket.io<br/>live updates"]
  end
  DB[("MongoDB Atlas<br/>+ Vector Search")]
  CL[("Cloudinary<br/>uploads")]
  AI["Anthropic Claude"]
  M["SMTP"]
  W --> S --> A
  X --> S
  A --> Q --> J
  A --- R
  J --> DB
  A --> DB
  C --> DB
  A --> CL
  J --> AI
  A -->|Ask My Library| AI
  C --> M
```

**Save flow:** quick-add / extension / share target → item stored as `pending` → `process` job (SSRF-guarded fetch + Readability, PDF text, OCR, YouTube) → `enrich` job (Claude summary/tags/category, local embedding, rules, smart-collection suggestion) → Socket.io tells every open tab.

## Repository layout

```
KeepWise/
├── backend/     Express + TypeScript + Mongoose API
├── frontend/    React + Vite + TypeScript + Tailwind web app (PWA later)
├── extension/   Chrome extension (Manifest V3, React + Vite)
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

- **Claude (`claude-opus-5-5` by default, `AI_MODEL` to change):** after a save is processed, Claude writes a 2–3 sentence summary, picks a category from a fixed list, and suggests 3–6 tags — reusing your existing tags where they fit. Screenshots and photos are read with Claude's vision. Output is schema-validated (structured outputs); page text is treated as untrusted data, never as instructions. A server-side fallback re-runs declined requests on another Claude model. Set `ANTHROPIC_API_KEY` to enable; without it everything else still works.
- **Embeddings (search by meaning):** Anthropic has no embeddings API, so this is a separate provider — by default a small open model (`bge-small-en-v1.5`) running in-process with no key or per-call cost, or Voyage AI (`EMBEDDINGS_PROVIDER=voyage`). Run `npm --prefix backend run reembed` after seeding or switching provider.
- **Search:** the top-bar search combines keyword matching (MongoDB text index) and meaning (vectors) with reciprocal-rank fusion. Phrases like *"from last week"* or *"past 3 days"* become date filters. Uses **Atlas Vector Search** when available (the index is created automatically) and exact in-memory similarity on plain MongoDB.
- **Cost tracking:** every Claude/Voyage call is logged to `AIUsageLog` with tokens, cost and latency (for the admin dashboard). AI runs as its own background job, so an AI outage never blocks saving.

## Reading, sharing & live updates

- **Reader view** (`/app/items/:id/read`): distraction-free article text (sanitised on the server and again in the browser), adjustable text size, resumes where you stopped, tracks reading time, and marks items read at the end.
- **Highlights:** select text → pick a colour or add a note. Stored as text-quote selectors (exact text + surrounding context) so they re-attach after small changes. Highlights are personal, even on shared items.
- **Sharing:** invite by email or link as **editor** or **viewer**; owners change roles and remove members; members can leave. Email invites can only be accepted by that address; re-creating a link revokes the old one. Without SMTP, invite links are shown in the app to copy.
- **Public collections:** owners can publish a read-only page at `/c/<slug>` — titles, links and summaries only, never notes or full text. Signed-in visitors can report a page (reviewed in the admin dashboard).
- **Live updates:** Socket.io pushes "item/collection changed" signals to your other tabs and to collaborators; clients refetch through the normal permission-checked API (no data is sent over the socket). Authenticated by the session cookie; with Redis, a Redis adapter/emitter lets several API instances and the standalone worker share sockets. Polling is only a fallback when disconnected.

## Ask, discover & automate

- **Ask My Library** (`/app/ask`, `POST /api/chat`): hybrid search picks your most relevant saves, then Claude answers using *only* those items, passed as documents with the Citations API enabled. Every claim links back to the item (and exact passage) it came from; if your library doesn’t cover the question, it says so instead of guessing. Needs `ANTHROPIC_API_KEY`.
- **Related items:** the item page lists the nearest saves by meaning (falls back to shared tags without embeddings).
- **Smart collections:** an unfiled item whose closest neighbours mostly live in one collection gets a “Move it to …” suggestion; clusters of related unfiled items are offered as new collections on the Library page. Both are plain vector maths, no extra Claude calls.
- **Duplicates:** saving a URL you already have still saves it, but warns you and links to the earlier copy (`GET /api/discover/duplicates`).
- **Resurface:** up to three unread items older than two weeks appear on the Library page each day. *Later* backs off with spaced repetition (3 → 7 → 21 → 60 → 120 days); *Read* and *Don’t show again* retire them.
- **Daily highlight review** (`/app/review`, `GET /api/review/today`): five of your highlights a day, at most two per article. *Remember* spaces a highlight out (3 → 7 → 21 → 60 → 120 days, the same schedule as Resurface), *Again* brings it back tomorrow, *Retire* stops it. Keeps a daily streak in your time zone, links each card to the exact passage in the reader, and adds a few due highlights to the weekly digest.
- **Rules engine** (`/app/rules`): “when domain contains github.com → tag *code*, move to *Dev*”. Conditions on URL, domain, title, text, type, category or tag (contains / is / starts / ends / regex; all or any); actions add a tag, move, favourite or archive. Rules run after AI enrichment, so they can use Claude’s category and tags, and *Test on my library* previews matches before saving.

## Browser extension

```bash
npm --prefix extension install
npm --prefix extension run build      # or: run dev (rebuilds on change)
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick `extension/dist`.

- **Toolbar popup** (Alt+Shift+K): edit the title, pick a collection, add tags and a note; warns if you already saved the page. Highlight text first to save it as a quote.
- **Quick save** (Alt+Shift+S) and **right-click** → save page / link / image / selected text. The toolbar badge shows ✓, `2×` (already saved) or `!`.
- **Login:** the extension reuses your KeepWise session cookies (it has host permission for your KeepWise address), so there is no separate sign-in and it stores no tokens. Defaults to `http://localhost:5173`; change it on the extension’s Settings page (Chrome asks for permission to reach the new address once).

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
2. Render → **New → Blueprint** → this repo (`render.yaml`) → fill in `MONGODB_URI`, Cloudinary keys, `ANTHROPIC_API_KEY`, and your Vercel URL as `CLIENT_URL` + `SERVER_URL`.
3. Vercel → import repo → **Root Directory `frontend`** → deploy (`frontend/vercel.json` proxies `/api` to Render, so cookies stay first-party).
4. Put the final Vercel URL into Render's `CLIENT_URL` / `SERVER_URL`.

## Docker

```bash
docker compose up -d                                # just MongoDB (Atlas Local) + Redis for development
docker compose --profile full up -d --build         # whole stack → http://localhost:8080
```

The full profile builds `backend/Dockerfile` (API + workers) and `frontend/Dockerfile` (nginx serving the app and proxying `/api`), reading secrets from `backend/.env`.

## CI

`.github/workflows/ci.yml` runs on every push / PR: backend lint, type check, **Jest + Supertest suite** (in-memory MongoDB) and build; frontend lint + build; extension lint + build (uploaded as an artifact).

## Design

"Paper & Ink" theme — calm and reading-focused. Background `#FAF7F2`, ink `#1F1D1A`, accent burnt orange `#C2410C`; Fraunces for headings, Inter for body. Light and dark modes, responsive from phones to wide monitors (iOS safe areas, touch-sized controls).

## Roadmap

- [x] **Phase 1** — Setup, auth (register/login/refresh/logout, Google OAuth), base layout, theme system
- [x] **Phase 2** — Items CRUD, collections, tags, quick-add, item list + detail
- [x] **Phase 3** — Background jobs: scraping, OCR, PDF text, YouTube transcripts
- [x] **Phase 4** — AI layer: tags, summaries, categories, embeddings, semantic search
- [x] **Phase 5** — Reader view, highlights, sharing + roles, public collections, live updates
- [x] **Phase 6** — Ask My Library (RAG), smart collections, duplicates, resurface, rules engine
- [x] **Phase 7** — Chrome extension, PWA share target, import/export
- [x] **Phase 8** — Privacy & security: ownership audit (IDOR), encrypted private notes, AI opt-out, full account deletion, admin access audit log, Atlas network access, Privacy Policy page
- [x] **Phase 9** — Admin (stats only) + insights dashboards, link health, weekly digest
- [x] **Phase 10** — Tests, Docker, CI, deployment, full README with architecture diagram

Database schema: [docs/schema.md](docs/schema.md)
