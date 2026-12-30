#!/bin/sh
# Serve the site and run tests/browser.mjs and tests/browser-more.mjs in the Playwright Docker image.
# The image ships the browsers; the matching playwright npm package is installed once into
# .cache/ (or set PW_NODE_MODULES to a node_modules folder that already has playwright 1.62.1).
cd "$(dirname "$0")/.." || exit 1
IMAGE=mcr.microsoft.com/playwright:v1.62.1-noble
if [ -z "$PW_NODE_MODULES" ]; then
  PW_NODE_MODULES="$PWD/.cache/node_modules"
  if [ ! -d "$PW_NODE_MODULES/playwright" ]; then
    mkdir -p .cache
    docker run --rm -u "$(id -u):$(id -g)" -v "$PWD/.cache":/c -e HOME=/tmp -e PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
      "$IMAGE" npm install --prefix /c --no-save --no-audit --no-fund playwright@1.62.1 >/dev/null || exit 1
  fi
fi
SHOTS_DIR="${SHOTS_DIR:-$PWD/.shots}"
mkdir -p "$SHOTS_DIR"
exec docker run --rm -u "$(id -u):$(id -g)" -v "$PWD":/w:ro -v "$PW_NODE_MODULES":/pw/node_modules:ro -v "$SHOTS_DIR":/shots \
  -e PW_MODULE=/pw/node_modules/playwright -e SHOTS_DIR=/shots -e HOME=/tmp -w /w \
  "$IMAGE" sh -c 'python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1 & sleep 1; node tests/browser.mjs && node tests/browser-more.mjs'
