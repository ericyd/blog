#!/usr/bin/env bash
set -euo pipefail

: "${POSTING_URL:?Set POSTING_URL, e.g. https://blog.ericyd.com}"
: "${POSTING_TOKEN:?Set POSTING_TOKEN}"

usage() {
  cat <<'USAGE'
Usage:
  post.sh --micro "Hello from the terminal"
  post.sh --post "Post title" "Post body in Markdown"
USAGE
}

if [[ $# -lt 2 ]]; then
  usage
  exit 1
fi

kind="${1#--}"
shift

payload=$(node -e '
const [kind, ...args] = process.argv.slice(1);
if (kind === "micro") {
  process.stdout.write(JSON.stringify({ type: "micro", body: args.join(" ") }));
} else {
  process.stdout.write(JSON.stringify({ type: "post", title: args[0], body: args.slice(1).join(" ") }));
}
' "$kind" "$@")

curl --fail-with-body -sS "${POSTING_URL%/}/functions/post/api/posts" \
  -H "Authorization: Bearer ${POSTING_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$payload"
