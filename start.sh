#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18+ not found. Install from https://nodejs.org/"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  npm install
fi

(sleep 2 && (command -v xdg-open >/dev/null && xdg-open http://localhost:5173 || command -v open >/dev/null && open http://localhost:5173 || true)) &
npm run dev
