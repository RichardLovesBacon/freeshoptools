#!/bin/sh
# Run unit tests in the Playwright image (it ships Node), so nothing needs installing.
cd "$(dirname "$0")/.." || exit 1
exec docker run --rm -u "$(id -u):$(id -g)" -v "$PWD":/w -w /w \
  mcr.microsoft.com/playwright:v1.62.1-noble sh -c 'node --test tests/*.test.mjs'
