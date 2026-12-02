# KeepWise security & privacy guide

How KeepWise protects user data, and the steps operators must take when deploying it.

## Summary of protections

| Area | What KeepWise does |
| --- | --- |
| Passwords | bcrypt (cost 12) via `bcryptjs`; Google sign-in as an alternative. Passwords are never logged or returned. |
| Sessions | Short-lived JWT access cookie + rotating refresh cookie (httpOnly, `Secure` in production, refresh cookie scoped to `/api/auth`). Reusing an old refresh token revokes the whole session family. |
| CSRF | State-changing requests need the `X-Requested-With: KeepWise` header, which browsers only allow cross-origin after a CORS preflight that only trusted origins pass. |
| Ownership (IDOR) | Every item / collection / highlight / rule lookup is scoped to the signed-in user or checked against their collection role (`loadItem`, `requireCollectionRole`). Others get `404`, so existence isn't leaked. `tests/security.test.ts` tries 20+ cross-account requests on every run. |
| Private notes | Note body and personal note are encrypted with AES-256-GCM before they reach MongoDB, bound to the item id (copying ciphertext between records fails). Private notes are owner-only, can't join collections or have highlights, and never go to AI or embeddings. The title stays plaintext so it can be listed and searched. |
| AI consent | Per-account “Use AI on my library” switch. When off, nothing is sent to Claude or embedded (search is keyword-only). Users can also wipe existing summaries and embeddings. |
| Admin access | Admins get **aggregate statistics only** (`GET /api/admin/stats`) — no endpoint returns another user's content, names or emails. Every request to `/api/admin/*` (including refused ones) is written to the `AuditLog`; actions affecting an account are shown to that user under Settings → Privacy. The admin role can only be granted from the server (`npm run make-admin`). |
| Account deletion | `DELETE /api/users/me` (password, or typing DELETE for Google-only accounts) removes items, embeddings, encrypted notes, uploaded files, highlights, owned collections, rules, tags, sessions and activity. AI usage records are anonymised. |
| Export | JSON / CSV / bookmarks / Markdown export of everything the user owns, including decrypted private notes. |
| Network fetches | Saving a link fetches it server-side through an SSRF guard (private/loopback/link-local addresses blocked, redirects re-checked). |
| Uploads | Type checked by magic bytes, size-limited, stored under random keys; local keys are validated so they can't escape the upload directory. |
| Headers & limits | `helmet` security headers, rate limits on auth, chat and import, request body limits. |

## Required production settings

```bash
NODE_ENV=production
DATA_ENCRYPTION_KEY=$(openssl rand -base64 32)   # the server refuses to start without it
JWT_ACCESS_SECRET=...                            # long, random, different from the refresh secret
JWT_REFRESH_SECRET=...
CLIENT_URL=https://app.your-domain
SERVER_URL=https://api.your-domain
MONGODB_URI=mongodb+srv://...                    # TLS
```

**Back up `DATA_ENCRYPTION_KEY` somewhere safe** (a secrets manager). If it's lost or changed, private notes can't be decrypted. Don't commit it.

At startup the API logs `[security]` warnings for things it can detect (non-TLS database, insecure cookies, http URLs, localhost CORS origins in production, and a reminder to check the Atlas access list).

## MongoDB Atlas: restrict network access (IP access list)

Atlas rejects connections from any address that isn't on the project's IP access list. Keep that list as small as possible — **never leave `0.0.0.0/0` (anywhere) in production**.

1. In Atlas, open your project → **Security → Network Access** → **IP Access List**.
2. Delete any `0.0.0.0/0` entry (sometimes added during setup as “Allow access from anywhere”).
3. Click **Add IP Address** and add only:
   - the **outbound IPs of your API and worker servers** (your host's docs list them — e.g. a static outbound IP add-on, NAT gateway IP, or fixed server IP);
   - optionally your own IP for administration, with a comment and the “Temporary” expiry toggle.
4. If your host has no stable outbound IP, prefer **private networking** over opening the list: Atlas **Private Endpoint** (AWS PrivateLink / Azure Private Link / GCP Private Service Connect) or **VPC peering**, then remove public entries.
5. Under **Database Access**, give the app user only the **readWrite** role on the KeepWise database (not `atlasAdmin`), with a long random password.
6. Leave TLS on (it's mandatory on Atlas; `mongodb+srv://` URIs use it).
7. Turn on **Atlas backups** with a retention period you're comfortable with, and mention it in your privacy policy (deleted data can live in backups until they expire).

Verify: from a machine that isn't on the list, `mongosh "<your URI>"` should time out.

## Making someone an admin

```bash
npm --prefix backend run make-admin -- person@example.com          # grant
npm --prefix backend run make-admin -- person@example.com --revoke # remove
```

Both are recorded in the audit log and shown to that person in Settings → Privacy.

## Privacy policy

The app ships a plain-language policy at `/privacy` describing exactly what this codebase does. Set `VITE_PRIVACY_CONTACT` (frontend build env) to the address people should write to, and review the policy against your own legal requirements (GDPR, CCPA, etc.) before launch.
