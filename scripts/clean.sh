#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

cd "${ROOT_DIR}"
echo "🧹 Cleaning up containers, networks, volumes, and dangling images..."
docker compose down --volumes --remove-orphans
docker system prune -f

echo "🧹 Cleaning frontend cache..."
rm -rf frontend/node_modules/.cache

echo "🧹 Cleaning backends Python cache..."
find backends -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true
find backends -type d -name ".pytest_cache" -exec rm -rf {} + 2>/dev/null || true

echo "✨ Clean completed!"
