# Blog

Web log --> weblog --> blog

## Setup

```shell
pnpm install
brew install hugo # for building the site
```

## Building

```shell
hugo
```

or for development

```shell
hugo server
```

## Publishing

One Cloudflare Worker (`blog2`) serves both the static blog and the posting app:

- `/` — Hugo output from `public/`
- `/functions/post/` — posting PWA
- `/functions/post/api/*` — posting API

Build command:

```shell
if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then git fetch --unshallow; fi && hugo --minify --gc
```

Deploy command: `npx wrangler deploy`

Config: [`wrangler.jsonc`](wrangler.jsonc). Wrangler's custom build runs [`scripts/build-worker.sh`](scripts/build-worker.sh), which rebuilds Hugo and copies `posting-service/web` into `public/functions/post`.

Current `workers.dev` URLs:

- Blog: `https://blog2.eric-13c.workers.dev/`
- Posting PWA: `https://blog2.eric-13c.workers.dev/functions/post/`

The intended custom domains are `blog.ericyd.com` and `blog.ericyd.com/functions/post`.

To preview the combined Worker locally:

```shell
pnpm run dev:worker
# blog:  http://localhost:8787/
# PWA:   http://localhost:8787/functions/post/
```

Worker vars live in the root `wrangler.jsonc`. Secrets (`POSTING_TOKEN_SHA256`, `GITHUB_TOKEN`) are set on the `blog2` Worker. Hugo version: `0.121.1` via the `HUGO_VERSION` environment variable.

`static/_headers` is copied to `public/_headers` by Hugo and is applied by Workers static assets. It includes a `/functions/post/*` override so the PWA can load its scripts and call its API.

## Posting service

The phone-friendly posting PWA/API lives in [`posting-service/`](posting-service/README.md). It is served by the same blog Worker under `/functions/post`. It commits Markdown to this repo through the GitHub API; the Worker rebuilds and deploys on the resulting push.

## New post

```
hugo new my-new-post.md
```

Interestingly, the `.md` is _critical_ in this command. Without it, Hugo won't know which archetype to use.

### New micro post

To use the "micro" blog template ("archetype" in Hugo parlance), include "micro/" in the path:

```
hugo new micro/my-micro-post.md
```