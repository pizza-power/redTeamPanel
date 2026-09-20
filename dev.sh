#!/bin/bash
set -euo pipefail

# Local backend with live reload. Production/internal-network builds use ./build.sh.
cd "$(dirname "$0")/backend"

if ! command -v air >/dev/null 2>&1; then
  echo "==> Air not found on PATH, installing github.com/air-verse/air..."
  go install github.com/air-verse/air@latest
fi

AIR_BIN="$(command -v air || true)"
if [ -z "$AIR_BIN" ]; then
  AIR_BIN="$(go env GOPATH)/bin/air"
fi

echo "==> Starting backend with Air (live reload on .go changes)"
echo "    Frontend (separate): cd frontend && npm run dev"
echo "    Deploy build:        ./build.sh"
echo ""

exec "$AIR_BIN"
