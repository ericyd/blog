# Blog Posting Service — Plan

**Status:** Implementation in progress — M0–M3, M5, and most of M6 are implemented locally  
**Last updated:** 2026-12-03  
> **Update:** The deployment architecture changed to a single `blog2` Worker serving the static blog at `/` and the posting PWA/API under `/functions/post`. See [`README.md`](README.md) and [`posting-service/README.md`](posting-service/README.md) for the current setup. The separate Pages/Worker plan below is retained as historical design context.

**Goal:** A tiny Cloudflare Worker that lets one person publish long-form and micro posts from a phone, with no repeated login and as little auth machinery as possible.  
**Repository:** `github.com/ericyd/blog` (GitHub). Cloudflare Pages builds from GitHub on push. There is **no CI** and no Cloudflare API token in the Worker.

**Human gates still outstanding:** create the new Pages project (M4), deploy the Worker, set Cloudflare/GitHub secrets, and run the live phone acceptance (M7). No Cloudflare commands have been run yet; the local machine has both personal and professional Cloudflare accounts, so account confirmation is required first.

---

## 1. TL;DR

Build a small Worker at `post.blog.ericyd.com`:

1. The phone sends `POST /api/posts` with `Authorization: Bearer <token>`.
2. The Worker validates the token, generates Hugo frontmatter, and commits one Markdown file to `ericyd/blog` through the GitHub Contents API.
3. Cloudflare Pages is connected to the GitHub repo and builds `public/` on every push to `main`.
4. The phone gets back the GitHub commit URL and a "build triggered" response.

The Worker does **not** run Hugo, run `git`, hold an SSH key, or call Cloudflare. GitHub is the source of truth; Cloudflare Pages is the build runner. The Worker's only outbound credential is a GitHub token scoped to this one repository.

**Auth recommendation:** a single 256-bit random bearer token, stored only as a SHA-256 hash in a Worker secret. The raw token lives on the phone (PWA `localStorage` and/or an iOS Shortcut). No database, no session table, no login screen after initial setup.

**No CI:** there are no GitHub Actions workflows and no test pipeline. Cloudflare Pages builds on push; local typecheck and a manual `curl`/phone smoke test are the only checks. This is deliberate for a one-user blog.

---

## 2. Requirements and constraints

### Hard requirements

1. Exactly one user. No signup, no password reset, no multi-user UI.
2. Publishing must result in: Hugo build, source committed to GitHub, Cloudflare Pages deployment.
3. No repeated login. Posting from the phone should be a few taps.
4. Extremely low volume: roughly one request per day or less.

### Practical constraints discovered in the repo

- The blog is a Hugo site at `blog.ericyd.com`.
- Local Hugo is `v0.121.1` extended. The site uses `enableGitInfo = true`, so the build needs full git history.
- Long posts live flat in `content/`, e.g. `content/2020-12-04-a-poor-persons-js-profiler.md`.
- Micro posts live in `content/micro/`, e.g. `content/micro/2025-03-07-sustained-maximal-joy.md`, with `slug: <epoch-ms>`; their URLs are `/micro/<epoch-ms>/`.
- The existing Cloudflare Pages project is **Direct Upload**. It cannot be converted to Git integration in place. A new Pages project connected to `ericyd/blog` is required; the `blog.ericyd.com` custom domain can be moved after verification.
- Cloudflare Pages performs a **shallow clone**. The build command must run `git fetch --unshallow` (guarded) before `hugo` so `.GitInfo` and last-modified dates are correct.
- Cloudflare Pages installs the Hugo version named by `HUGO_VERSION`; it uses the extended build.

### Non-goals for v1

