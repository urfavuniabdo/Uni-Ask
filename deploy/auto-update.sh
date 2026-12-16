#!/usr/bin/env bash
# Pull the latest main branch and rebuild/restart UniAsk when it changes.
# Run by the uniask-updater systemd timer, or manually on the server.
set -euo pipefail

REPO_DIR="${UNIASK_REPO_DIR:-/opt/uniask}"
BRANCH="main"
STATE_DIR="/var/lib/uniask"
DEPLOYED_FILE="$STATE_DIR/deployed-rev"
FAILED_FILE="$STATE_DIR/failed-rev"
LOCK_FILE="/run/uniask-auto-update.lock"

mkdir -p "$STATE_DIR"
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  exit 0
fi

cd "$REPO_DIR"
echo "[$(date -u +%FT%TZ)] Checking origin/$BRANCH ..."
git fetch --quiet origin "$BRANCH"
REMOTE="$(git rev-parse "origin/$BRANCH")"
DEPLOYED="$(cat "$DEPLOYED_FILE" 2>/dev/null || true)"
FAILED="$(cat "$FAILED_FILE" 2>/dev/null || true)"

if [ "$REMOTE" = "$DEPLOYED" ]; then
  exit 0
fi
if [ "$REMOTE" = "$FAILED" ]; then
  exit 0
fi

echo "[$(date -u +%FT%TZ)] New commit $REMOTE — pulling and rebuilding"
git checkout -q -B "$BRANCH" "origin/$BRANCH"
git reset --hard "$REMOTE" >/dev/null

if docker compose up -d --build --remove-orphans; then
  echo "$REMOTE" > "$DEPLOYED_FILE"
  rm -f "$FAILED_FILE"
  echo "[$(date -u +%FT%TZ)] Deployed $REMOTE"
else
  echo "$REMOTE" > "$FAILED_FILE"
  echo "[$(date -u +%FT%TZ)] Build/deploy FAILED for $REMOTE" >&2
  exit 1
fi
