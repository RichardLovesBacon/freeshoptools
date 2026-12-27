#!/bin/sh
# Regenerate icon PNGs, social preview images (scripts/images/render.mjs) and help page
# screenshots (scripts/images/help-shots.mjs).
cd "$(dirname "$0")/.." || exit 1
IMAGE=mcr.microsoft.com/playwright:v1.62.1-noble
PW_NODE_MODULES="${PW_NODE_MODULES:-$PWD/.cache/node_modules}"
[ -d "$PW_NODE_MODULES/playwright" ] || { echo "run scripts/browser-test.sh once first to install playwright"; exit 1; }
exec docker run --rm -u "$(id -u):$(id -g)" -v "$PWD":/w:ro -v "$PWD":/out -v "$PW_NODE_MODULES":/pw/node_modules:ro \
  -e PW_MODULE=/pw/node_modules/playwright -e HOME=/tmp -w /w "$IMAGE" sh -c \
  'python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1 & sleep 1; node scripts/images/render.mjs && node scripts/images/help-shots.mjs'
