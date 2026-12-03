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

Cloudflare Pages is connected to this GitHub repository and builds on every push to `main`. There is no CI workflow and no local deploy step.

The Pages build command is:

```shell
if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then git fetch --unshallow; fi && hugo --minify --gc
```

Build output: `public`. Hugo version: `0.121.1` via the `HUGO_VERSION` environment variable.

## Posting service

The phone-friendly posting Worker lives in [`posting-service/`](posting-service/README.md). It commits Markdown to this repo through the GitHub API; Cloudflare Pages handles the build and deploy.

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