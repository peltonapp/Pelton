#!/bin/sh
# Builds the frontend into frontend/dist when it is missing or older than any
# of its sources. The phone builds embed frontend/dist like the desktop one.
set -eu

FRONTEND="$(cd "$(dirname "$0")/../frontend" && pwd)"
cd "$FRONTEND"

STAMP=dist/index.html
if [ -f "$STAMP" ]; then
  newer="$(find src bindings public index.html package.json pnpm-lock.yaml \
    vite.config.ts svelte.config.js tsconfig.json -newer "$STAMP" -print 2>/dev/null | head -n 1)"
  if [ -z "$newer" ]; then
    exit 0
  fi
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "error: pnpm is not on PATH; it is needed to build the frontend" >&2
  exit 1
fi
if [ ! -d node_modules ]; then
  pnpm install --frozen-lockfile
fi
pnpm run build
