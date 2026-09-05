#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

cd "${ROOT_DIR}"
echo "📦 Building frontend locally..."
(cd frontend && npm install && npm run build)

echo "📦 Building Docker images..."
docker compose build "$@"
