#!/usr/bin/env bash
# Installs one ShopSmart release on the EC2 host.
#   sudo bash deploy/deploy.sh ~/shopsmart-release.zip          # normal release
#   sudo bash deploy/deploy.sh ~/shopsmart-release.zip --seed   # first release: also load the 6 sample products
# The zip comes from `git archive` on your PC, so it holds exactly one commit (no .env, no node_modules).
# Order matters: install -> generate client -> migrate deploy -> build -> switch -> restart -> health check.
set -euo pipefail

ZIP="${1:-}"
SEED="${2:-}"
if [[ -z "$ZIP" || ! -f "$ZIP" ]]; then echo "Usage: sudo bash deploy/deploy.sh <release.zip> [--seed]" >&2; exit 1; fi
if [[ $EUID -ne 0 ]]; then echo "Run with sudo." >&2; exit 1; fi
if [[ ! -f /etc/shopsmart/api.env ]]; then echo "Run deploy/setup-ec2.sh first." >&2; exit 1; fi

STAMP="$(date +%Y%m%d-%H%M%S)"
RELEASE="/opt/shopsmart/releases/$STAMP"
# git archive stores the commit id as the zip comment; record it as the code version.
COMMIT="$(unzip -z "$ZIP" | grep -Eo '^[0-9a-f]{40}$' || true)"
as_app() { sudo -u shopsmart -H "$@"; }
with_env() { set -a; source /etc/shopsmart/api.env; set +a; }

echo "==> Unpacking release $STAMP (commit ${COMMIT:-unknown})"
mkdir -p "$RELEASE"
unzip -q "$ZIP" -d "$RELEASE"
printf 'release=%s\ncommit=%s\ndeployed_at=%s\n' "$STAMP" "${COMMIT:-unknown}" "$(date -Is)" > "$RELEASE/RELEASE.txt"
chown -R shopsmart:shopsmart "$RELEASE"

echo "==> Installing dependencies (npm ci)"
cd "$RELEASE"
as_app npm ci --no-audit --no-fund

echo "==> Generating Prisma client"
as_app npm run db:generate

echo "==> Applying committed migrations (prisma migrate deploy: never resets data)"
( with_env; cd backend && sudo -u shopsmart -H env DATABASE_URL="$DATABASE_URL" npx prisma migrate deploy )

if [[ "$SEED" == "--seed" ]]; then
  echo "==> Seeding sample products (skips automatically if products already exist)"
  ( with_env; cd backend && sudo -u shopsmart -H env DATABASE_URL="$DATABASE_URL" node prisma/seed.js )
fi

echo "==> Building the frontend (no frontend/.env on the server, so the bundle calls /api on this site)"
as_app npm run build

if grep -rqE 'postgresql://|GEMINI_API_KEY|AIza|AQ\.Ab' frontend/dist; then
  echo "STOP: the frontend build contains something that looks like a secret. Not deploying." >&2
  exit 1
fi

echo "==> Switching to the new release"
rsync -a --delete frontend/dist/ /var/www/shopsmart/
ln -sfn "$RELEASE" /opt/shopsmart/app
systemctl restart shopsmart-api

echo "==> Health check"
for _ in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:3000/api/health; then
    echo
    echo "Deployed $STAMP (commit ${COMMIT:-unknown})."
    # Keep the three newest releases for a quick rollback; remove older ones.
    ls -1dt /opt/shopsmart/releases/* | tail -n +4 | xargs -r rm -rf
    exit 0
  fi
  sleep 2
done
echo "Health check failed. Recent API log:" >&2
journalctl -u shopsmart-api -n 40 --no-pager >&2
exit 1
