# Keep-Wise

**KeepWise** is an AI-powered "save everything" app — links, notes, screenshots, PDFs and YouTube videos — that organises itself and lets you search by meaning, chat with your library, and share collections.

Built with the MERN stack (MongoDB, Express, React, Node) in TypeScript.

> Status: **Phase 3 complete** — background processing: article extraction, OCR, PDF text and YouTube details. See [Roadmap](#roadmap).

## Repository layout

```
KeepWise/
├── backend/     Express + TypeScript + Mongoose API
├── frontend/    React + Vite + TypeScript + Tailwind web app (PWA later)
├── extension/   Chrome extension (Manifest V3) — Phase 7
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

## Authentication design

- Access token (JWT, 15 min) and refresh token (JWT, 30 days) in **httpOnly cookies**; the refresh cookie is scoped to `/api/auth`.
- Refresh tokens **rotate** on every use; only their SHA-256 hash is stored. Replaying an old token revokes the session.
- Passwords hashed with bcrypt (cost 12); login responses are timing-equalised and generic.
- CSRF: state-changing requests must send `X-Requested-With: KeepWise`, which cross-site pages can't do without passing CORS.
- Optional **Google OAuth** (enable by setting `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`).
- Helmet, CORS allow-list, rate limiting, NoSQL-injection sanitising, Zod validation on every input.

### Cross-domain deployment note

When the frontend (Vercel) and API (Render/Railway) are on different sites, set on the backend:
`COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`, `TRUST_PROXY=1`, and `CLIENT_URL=<your vercel URL>`; set `VITE_API_URL` on the frontend.

## Design

"Paper & Ink" theme — calm and reading-focused. Background `#FAF7F2`, ink `#1F1D1A`, accent burnt orange `#C2410C`; Fraunces for headings, Inter for body. Light and dark modes, responsive from phones to wide monitors (iOS safe areas, touch-sized controls).

## Roadmap

- [x] **Phase 1** — Setup, auth (register/login/refresh/logout, Google OAuth), base layout, theme system
- [x] **Phase 2** — Items CRUD, collections, tags, quick-add, item list + detail
- [x] **Phase 3** — Background jobs: scraping, OCR, PDF text, YouTube transcripts
- [ ] Phase 4 — AI layer: tags, summaries, categories, embeddings, semantic search
- [ ] Phase 5 — Reader view, highlights, sharing + roles, public collections, live updates
- [ ] Phase 6 — Ask My Library (RAG), smart collections, duplicates, resurface, rules engine
- [ ] Phase 7 — Chrome extension, PWA share target, import/export
- [ ] Phase 8 — Admin + insights dashboards, link health, weekly digest
- [ ] Phase 9 — Tests, security pass, Docker, CI, deployment, full README with architecture diagram

Database schema: [docs/schema.md](docs/schema.md)
