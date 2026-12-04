# Blog posting service

A small posting PWA and API that lets one person publish long-form and micro posts from a phone. It validates a bearer token, generates Hugo frontmatter, and commits one Markdown file to `ericyd/blog` through the GitHub Contents API. It is served by the same `blog2` Worker as the blog, under `/functions/post`; there is **no CI** and the Worker never calls Cloudflare.

## Cloudflare account check

This machine is used for both personal and professional Cloudflare accounts. Do **not** run `wrangler login`, `wrangler deploy`, or create Pages projects until Eric confirms the correct account. Those steps are human gates.

## Local development

```bash
# from the repo root
pnpm install
cp posting-service/.dev.vars.example posting-service/.dev.vars

# generate a token and its hash
node posting-service/scripts/hash-token.mjs
# paste the hash into POSTING_TOKEN_SHA256 in posting-service/.dev.vars

pnpm --filter blog-posting dev
```

`wrangler dev` is local. The PWA is at `http://localhost:8787/`; the API is under `http://localhost:8787/functions/post/api/*`. `GITHUB_TOKEN` is only required for a real publish; `dryRun` works without it.

Typecheck (the only automated check; there is no test suite):

```bash
pnpm --filter blog-posting typecheck
```

## Worker secrets and vars

Set these as secrets on the `blog2` Worker before deploying (when the correct Cloudflare account is confirmed):

```bash
pnpm exec wrangler secret put POSTING_TOKEN_SHA256 --config wrangler.jsonc
pnpm exec wrangler secret put GITHUB_TOKEN --config wrangler.jsonc
```

Vars live in the root `wrangler.jsonc`:

- `GITHUB_REPO=ericyd/blog`
- `GITHUB_BRANCH=main`
- `BLOG_TIMEZONE=America/Chicago`
- `COMMIT_AUTHOR_NAME`, `COMMIT_AUTHOR_EMAIL`

## GitHub token

Create a fine-grained personal access token from a dedicated bot account (or a tightly scoped token on the main account):

- Repository access: only `ericyd/blog`
- `Contents: Read and write`
- `Metadata: Read`
- No `Workflows`, `Actions`, `Secrets`, `Administration`, or organization permissions

Add the bot as a collaborator with Write access. The token only needs to create commits.

## Deployment

The posting service is part of the single `blog2` Worker. Deploy from the repo root:

```bash
pnpm run posting:deploy
```

The root `wrangler.jsonc` runs `scripts/build-worker.sh`, which builds Hugo and copies `posting-service/web` into `public/functions/post`.

URLs:

- PWA: `https://blog.ericyd.com/functions/post/`
- API: `https://blog.ericyd.com/functions/post/api/*`
- Current `workers.dev` equivalent: `https://blog2.eric-13c.workers.dev/functions/post/`

The blog build command, `HUGO_VERSION`, and custom domain are configured in the Cloudflare Workers Build settings and the root `wrangler.jsonc`.

## API

```bash
curl -sS https://blog.ericyd.com/functions/post/api/health

curl -i -sS https://blog.ericyd.com/functions/post/api/auth/check \
  -H "Authorization: Bearer $POSTING_TOKEN"

curl -sS https://blog.ericyd.com/functions/post/api/posts \
  -H "Authorization: Bearer $POSTING_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"type":"micro","body":"Hello from curl","dryRun":true}'
```

A real publish returns `201` with the GitHub commit URL and, for non-drafts, the expected public URL. The site is usually live 1–2 minutes later.

### Shortcodes and HTML

Hugo processes shortcodes even inside code fences, so the Worker escapes every shortcode in `body` into literal text before committing it. The `raw` shortcode is rejected outright with `422`. Titles, descriptions, and tags must not contain Hugo shortcodes.

The Pages site also serves a CSP from [`static/_headers`](../static/_headers). It blocks scripts and frames while allowing the external HTTPS images used by existing posts. If you add new embeds that require scripts, update the CSP deliberately rather than weakening the Worker's escaping.

## Posting token rotation

1. Generate a new token/hash with `scripts/hash-token.mjs`.
2. Store the raw token in a password manager.
3. Set `POSTING_TOKEN_SHA256_PREVIOUS` to the old hash.
4. Set `POSTING_TOKEN_SHA256` to the new hash.
5. Update the phone (PWA and Shortcut).
6. Verify both tokens work.
7. Remove `POSTING_TOKEN_SHA256_PREVIOUS`.
8. Confirm the old token returns `401`.

## GitHub token rotation

1. Create a new fine-grained PAT with the same permissions.
2. Update the Worker secret `GITHUB_TOKEN`.
3. Verify a dry-run and a real post.
4. Revoke the old token.

## iOS Shortcut (micro posts)

1. Create a Shortcut named "Blog micro".
2. Enable **Show in Share Sheet** for Text, URLs, and Safari web pages.
3. Add **Get Shortcut Input**; if there is no input, use **Ask for Input**.
4. Add **Get Contents of URL**:
   - URL: `https://blog.ericyd.com/functions/post/api/posts`
   - Method: `POST`
   - Headers:
     - `Authorization`: `Bearer bp_...`
     - `Content-Type`: `application/json`
   - Request Body: JSON
     - `type`: `micro`
     - `body`: Shortcut Input
     - `slug`: a timestamp (or omit it and the Worker uses the current epoch milliseconds)
5. Add **Show Notification** with the response, or **Quick Look** the JSON.
6. Do not share the Shortcut while it contains the token.

## Rollback

- **Content:** revert the offending commit on `main`; the Worker rebuilds.
- **Deployment:** use Cloudflare Workers' deployment history.
- **Access:** revoke the GitHub token and/or rotate the posting token; the site remains online.

## Monitoring

- Cloudflare Workers logs/analytics for request count, errors, CPU.
- `pnpm exec wrangler tail --config wrangler.jsonc` for live logs (when the correct Cloudflare account is confirmed).
- Cloudflare Workers Builds notifications/failure status.
- Optional weekly check: `GET /functions/post/api/health` returns `200`.

Rate limiting is not configured in v1. The 256-bit bearer token is the primary defense; add a Cloudflare WAF/rate-limit rule for `POST /functions/post/api/*` if desired.

No database, no cron, no CI, no test suite.
