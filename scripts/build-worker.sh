#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then
  git fetch --unshallow
fi

hugo --minify --gc

rm -rf public/functions/post
mkdir -p public/functions/post
cp -R posting-service/web/. public/functions/post/
