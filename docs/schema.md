# KeepWise database schema

MongoDB (Atlas) via Mongoose. Every user-owned collection is indexed with `userId` first so queries stay scoped and fast. Models are added in the phase that first needs them; ✅ marks models that exist in code.

| Model | Key fields | Indexes |
|---|---|---|
| **User** ✅ | name, email, passwordHash (hidden), googleId, avatarUrl, role `user\|admin`, isDisabled, emailVerified, preferences {theme, digestEnabled, digestDay, resurfaceEnabled, aiEnabled, timezone}, lastLoginAt | email (unique), googleId (unique, sparse), role, createdAt |
| **Session** ✅ | userId, tokenHash (SHA-256 of current refresh JWT), expiresAt, revokedAt, userAgent, ip, lastUsedAt | userId, TTL on expiresAt |
| **Item** ✅ | userId, collectionId, type `link\|note\|image\|pdf\|youtube`, url, normalizedUrl, title, description, content, contentHtml, note, isPrivate, secret (AES-256-GCM encrypted note body, hidden), summary, tags[], category, embedding[] (hidden), contentHash, status `pending\|processing\|ready\|failed`, meta {siteName, favicon, coverImage, author, readingTimeMin, youtube…}, file {url, publicId, mime, size}, isRead, readAt, isFavourite, isArchived, readingProgress, timeSpentSec, linkHealth {status, httpStatus, lastCheckedAt, failCount}, highlightCount, aiSuggestion {collectionId, confidence}, resurface {nextAt, timesShown}, source | (userId, createdAt↓), (userId, collectionId, createdAt↓), (userId, tags), (userId, isArchived, isRead), (userId, normalizedUrl), weighted text index (title, tags, summary, note, content), Atlas Vector Search index on `embedding` filtered by userId / collectionId / type |
| **Collection** ✅ | name, description, emoji, color, ownerId, members [{userId, role `owner\|editor\|viewer`}], invites [{email, role, tokenHash, expiresAt}], inviteLink {tokenHash, role, enabled}, isPublic, slug, itemCount | members.userId, ownerId, slug (unique, sparse) |
| **Tag** ✅ | userId, name, color, isAI (item counts are computed from items so they never drift) | (userId, name) unique |
| **Rule** ✅ | userId, name, enabled, priority, match `all\|any`, conditions [{field, operator, value}], actions [{type `addTag|moveToCollection|favourite|archive`, value}], timesApplied, lastAppliedAt | (userId, enabled, priority) |
| **Highlight** ✅ | userId, itemId, text, note, color, selector {exact, prefix, suffix, start, end} | (itemId, createdAt), (userId, createdAt) |
| **ActivityLog** ✅ | userId, action, entityType, entityId, collectionId, meta | (userId, createdAt↓), (collectionId, createdAt↓), TTL 180 days |
| **AIUsageLog** ✅ | userId, feature, provider, model, inputTokens, outputTokens, costUsd, latencyMs, success | createdAt, (userId, createdAt), (feature, createdAt) |
| **AuditLog** ✅ | actorId, actorRole `user|admin|system`, action, targetUserId, method, path, status, ip, userAgent, meta | (targetUserId, createdAt↓), (actorId, createdAt↓), TTL 400 days |
| **Report** ✅ | collectionId, reporterId, reason, status | (status, createdAt) |
| **ChatThread** | userId, title, messages [{role, content, citations[itemId]}] | (userId, updatedAt↓) |

## Design notes

- **Highlights** live in their own collection (not embedded in Item) so they can be paged and queried across items; Item keeps `highlightCount`.
- **Refresh tokens** are never stored raw — only a hash. Each refresh rotates the token; replaying an old one revokes the session.
- **Embeddings** are `select: false` so list queries never ship large vectors to the client.
