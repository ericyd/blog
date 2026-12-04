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

There are two Cloudflare Workers connected to this repository:

1. **Blog** (`blog2`) — builds Hugo and serves `public/` as static assets.
   - Build command:
     ```shell
     if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then git fetch --unshallow; fi && hugo --minify --gc
     ```
   - Deploy command: `npx wrangler deploy`
   - Config: [`wrangler.jsonc`](wrangler.jsonc)
   - Custom domain: `blog.ericyd.com`
   - Hugo version: `0.121.1` via the `HUGO_VERSION` environment variable.

2. **Posting service** (`blog-posting`) — the phone-friendly PWA/API in [`posting-service/`](posting-service/README.md).
   - Config: [`posting-service/wrangler.jsonc`](posting-service/wrangler.jsonc)
   - Deploy: `pnpm --filter blog-posting deploy`, or a second Workers Build with deploy command `npx wrangler deploy --config posting-service/wrangler.jsonc`
   - Custom domain: `post.blog.ericyd.com`

There is no CI workflow. The blog Worker build is triggered by Workers Builds on push to `main`. The root `wrangler.jsonc` tells Wrangler to deploy the Hugo output instead of trying to auto-configure the repo.

`static/_headers` is copied to `public/_headers` by Hugo and is applied by Workers static assets, so the blog CSP still applies.

## Posting service

The phone-friendly posting Worker lives in [`posting-service/`](posting-service/README.md). It commits Markdown to this repo through the GitHub API; the blog Worker rebuilds and deploys on the resulting push.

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