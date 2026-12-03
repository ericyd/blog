# Manual TODO

Human-only steps for the blog posting service. Details: [`POSTING_SERVICE_PLAN.md`](POSTING_SERVICE_PLAN.md) and [`posting-service/README.md`](posting-service/README.md).

> **Cloudflare:** do not run `wrangler login`, `wrangler deploy`, or create Pages projects until you have confirmed the correct personal Cloudflare account. This machine also has a professional account.

## GitHub

- [x] Confirm `main` branch protection allows the posting bot to push directly.
- [N/A] Create a dedicated bot account, or decide to use a tightly scoped token from your account.
- [N/A] ~~Add the bot as a collaborator with **Write** access to `ericyd/blog`.~~
- [x] Create a fine-grained PAT: repository access only `ericyd/blog`; **Contents: Read and write**; **Metadata: Read**; no Workflows/Actions/Secrets permissions.
- [x] Store the raw PAT in a password manager.
- [x] Later set it as the Worker secret `GITHUB_TOKEN`.

## Posting token

- [x] Generate the posting token and hash:
  ```bash
  node posting-service/scripts/hash-token.mjs
  ```
- [x] Store the raw token in a password manager.
- [x] Set `POSTING_TOKEN_SHA256` as a Worker secret.
- [x] Set `POSTING_TOKEN_SHA256_PREVIOUS` only during rotation.

## Cloudflare — after account confirmation

- [x] Confirm you are in the **personal** Cloudflare account.
- [ ] Ensure `post.blog.ericyd.com` DNS is available in that account.
- [x] Create a **new** Pages project: **Workers & Pages → Create → Pages → Connect to Git → GitHub → `ericyd/blog`**.
- [x] Set production branch `main`.
- [x] Set build command:
  ```bash
  if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then git fetch --unshallow; fi && hugo --minify --gc
  ```
- [ ] Set build output directory `public`.
- [x] Set `HUGO_VERSION=0.121.1` for production (and preview, if used).
- [ ] Deploy and verify the `*.pages.dev` URL; confirm the log shows Hugo `+extended` and correct `.GitInfo`.
- [ ] Deploy the Worker:
  ```bash
  pnpm exec wrangler secret put POSTING_TOKEN_SHA256 --config posting-service/wrangler.jsonc
  pnpm exec wrangler secret put GITHUB_TOKEN --config posting-service/wrangler.jsonc
  pnpm --filter blog-posting deploy
  ```
- [ ] Attach `post.blog.ericyd.com` to the Worker; confirm `workers.dev` is disabled.
- [ ] Enable **SSL/TLS → Edge Certificates → Always Use HTTPS** for `ericyd.com` (or add an equivalent Cloudflare Redirect Rule). Both `blog.ericyd.com` and `post.blog.ericyd.com` must redirect `http://` to `https://` before the PWA or API is used.
- [ ] Verify HTTPS enforcement and HSTS:
  ```bash
  curl -I http://post.blog.ericyd.com/api/health   # expect 301/308 to https://
  curl -I http://blog.ericyd.com                    # expect 301/308 to https://
  curl -I https://post.blog.ericyd.com/api/health   # expect Strict-Transport-Security
  curl -I https://blog.ericyd.com                   # expect CSP + Strict-Transport-Security
  ```
- [ ] Move `blog.ericyd.com` from the old Direct Upload Pages project to the new Pages project **after** verification.
- [ ] Keep the old Pages project until the new site is live.
- [ ] Optional: add a Cloudflare WAF/rate-limit rule for `POST /api/*`.

## Phone

- [ ] Install the PWA at `https://post.blog.ericyd.com`.
- [ ] Paste the posting token once; confirm "Remember on this device" works.
- [ ] Post a micro; verify the commit and live URL.
- [ ] Create the iOS Shortcut from the README and test the Share Sheet.
- [ ] Confirm "Forget token" clears access.

## End-to-end verification

- [ ] Post a long-form post with title/tags; verify the live URL.
- [ ] Post a draft; confirm it is committed but not live.
- [ ] Retry the same micro slug; confirm `409`, not a duplicate.
- [ ] Invalid/missing token gets `401`; no draft is lost.
- [ ] Rotate the posting token using the previous-hash overlap; old token stops working.
- [ ] Revert a verification commit; confirm Pages rebuilds the previous content.
- [ ] Post a body containing `{{< gist "user" "id" >}}`; confirm the published page shows it as literal text, not an embedded script.
- [ ] Try to post a body containing `{{< raw >}}`; confirm the request is rejected with `422`.
- [ ] Try a title, description, or tag containing `{{< ... >}}`; confirm it is rejected with `422`.
- [ ] Confirm the published blog sends the CSP from `static/_headers` and renders existing posts/images without CSP violations.
- [ ] Confirm `http://blog.ericyd.com` and `http://post.blog.ericyd.com` redirect to HTTPS, and both HTTPS responses include `Strict-Transport-Security`.
- [ ] Confirm there are no CI files and no Cloudflare token in the repo.

## Housekeeping

- [ ] Set calendar reminders to rotate the posting token and GitHub PAT.
- [ ] Record final URLs, token storage locations, and next rotation dates in `posting-service/README.md`.
- [ ] Update `POSTING_SERVICE_PLAN.md` status when the live flow is complete.
