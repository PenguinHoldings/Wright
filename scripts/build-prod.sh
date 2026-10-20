#!/usr/bin/env bash
# The production build as it is served: next build, then the static files and /public beside the
# standalone server (node app/.next/standalone/app/server.js). Stop a running server first — on
# Windows it holds the folder open. Prints the size of the JavaScript the build ships.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build 2>&1 | grep -E "rror|Compiled|warn" || true
cd app
test -f .next/standalone/app/server.js
rm -rf .next/standalone/app/.next/static .next/standalone/app/public
cp -r .next/static .next/standalone/app/.next/static
cp -r public .next/standalone/app/public
echo "chunks: $(ls .next/static/chunks/*.js | wc -l) files, $(cat .next/static/chunks/*.js | wc -c | awk '{printf "%.2f MB raw", $1/1048576}'), $(cat .next/static/chunks/*.js | gzip -c | wc -c | awk '{printf "%.2f MB gzipped", $1/1048576}')"