- Editing/deleting published posts from the phone (use GitHub's web UI, or add later).
- Image uploads or an asset pipeline.
- Scheduled publishing. Hugo skips future-dated content and Pages only rebuilds on push; doing this properly needs a cron rebuild.
- Multiple users, roles, comments, analytics.
- Preview deployments for drafts.
- Search/listing APIs.
- CI, automated test suites, or a build/deploy workflow.

---

## 3. Key architectural finding: the Worker cannot run Hugo or git

Cloudflare Workers run JavaScript/Wasm in V8 isolates. There is no filesystem, no subprocess API, and no way to execute native binaries such as `hugo` or `git`. Node compatibility mode does not change that. Cloudflare Containers could run a container with those binaries, but for one request per day that adds cold starts, cost, and a much larger attack surface for no benefit.

So the literal pipeline "Worker runs Hugo → Worker runs git push → Worker runs wrangler deploy" is the wrong shape. The simpler pipeline is:

```
phone ──HTTPS──> Worker ──GitHub API──> GitHub repo (ericyd/blog)
                                           │
                                           └── push ──> Cloudflare Pages
                                                          ├─ git fetch --unshallow
                                                          ├─ hugo --minify
                                                          └─ deploy public/
```

This satisfies the intent of requirement 2:

- **Hugo build:** runs in Cloudflare Pages' build image.
- **Git push:** the Worker creates a real commit through the GitHub Contents API. No SSH key, no git binary.
- **Cloudflare deploy:** Pages builds and deploys the freshly built `public/` directory on push.

It also removes Cloudflare credentials from the request-serving Worker entirely. The Worker only needs a GitHub token.

### Why Pages Git integration rather than CI + Direct Upload

| Approach | Pros | Cons | Verdict |
|---|---|---|---|
| **GitHub API commit → Cloudflare Pages Git integration** | No Cloudflare API token anywhere in the deploy path; no CI to maintain; Pages handles the build; preview deployments available | Build command/Hugo version live in the Cloudflare dashboard; a new Pages project is required because the existing one is Direct Upload | **Recommended** |
| GitHub API commit → GitHub Actions build/deploy | Build config lives in the repo; full control | Adds CI credentials, a workflow, and a second deploy path; unnecessary for a one-user blog | No |
| GitHub API commit → Pages Direct Upload via CI | Works with the existing project | Requires a Cloudflare API token in CI; Pages tokens are account-scoped, not project-scoped; more moving parts | No |
| Phone talks to GitHub API directly (no Worker) | No server | The phone must hold a repo-write GitHub token; no validation or frontmatter generation; worse UX | No |
| Cloudflare Container runs Hugo/git/wrangler | Literally runs the commands inside Cloudflare | Cold starts, image maintenance, cost, credentials in container | No |

---

## 4. Proposed architecture

### Components

- **`posting-service/`** — new Worker package in this repo.
  - `POST /api/posts` — authenticated create endpoint.
  - `GET /api/health` — unauthenticated liveness.
  - `GET /api/auth/check` — authenticated token check for the PWA.
  - Static PWA composer served from the same Worker.
- **Worker secrets**
  - `POSTING_TOKEN_SHA256` — hash of the phone's posting token.
  - `POSTING_TOKEN_SHA256_PREVIOUS` — optional, for rotation overlap.
  - `GITHUB_TOKEN` — fine-grained GitHub PAT scoped to `ericyd/blog` (see §7).
- **Worker vars**
  - `GITHUB_REPO=ericyd/blog`
  - `GITHUB_BRANCH=main`
  - `BLOG_TIMEZONE=America/Chicago`
  - `COMMIT_AUTHOR_NAME`, `COMMIT_AUTHOR_EMAIL`
- **Cloudflare Pages build settings** — build command with a guarded unshallow, output directory `public`, `HUGO_VERSION=0.121.1`. No Cloudflare API token in the Worker or the repo.
- **Phone client** — installable PWA plus an optional iOS Shortcut for share-sheet micro posts.

### Request flow

1. Phone sends JSON to `https://post.blog.ericyd.com/api/posts` with a bearer token.
2. Worker checks the token hash, validates the payload, and generates the Markdown file.
3. Worker calls GitHub `PUT /repos/ericyd/blog/contents/<path>` with base64 content and a commit message.
4. GitHub stores the commit on `main`; the push triggers a Cloudflare Pages build.
5. Pages restores full history, runs Hugo, and deploys `public/`.
6. The Worker returns `201` with the GitHub commit URL and the expected public URL.

The response is returned as soon as the commit exists. The build/deploy continues asynchronously. This avoids holding a phone request open for a minute and makes retries predictable.

### Why this fits the low-volume requirement

- No always-on server, no database connection pool, no migrations.
- Workers free tier is more than enough for one request per day.
- No state to back up; git history is the content backup.
- Cold starts are negligible for a single GitHub API call.
- If the Worker is down, the site is unaffected and posting can still be done via GitHub's web UI.
- There is no CI and no Cloudflare credential in the deploy path, so there is very little to maintain or leak.

---

## 5. Authentication

### 5.1 Threat model

What we need to protect:

- **Unauthorized posting** — someone defacing the blog or using the Worker's GitHub credential.
- **Credential theft** — a token leaking from the phone, logs, URLs, or the repo.
- **Blast radius** — a leaked Worker credential should not give access to Eric's whole GitHub account or other repositories.
- **Accidental duplication** — a retried request creating two posts.

What we do **not** need:

- Anonymous signup abuse (no signup).
- Password reset flows (no user passwords).
- Multi-tenant authorization.
- High request volume or credential stuffing at scale.

### 5.2 Recommendation: a single random bearer token

Use a **single, high-entropy bearer token**:

- Format: `bp_` + 32 random bytes encoded as base64url (about 46 characters). The prefix makes it recognizable in a password manager and secret scanners.
- Generate it once with `posting-service/scripts/hash-token.mjs`. Print the raw token once, and write only its SHA-256 hash to the Worker secret:
  - `POSTING_TOKEN_SHA256=<64 hex chars>`
- The phone stores the raw token in the PWA's `localStorage` and/or an iOS Shortcut.
- Every API request sends `Authorization: Bearer <token>` over HTTPS. The Worker hashes the presented token and compares it to the stored hash in constant time.
- Support `POSTING_TOKEN_SHA256_PREVIOUS` during rotation so the old and new tokens both work briefly.
- No cookies, no sessions, no login endpoint, no database.

This meets all four requirements with the least code and the fewest moving parts. The token only grants the ability to call the posting API; it cannot read other data, change account settings, or access GitHub directly.

### 5.3 Alternatives considered

| Option | Why not for v1 |
|---|---|
| Password + long-lived session cookie | Needs a KDF, CSRF handling, cookie signing, and a login UI; the Shortcut still needs a bearer token. |
| HMAC-signed requests | The client must sign; awkward in iOS Shortcuts; TLS already protects transit. |
| TOTP | Entering a code every time violates "no login every time." |
| Passkeys / WebAuthn | Browser-only; needs KV/D1 for credential and challenge state; future upgrade. |
| Cloudflare Access | Good managed alternative, but more dashboard setup and occasional session expiry. A service token is still a bearer secret on the phone. |
| D1/KV-backed sessions | Revocable sessions and audit logs are not needed for one user. |

### 5.4 Operational rules for the token

- Never log the `Authorization` header or request body.
- Never accept the token in a query parameter.
- Reject missing/malformed `Authorization` headers with `401` and `WWW-Authenticate: Bearer`.
- Compare SHA-256 hex strings in constant time; do not use `===` on the raw token.
- Allow exactly one active token plus one previous token during rotation.
- Store the raw token in a password manager (for recovery/rotation), not in the repo.
- Treat the phone as a credential: device passcode enabled, PWA/Shortcut not shared.
- Rotate the token if the phone is lost, the Shortcut is shared accidentally, or the secret is exposed.
- Rotate the GitHub token on a schedule (e.g. 90 days) and immediately if exposed.

### 5.5 Why this is proportionate despite being "just a bearer token"

- 256 bits of entropy makes online guessing infeasible.
- TLS protects the token in transit.
- The token is sent in a header, never in a URL or query string.
- The PWA is served from a separate origin (`post.blog.ericyd.com`), not from the blog itself, so blog XSS cannot read its `localStorage`.
- The composer renders no third-party scripts and no untrusted HTML.
- Rotation is one secret update plus one phone update.
- The GitHub token is scoped to one repo, so the worst case is blog defacement.

### 5.6 When to add storage

Do not add a database for v1. Revisit if:

- You want multiple devices with individually revocable tokens → **KV**.
- You want an audit trail or per-post records → **D1**.
- You need strict idempotency or rate limiting across Worker isolates → **D1** or **Durable Objects**.
- You want passkeys → **D1/KV** for credential IDs and challenges.
- You want image uploads → **R2** for the images, not for auth state.

---

## 6. API design

### 6.1 Routes

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | No | Liveness; returns `{ "ok": true }` only. |
| `GET` | `/api/auth/check` | Yes | `204` if the token is valid; used by the PWA on startup. |
| `POST` | `/api/posts` | Yes | Create a post or micro post. |
| `GET` | `/` and static paths | No | PWA composer shell. |
| `*` | `/api/*` | — | JSON `404`/`405`; never serve the SPA for API paths. |

### 6.2 `POST /api/posts` request

Headers:

```http
Authorization: Bearer bp_...
Content-Type: application/json
```

Long post:

```json
{
  "type": "post",
  "title": "My new post",
  "body": "# Hello\n\nWorld",
  "slug": "my-new-post",
  "description": "A short description",
  "tags": ["meta", "hugo"],
  "draft": false
}
```

Micro post:

```json
{
  "type": "micro",
  "body": "Sustained, maximal joy.",
  "slug": "1763924000000",
  "date": "2026-11-23T14:33:54-06:00"
}
```

Field rules:

- `type`: required, `"post"` or `"micro"`.
- `body`: required, 1–200,000 characters for posts, 1–10,000 for micros. Enforce a 256 KB request-body hard cap as well.
- `title`: required for posts, 1–200 characters, no newlines. Must be absent for micros.
- `slug`: optional for posts; if omitted, slugify the title. For micros, optional; default is the current epoch milliseconds. Must be URL-safe and unique enough to avoid collisions.
- `date`: optional ISO 8601; default is now in `BLOG_TIMEZONE`. Reject dates more than a few minutes in the future in v1: Hugo would skip the post and there is no scheduled rebuild.
- `description`: optional for posts, max 300 characters. Must be absent for micros.
- `tags`: optional for posts, max 10, each max 40 characters. Must be absent for micros.
- `draft`: optional boolean, default `false`.
- `dryRun`: optional boolean; generate and return the Markdown without committing.
- Unknown fields: reject (strict schema) so typos do not silently produce wrong content. Use a discriminated union so post-only fields are rejected for micros.

### 6.3 Content mapping

Long post:

- Path: `content/YYYY-MM-DD-<slug>.md`
- Frontmatter (matching the existing style):

```yaml
---
title: "My new post"
date: 2026-11-23T14:33:54-06:00
draft: false
slug: "my-new-post"
description: "A short description"
tags: ["meta", "hugo"]
---
```

Micro post:

- Path: `content/micro/<slug>.md` where `<slug>` is the epoch-ms string.
- Frontmatter:

```yaml
---
date: 2026-11-23T14:33:54-06:00
slug: "1763924000000"
---
```

Implementation notes:

- Use `JSON.stringify` for strings/arrays in frontmatter (JSON is valid YAML flow syntax) or a well-tested YAML serializer. Do not hand-concatenate unescaped titles.
- Normalize CRLF to LF; ensure the file ends with a newline.
- Generate the date in `BLOG_TIMEZONE` with a correct UTC offset, including DST boundaries. Allow the client to override with an explicit ISO date.
- Slugify: lowercase, strip diacritics, replace non-alphanumerics with `-`, collapse/trim hyphens, max 80 chars, fall back to `untitled-<timestamp>`.
- Do not include `created` or `cuid` unless there is a reason; Hugo does not require them.
- Hugo escapes raw HTML by default (`markup.goldmark.renderer.unsafe` is not enabled), which removes the most obvious injection path. Keep it that way, and keep the composer from rendering server-provided HTML.
- Hugo still processes shortcodes, even inside code fences. Escape every shortcode in the submitted body into literal text, reject the `raw` shortcode, and reject shortcodes in titles/descriptions/tags. Do not rely on HTML escaping alone.
- Add a CSP and HSTS to the Pages site via `static/_headers`. The worker and the blog are separate origins, so each needs its own headers.

### 6.4 Responses

Success (`201`):

```json
{
  "ok": true,
  "type": "post",
  "path": "content/2026-11-23-my-new-post.md",
  "commit": {
    "sha": "abc123...",
    "url": "https://github.com/ericyd/blog/commit/abc123..."
  },
  "siteUrl": "https://blog.ericyd.com/my-new-post/",
  "deploy": "triggered"
}
```

- For a draft, `siteUrl` is `null` and `deploy` is still `"triggered"` (the build runs; Hugo skips the draft).
- For `dryRun`, return `200` with the generated `path` and `markdown`; omit `commit`, `deploy`, and `siteUrl`.
- The response must not imply the post is live yet. Use wording such as "Committed; build triggered." The PWA can say "Usually live in 1–2 minutes."

Error shape:

```json
{
  "error": {
    "code": "invalid_token",
    "message": "Missing or invalid bearer token",
    "requestId": "..."
  }
}
```

Status codes:

| Status | When |
|---|---|
| `400` | Malformed JSON, unknown field, invalid date, bad slug. |
| `401` | Missing, malformed, or incorrect token. |
| `409` | Target content path already exists (likely a retry) or GitHub reports a conflict. |
| `413` | Body exceeds the configured limit. |
| `415` | `Content-Type` is not `application/json`. |
| `422` | Payload is structurally valid but fails content rules. |
| `429` | Rate limited (if a WAF/Worker limiter is enabled). |
| `502`/`503`/`504` | GitHub auth failure, rate limit, or timeout. |
| `405` | Method not allowed. |

### 6.5 Idempotency and concurrency

- For posts, the slug is stable, so a retry hits the same path and receives `409` with the existing file URL. The PWA can show "Likely already posted."
- For micros, the PWA should generate a random/epoch `slug` when the draft is created and reuse it on retries. Without that, a retry creates a new micro. The Shortcut can generate a timestamp once per run.
- The GitHub Contents API creates the commit on the current branch head. For one user, that is sufficient. If concurrent posts become possible (they will not at one per day), switch to GitHub GraphQL `createCommitOnBranch` with `expectedHeadOid` and retry on conflict.
- Do not add an `Idempotency-Key` store in v1. It would require KV/D1 for little benefit.

---

## 7. GitHub integration

### 7.1 Credential

Use a **fine-grained personal access token from a dedicated bot account**, scoped to `ericyd/blog`:

- `Contents: Read and write` (create commits, read existing files).
- `Metadata: Read` (mandatory).
- **Do not** grant `Workflows: Write`, `Actions: Write`, `Secrets`, `Administration`, or organization-level permissions.

The bot account must be a collaborator with Write access to the repository. The absence of `Workflows: Write` means a stolen posting token cannot rewrite `.github/workflows` to exfiltrate secrets. There are no workflows in this plan anyway.

A GitHub App installed on the repo is a future hardening option: short-lived installation tokens, no long-lived repo secret. It adds code to sign a JWT and exchange it for an installation token, so it is not v1.

Do not use a classic PAT with `repo` scope: it grants access to all repositories.

### 7.2 Commit flow

Use the REST Contents API for v1:

```http
PUT https://api.github.com/repos/ericyd/blog/contents/content/2026-11-23-my-new-post.md
Authorization: Bearer <GITHUB_TOKEN>
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2022-11-28
User-Agent: blog-posting-worker

{
  "message": "post: My new post [posting-service]",
  "content": "<base64 UTF-8 file>",
  "branch": "main",
  "committer": {
    "name": "blog-bot",
    "email": "blog-bot@users.noreply.github.com"
  }
}
```

Notes:

- For a new file, omit `sha`. If the file already exists, GitHub returns `422`; map that to `409` after confirming the path.
- Base64-encode UTF-8 correctly. In Workers, use `TextEncoder` plus chunked `String.fromCharCode(...)` before `btoa`; do not rely on `Buffer` unless `nodejs_compat` is enabled.
- Set `redirect: "manual"` on the fetch and a 10-second timeout. Do not log the token or the request body.
- Use a commit headline such as `post: <title> [posting-service]` or `micro: <date> [posting-service]` for auditability.
- Return the commit SHA and HTML URL from the GitHub response.
- Error mapping:
  - `401/403` → `502 github_auth_failed`.
  - `404` → `502 github_repo_not_found`.
  - `409/422` → `409 already_exists` when the path exists, otherwise `502`.
  - `429` → `503` with `Retry-After` when available.
  - Network/timeout → `504`.

### 7.3 Least-privilege summary

- Worker posting token: can only call this Worker's API.
- Worker GitHub token: can only write content to `ericyd/blog`; cannot change workflows, secrets, or other repositories.
- Cloudflare: no API token anywhere in the request path or the repo. Pages uses its own GitHub App installation, which can be limited to `ericyd/blog`.
- No SSH keys anywhere in this system.

---

## 8. Build and deploy: Cloudflare Pages Git integration

### 8.1 Project setup

The existing Pages project is Direct Upload and cannot be converted in place. Create a new Pages project:

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git → GitHub**.
2. Install/authorize the Cloudflare GitHub App for **only** `ericyd/blog` if GitHub offers repository selection.
3. Select `ericyd/blog`.
4. Production branch: `main`.
5. Build command:

   ```bash
   if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then git fetch --unshallow; fi && hugo --minify --gc
   ```

6. Build output directory: `public`.
7. Environment variable: `HUGO_VERSION=0.121.1`. Add it to the Preview environment too if you use preview deployments.
8. Deploy and verify the `*.pages.dev` URL. Check that the build log shows Hugo `+extended` and that `.GitInfo`/last-modified output is correct.
9. Move the `blog.ericyd.com` custom domain from the old Direct Upload project after the new project is verified. Keep the old project until the new one is live.

Until the new project is connected and the domain is moved, the Worker's commits land in GitHub but the old Direct Upload site does not rebuild. That is expected; finish M4 before treating the posting flow as live.

### 8.2 Notes

- **Full history:** Pages performs a shallow clone. The guarded `git fetch --unshallow` restores the history that `enableGitInfo` needs.
- **Pinned Hugo:** Cloudflare installs the version named by `HUGO_VERSION` and uses the extended build. Verify the log.
- **No Cloudflare token:** there is no `CLOUDFLARE_API_TOKEN` in the Worker, the repo, or a CI system. Pages' GitHub App installation is the only Cloudflare-side integration.
- **No CI:** there is no `.github/workflows` and no CI configuration file. Pages builds on push.
- **Build config lives in the dashboard.** If you want it versioned, put the unshallow + Hugo command in a `build.sh` and set the build command to `bash build.sh`. A malicious commit can change `build.sh`, but there is no Cloudflare API credential in the build environment; the worst case remains blog defacement.
- **OAuth/App scope:** Cloudflare's GitHub integration uses a GitHub App. Grant it access to only `ericyd/blog` if prompted.
- **Rollback:** use Cloudflare Pages' deployment history.
- **Build limits:** Pages has monthly build limits on the Free plan; one post per day is well within them.

### 8.3 What the Worker does not do

- It does not run `hugo`.
- It does not run `git`.
- It does not hold `CLOUDFLARE_API_TOKEN`.
- It does not wait for the build to finish.
- It does not trigger a CI pipeline.

This separation is deliberate: the request-serving component has the smallest possible credential set, and Cloudflare Pages handles the heavy tooling.

---

## 9. Mobile client

### 9.1 PWA composer (primary UI)

Serve a small, mobile-first app from the Worker's static assets in `posting-service/web/`. Do **not** name this directory `public/`: the repo's `.gitignore` contains a bare `public` pattern, which would ignore it (and it would collide conceptually with Hugo's `public/` output).

- **First run:** paste the posting token; validate with `GET /api/auth/check`; store in `localStorage` (with an explicit "Remember on this device" option).
- **Composer:**
  - Default tab: **Micro** — one textarea, one Post button.
  - **Post** tab — title, body, slug (optional), description, tags, draft toggle.
  - Autosave the current draft to `localStorage` on input; clear after a successful post.
  - Show a character count and the configured limits.
  - Show a clear success state with the commit link and expected public URL; keep the draft if the request fails.
  - Offer "Forget token" and "Change token" actions.
- **Security:**
  - Serve from `post.blog.ericyd.com`, a separate origin from the blog, to isolate `localStorage`.
  - No third-party scripts or analytics.
  - CSP: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`.
  - Use `textContent`, not `innerHTML`, for server/error messages.
  - Keep the token in its own storage key; never include it in autosaved drafts or URLs.
  - `Cache-Control: no-store` on API responses.
- **PWA metadata:** `manifest.webmanifest` with name, short name, icons, `display: standalone`, theme color, and `start_url: "/"`. A service worker is optional in v1; if added, never cache `/api/*`.
- **Install:** iOS Safari → Share → Add to Home Screen; Android Chrome → Install app. Document both.

### 9.2 iOS Shortcut (fast path for micro posts)

Provide recipes in `posting-service/README.md`:

- **"Blog micro"** — receives text/URL from the Share Sheet, or asks for text; POSTs `{ "type": "micro", "body": "<text>", "slug": "<timestamp>" }`; shows a notification with the commit URL.
- **"Blog post"** — asks for title and body; POSTs `{ "type": "post", "title": "...", "body": "..." }`.

Implementation notes:

- Use "Get Contents of URL" with method `POST`, request body `JSON`, and the `Authorization` header.
- Store the token in the Shortcut's header field. Warn: never share the Shortcut while it contains the token; duplicate and remove the token before sharing.
- Require device passcode; iOS Shortcuts does not provide a per-shortcut secret vault.
- This path is optional but is the lowest-friction way to post a micro from anywhere.

### 9.3 Desktop CLI (nice-to-have)

Add `posting-service/scripts/post.sh` for desktop use and quick manual checks:

```bash
POSTING_URL=https://post.blog.ericyd.com \
POSTING_TOKEN=bp_... \
./posting-service/scripts/post.sh --micro "Hello from the terminal"
```

Useful for smoke tests and for posting longer pieces from a laptop.

---

## 10. Repository layout

```text
blog/
├── POSTING_SERVICE_PLAN.md          # this document
└── posting-service/
    ├── README.md                    # setup, token rotation, Shortcut recipes
    ├── package.json
    ├── tsconfig.json
    ├── wrangler.jsonc
    ├── .dev.vars.example
    ├── src/
    │   ├── index.ts                 # routes, middleware, static assets
    │   ├── auth.ts                  # hash + constant-time compare
    │   ├── config.ts                # env parsing/validation
    │   ├── content.ts               # slug, date, frontmatter, paths
    │   ├── github.ts                # Contents API publisher
    │   ├── schemas.ts               # Zod request schemas
    │   ├── errors.ts                # error types + JSON responses
    │   └── security.ts              # headers, body limit, request IDs
    ├── web/                         # PWA assets; NOT named "public" (gitignore + Hugo collision)
    │   ├── index.html
    │   ├── app.js
    │   ├── styles.css
    │   ├── manifest.webmanifest
    │   └── icon.svg
    └── scripts/
        ├── hash-token.mjs
        └── post.sh
```

No `.github/workflows` and no CI configuration file. The only checks are a local typecheck and manual `curl`/phone verification.

Workspace note: add `posting-service` to the root `pnpm-workspace.yaml` so `pnpm --filter blog-posting ...` works:

```yaml
packages:
  - '.'
  - 'posting-service'
```

---

## 11. Milestones

Each milestone is scoped so an agent can implement and verify it without waiting on Eric, except for explicitly marked human gates. Human gates require GitHub/Cloudflare credentials or a physical phone and cannot be automated from this repo.

Suggested order:

- M0 → M1 → M2 → M3 is the critical path for the API.
- M4 (Pages project) is a human gate and can happen after M3, when the Worker is ready.
- M5 (PWA/Shortcut) can be built against `dryRun` while M3/M4 are in progress.
- M6 follows M5. M7 is the final acceptance pass.

### M0 — Decisions and scaffolding

**Goal:** A runnable Worker skeleton and confirmed deployment assumptions.

Tasks:

- Confirm `main` branch protection: the bot must be allowed to push directly, or the design needs a PR/merge step. Record the result.
- Confirm the target hostname (`post.blog.ericyd.com` recommended) and whether DNS is on Cloudflare.
- Add `posting-service` to the root `pnpm-workspace.yaml`.
- Scaffold `posting-service/` with TypeScript, Wrangler v4, Hono, and Zod. No test framework.
- Add `wrangler.jsonc` with:
  - `name: "blog-posting"`
  - `main: "src/index.ts"`
  - `compatibility_date`
  - `observability.enabled: true`
  - `workers_dev: false`
  - static assets from `./web` (not Hugo's root `public/`) with `run_worker_first: true` so the Worker can apply CSP/security headers to the PWA shell
  - vars for `GITHUB_REPO`, `GITHUB_BRANCH`, `BLOG_TIMEZONE`
- Implement `GET /api/health` returning `{ok:true}`.
- Add `.dev.vars.example`, extend `.gitignore` for `.dev.vars` and `.wrangler/`, add root scripts for dev/typecheck/deploy.
- Update the root `README.md` with a link to the service docs.

Acceptance criteria:

- `pnpm --filter blog-posting typecheck` passes.
- `pnpm --filter blog-posting dev` serves `/api/health`.
- The repo still builds with `hugo --minify --gc`.

Human gates: none for scaffolding; confirm the GitHub branch protection and Pages plan.

---

### M1 — Authentication core

**Goal:** A single bearer token can authenticate API requests, with safe comparison and rotation support.

Tasks:

- Add `scripts/hash-token.mjs` to generate a `bp_` token and print its SHA-256 hash.
- Implement `config.ts` to validate required secrets/vars at startup; fail with a clear error if missing.
- Implement `auth.ts`:
  - Parse `Authorization: Bearer <token>` case-insensitively.
  - SHA-256 hash the presented token.
  - Constant-time compare against `POSTING_TOKEN_SHA256` and optional `POSTING_TOKEN_SHA256_PREVIOUS`.
  - Return `401` with `WWW-Authenticate: Bearer` on failure.
- Add `GET /api/auth/check` returning `204` when authenticated.
- Manually verify with `curl`: missing header, wrong scheme, wrong token, correct token, previous token during rotation, malformed header, token in query string rejected.
- Ensure no logs or responses contain the raw token.

Acceptance criteria:

- `curl` with a valid token returns `204`; invalid/missing returns `401`.
- Worker logs never include the authorization header.

Human gates: none external; the agent can generate a local token/hash for `.dev.vars`.

---

### M2 — Content generation and API (no GitHub yet)

**Goal:** Validate and transform requests into exact Hugo Markdown, with a dry-run path.

Tasks:

- Define Zod schemas for post/micro requests with strict unknown-key rejection.
- Implement slugify, date formatting in `BLOG_TIMEZONE`, frontmatter serialization, path generation, and body normalization.
- Implement `POST /api/posts` behind auth:
  - `dryRun: true` returns the generated path and Markdown without committing.
  - Non-dry-run delegates to a `Publisher` interface (stub in this milestone).
- Enforce body limits (posts up to 200,000 characters, micros up to 10,000; 256 KB request hard cap), title/description/tag limits, and content-type checks.
- Manually verify with `curl`: post and micro dry-runs; Unicode titles/slugs; quotes, backslashes, newlines in titles; date formatting across a DST boundary; missing/extra fields, oversized body, bad date, bad slug.
- Write a generated sample into a temporary Hugo content directory and run `hugo --minify` to catch frontmatter incompatibility.

Acceptance criteria:

- `curl` dry-run returns valid Markdown with correct frontmatter and path.
- `hugo --minify --gc` succeeds with the generated sample.

Human gates: none.

---

### M3 — GitHub publisher

**Goal:** A validated post becomes a real commit on `ericyd/blog`.

Tasks:

- Implement `GitHubPublisher` using the REST Contents API:
  - `PUT /repos/{owner}/{repo}/contents/{path}`.
  - Base64 UTF-8 encoding helper.
  - Branch from config; commit message with `[posting-service]`.
  - Author/committer from config.
  - 10-second timeout, `redirect: "manual"`, `User-Agent`, API version header.
- Map GitHub failures to API errors:
  - `401/403` → `502 github_auth_failed`.
  - `404` → `502 github_repo_not_found`.
  - `409/422` → `409 already_exists` when the path exists, otherwise `502`.
  - `429` → `503` with `Retry-After` when available.
  - Network/timeout → `504`.
- Use `dryRun` first, then create one real micro post and verify the commit. Revert it afterward if it was only a verification post.
- Ensure the Worker never returns the GitHub token or raw GitHub error body to the client.

Acceptance criteria:

- A real commit appears in `ericyd/blog` with the expected path/content.
- Re-posting the same slug returns `409`.
- Live blog is untouched except for the one verification post (revert it after).

Human gates: create the bot account/fine-grained PAT and add it to `.dev.vars` for local verification; later add it as a Worker secret.

---

### M4 — Cloudflare Pages Git integration

**Goal:** A push to `main` builds Hugo and deploys to a new Pages project.

Tasks (human gate for the Cloudflare dashboard):

- Create a new Pages project connected to `ericyd/blog`.
- Set build command, output directory, production branch, and `HUGO_VERSION`.
- Verify the `*.pages.dev` build and that `+extended` and `.GitInfo` are correct.
- Move `blog.ericyd.com` from the old Direct Upload project after verification.

Agent tasks:

- Document the exact Pages settings and domain-cutover steps in `posting-service/README.md`.
- Document manual redeploys (push a commit, or use **Retry deployment** in Pages).
- Document rollback via Pages deployment history.
- Update the root README and `mise.toml` publishing notes so nobody accidentally deploys to the old Direct Upload project after cutover.
- Confirm there are no `.github/workflows` or other CI files in the repo.

Acceptance criteria:

- A verification commit to `main` triggers a successful Pages build and deploy.
- The live site reflects the new content.
- A failed build is visible in Pages and does not replace the previous deployment.
- The repo contains no CI configuration and no Cloudflare token.

Human gates: create the Pages project, verify build settings, move the custom domain.

---

### M5 — PWA and Shortcut

**Goal:** Post from a phone with no repeated login.

Tasks:

- Build the static composer:
  - Token setup/validation, remember/forget, autosave.
  - Micro default view; post view with title/slug/tags/draft.
  - Submit, success, error, and "build triggered" states.
  - Commit link and expected public URL.
- Add manifest, icons, CSP/security headers, and install instructions.
- Ensure API paths return JSON and are never served the SPA fallback.
- Add iOS Shortcut recipes to the README:
  - Share-sheet micro.
  - Long post with title/body.
  - Token storage and "do not share" warning.
- Add a desktop `curl`/shell example.

Acceptance criteria:

- On an iPhone, install the PWA, paste the token once, post a micro, and see the commit link.
- The token persists across app restarts; "Forget token" clears it.
- A failed request keeps the draft and shows a useful error.
- The Shortcut posts from the Share Sheet.
- No third-party scripts; token never appears in a URL or console log.

Human gates: install and try the PWA on the phone; create the Shortcut.

---

### M6 — Hardening, observability, and runbook

**Goal:** Make the small service operationally boring.

Tasks:

- Add request body size enforcement and `413` responses.
- Add security headers, `Cache-Control: no-store` for API, and JSON 404/405 handling.
- Add request IDs (`cf-ray` or UUID) and structured logs with redaction.
- Configure Cloudflare Rate Limiting/WAF for `POST /api/*` if available on the plan; otherwise document token entropy as the primary defense.
- Add a `wrangler tail` note and verify logs do not contain tokens/bodies.
- Add `posting-service/README.md` runbook:
  - Initial setup and secrets.
  - Token generation/rotation (including previous-hash overlap).
  - GitHub token rotation.
  - Pages build settings and how to check a failed build.
  - How to roll back a post (revert commit) and a deployment (Pages rollback).
  - How to revoke access if the phone is lost.
- Review dependencies for unnecessary packages.

Acceptance criteria:

- Manual security checks pass: missing token, wrong scheme, token in query, oversized body, wrong content type, unknown route.
- Logs contain status/path/commit but no secrets or post bodies.
- Runbook steps have been followed once end-to-end.
- Rate limiting is either configured or explicitly documented as not configured.
- No CI configuration exists.

Human gates: WAF/rate-limit dashboard rule; Cloudflare secret setup; final log review.

---

### M7 — End-to-end acceptance and handoff

**Goal:** Prove the whole loop works from the phone and leave clear operating docs.

Acceptance checklist:

- [ ] Generate a token; set `POSTING_TOKEN_SHA256`; deploy the Worker.
- [ ] Attach `post.blog.ericyd.com`; HTTPS works; direct `workers.dev` route is disabled or protected.
- [ ] Post a real micro from the PWA; GitHub commit appears; Pages build succeeds; live URL works.
- [ ] Post a real long-form post with title/tags; live URL works (revert it afterward if it was only a verification post).
- [ ] Post a draft; commit exists but the draft is not live.
- [ ] Retry the same slug; get `409` with a helpful message, not a duplicate.
- [ ] Invalid/missing token gets `401`; no data loss in the composer.
- [ ] Oversized body gets `413`; wrong content type gets `415`.
- [ ] Rotate the posting token using the previous-hash overlap; old token stops working after removal.
- [ ] Rotate the GitHub token; old token stops working; a post still succeeds.
- [ ] Revert a verification commit in GitHub; Pages rebuilds and the site returns to the previous content.
- [ ] Check the Pages build failure notification path.
- [ ] Confirm there is no CI configuration and no Cloudflare token in the repo.
- [ ] Record the final URL, token storage locations, and next rotation dates in the README.
- [ ] Update this plan's status and root README.

Definition of done:

- Posting a micro from the phone takes less than ~30 seconds and requires no login after initial setup.
- A long post can be composed and published from the PWA.
- The Worker has no Cloudflare, SSH, or broad GitHub credentials.
- The entire system can be operated from the runbook by someone other than the implementer.

---

## 12. Verification (manual, no CI)

There is no test suite and no CI. Verify manually:

### Worker

- `curl` health, auth check, and dry-run post/micro.
- `curl` missing/wrong token → `401`; token in query → rejected.
- `curl` oversized body → `413`; wrong content type → `415`; unknown JSON field → `400`.
- Submit one real micro and one real long post; verify the GitHub commit and Pages build.
- Retry the same slug; confirm `409` and no duplicate file.
- Rotate the posting token using the previous-hash overlap; confirm the old token stops working.
- Revert a verification commit in GitHub; confirm Pages rebuilds the previous content.

### Pages

- Check the build log for `+extended` and correct `.GitInfo`.
- Break a template or frontmatter temporarily; confirm the Pages build fails and the previous deployment stays live.
- Use Pages deployment history to roll back one deployment.

### Phone

- Install the PWA; post a micro and a long post.
- Create the iOS Shortcut; post from the Share Sheet.
- Confirm the token persists across app restarts and "Forget token" clears it.

### Security

- Confirm no `CLOUDFLARE_API_TOKEN` exists in the Worker, repo, or any CI config.
- Confirm the GitHub token cannot change workflows (no `Workflows: Write`).
- Confirm Worker logs do not contain tokens or post bodies.
- Confirm direct `workers.dev` access is disabled or Access-protected.

---

## 13. Operations runbook (to be written in full during M6)

### Initial setup

1. Generate a posting token and hash: `node posting-service/scripts/hash-token.mjs`.
2. Store the raw token in a password manager.
3. Create the bot account/fine-grained PAT and grant the bot Write access to `ericyd/blog`.
4. Set Worker secrets:
   - `pnpm exec wrangler secret put POSTING_TOKEN_SHA256 --config posting-service/wrangler.jsonc`
   - `pnpm exec wrangler secret put GITHUB_TOKEN --config posting-service/wrangler.jsonc`
5. Deploy the Worker and attach the custom domain.
6. Create the new Pages project connected to `ericyd/blog`; set build command, output directory, and `HUGO_VERSION`.
7. Move `blog.ericyd.com` after verifying the new Pages deployment.
8. Install the PWA / create the Shortcut and paste the posting token once.
9. Post a sample micro and verify the GitHub commit, Pages build, and live site.

### Posting token rotation

1. Generate a new token/hash.
2. Store the new raw token in the password manager.
3. Set `POSTING_TOKEN_SHA256_PREVIOUS` to the old hash.
4. Set `POSTING_TOKEN_SHA256` to the new hash.
5. Update the phone (PWA and Shortcut).
6. Verify both tokens work.
7. Remove `POSTING_TOKEN_SHA256_PREVIOUS`.
8. Confirm the old token now returns `401`.

### GitHub token rotation

1. Create a new fine-grained PAT with the same minimal permissions.
2. Update the Worker secret `GITHUB_TOKEN`.
3. Verify a dry-run and a real post.
4. Revoke the old PAT.
5. Update the calendar reminder.

### Deploy failure

1. Open the Pages project's deployment/build log for the commit.
2. Inspect the Hugo build output.
3. Fix and push; the previous Pages deployment remains live.
4. If the failure is Hugo version/config related, fix the Pages build settings or the repo.

### Rollback

- **Content:** revert the offending commit on `main` in GitHub; the push triggers a new Pages build.
- **Deployment:** use Cloudflare Pages' deployment history to roll back to a known-good deployment.
- **Access:** revoke the GitHub token and/or rotate the posting token; the site remains online.

### Monitoring

- Cloudflare Workers logs/analytics for request count, errors, CPU.
- Cloudflare Pages build notifications/failure status.
- Optional: a weekly check that `GET /api/health` returns `200`.
- No database to monitor; no cron jobs; no CI to monitor.

### Cost

- Workers free tier comfortably covers one request per day.
- Cloudflare Pages is free for this use; verify current build limits.
- No GitHub Actions minutes, no D1/KV/R2 costs.
- Cloudflare Access (if chosen) has a free tier for small teams; verify current limits.

---

## 14. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Posting token leaks | Unauthorized posts / defacement | 256-bit token, HTTPS, header-only, separate origin, CSP, rotation, rate limit, no logs. |
| GitHub token leaks | Blog repo writes | Fine-grained token scoped to one repo; no Workflows/Actions/Secrets permissions; bot account; rotate; revoke quickly. |
| Bot commits trigger unexpected builds | Unintended deploys | Pages builds only on `main`; protected branch; only content paths are written by the Worker. |
| Hugo build fails after commit | Post not live; site stays on previous deploy | Pin Hugo; check Pages build log; rollback/fix forward. |
| Duplicate post on retry | Duplicate content | Stable slug/path; `409` on existing path; PWA reuses micro slug on retry. |
| Timezone/DST bug | Wrong date in frontmatter | Test DST boundaries manually; allow explicit ISO date from the client. |
| Accidental XSS via Markdown | Blog compromise | Hugo raw HTML remains disabled; composer renders no untrusted HTML; separate origin; CSP. |
| Phone lost | Posting credential exposed | Device passcode; rotate token; revoke GitHub token if needed. |
| Direct Upload project migration | Temporary deploy confusion or domain downtime | Create the new Pages project first, verify `*.pages.dev`, then move the custom domain; keep the old project until cutover. |
| No CI / no automated tests | A regression reaches production | Accepted for a one-user blog; local typecheck and manual smoke checks; Pages build failures are visible and reversible. |
| Pages build config drifts from the repo | Harder to review changes | Document the exact build command, output directory, and `HUGO_VERSION` in the README. |
| Vendor lock-in | Migration friction | Content remains in git; Worker is small and replaceable; no proprietary data store. |
| Over-engineering | Wasted time | No DB, no queue, no container, no CI, no multi-user model until a requirement demands it. |

---

## 15. Decisions

| ID | Decision | Recommendation | Why |
|---|---|---|---|
| D1 | Authentication mechanism | Bearer token hashed at rest | Simplest; meets all four requirements. |
| D2 | Build/deploy runner | Cloudflare Pages Git integration | No Cloudflare token, no CI, Cloudflare handles Hugo. |
| D3 | Git credential | Fine-grained GitHub PAT from a bot account | Scoped to one repo; no Workflows/Actions/Secrets; no SSH. |
| D4 | Worker location | `posting-service/` in this repo | Simple; least-privilege token still required. |
| D5 | Phone client | PWA + optional iOS Shortcut | PWA for long posts; Shortcut for share-sheet micros. |
| D6 | Persistent storage | None in v1 | One user, one request/day; stateless is simpler. |
| D7 | Publish target | Direct commit to protected `main`, with the bot allowed to push | Lowest friction; drafts handled by Hugo frontmatter. |
| D8 | Hostname | `post.blog.ericyd.com` | Separate origin isolates the token from the blog. |
| D9 | CI and test suite | None | The user does not want a test pipeline; Pages builds on push. |
| D10 | Pages mode | New Git-integrated project | The existing Direct Upload project cannot be converted in place. |

---

## 16. Appendix

### A. Suggested token generation script

```js
// posting-service/scripts/hash-token.mjs
import { createHash, randomBytes } from "node:crypto";

const token = `bp_${randomBytes(32).toString("base64url")}`;
const hash = createHash("sha256").update(token).digest("hex");

console.log(`Raw token (store on phone and in a password manager; never commit):\n${token}\n`);
console.log(`Worker secret POSTING_TOKEN_SHA256:\n${hash}`);
```

### B. Example requests

Health:

```bash
curl -sS https://post.blog.ericyd.com/api/health
```

Auth check:

```bash
curl -i -sS https://post.blog.ericyd.com/api/auth/check \
  -H "Authorization: Bearer $POSTING_TOKEN"
```

Dry-run a micro:

```bash
curl -sS https://post.blog.ericyd.com/api/posts \
  -H "Authorization: Bearer $POSTING_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"type":"micro","body":"Hello from curl","dryRun":true}'
```

Create a post:

```bash
curl -sS https://post.blog.ericyd.com/api/posts \
  -H "Authorization: Bearer $POSTING_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "type":"post",
    "title":"Hello from the posting service",
    "body":"This was posted from my phone.",
    "tags":["meta"]
  }'
```

### C. Worker configuration sketch

```jsonc
// posting-service/wrangler.jsonc
{
  "name": "blog-posting",
  "main": "src/index.ts",
  "compatibility_date": "2026-11-01",
  "observability": { "enabled": true },
  "workers_dev": false,
  "assets": {
    "directory": "./web",
    "binding": "ASSETS",
    "run_worker_first": true
  },
  "vars": {
    "GITHUB_REPO": "ericyd/blog",
    "GITHUB_BRANCH": "main",
    "BLOG_TIMEZONE": "America/Chicago",
    "COMMIT_AUTHOR_NAME": "blog-bot",
    "COMMIT_AUTHOR_EMAIL": "blog-bot@users.noreply.github.com"
  },
  "routes": [
    { "pattern": "post.blog.ericyd.com", "custom_domain": true }
  ]
}
```

### D. Cloudflare Pages Git integration settings

```text
Git provider:        GitHub
Repository:          ericyd/blog
Production branch:   main
Build command:       if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then git fetch --unshallow; fi && hugo --minify --gc
Build output:        public
Environment variable: HUGO_VERSION=0.121.1
```

No Cloudflare API token is stored in the Worker or the repo.

### E. iOS Shortcut recipe (micro)

1. Create a new Shortcut named "Blog micro".
2. Enable **Show in Share Sheet**, accepting Text, URLs, and Safari web pages.
3. Add **Get Shortcut Input**; if there is no input, use **Ask for Input**.
4. Add **Get Contents of URL**:
   - URL: `https://post.blog.ericyd.com/api/posts`
   - Method: `POST`
   - Headers:
     - `Authorization`: `Bearer bp_...`
     - `Content-Type`: `application/json`
   - Request Body: JSON
     - `type`: `micro`
     - `body`: Shortcut Input
     - `slug` (optional): a timestamp; omit it and the Worker will use the current epoch milliseconds
5. Add **Show Notification** with the response, or **Quick Look** the JSON.
6. Do not share this Shortcut while it contains the token.

### F. GitHub commit example

```http
PUT https://api.github.com/repos/ericyd/blog/contents/content/2026-11-23-my-new-post.md
Authorization: Bearer <GITHUB_TOKEN>
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2022-11-28
User-Agent: blog-posting-worker

{
  "message": "post: My new post [posting-service]",
  "content": "<base64 UTF-8 file>",
  "branch": "main",
  "committer": {
    "name": "blog-bot",
    "email": "blog-bot@users.noreply.github.com"
  }
}
```

---

## 17. First action

Confirm decisions D1–D10. Then start M0:

1. Confirm `main` branch protection allows the bot to push directly.
2. Scaffold `posting-service/` and get `/api/health` running locally.
3. Keep the repo free of CI: no `.github/workflows` or other CI configuration, and no test suite.
4. When the Worker is ready, create the new Pages project connected to `ericyd/blog` (M4) and move `blog.ericyd.com`.

No production credentials are needed until M3. The only human gates in M0 are the GitHub branch-protection check and the later Pages project setup.
