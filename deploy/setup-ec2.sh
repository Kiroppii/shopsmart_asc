#!/usr/bin/env bash
# One-time preparation of a fresh Ubuntu 24.04 EC2 instance for ShopSmart.
# Run from the unzipped release folder:   sudo bash deploy/setup-ec2.sh <your-hostname>
# Example hostname for Elastic IP 13.250.10.20:   13-250-10-20.sslip.io
# Safe to run again: it keeps an existing database password and env file.
set -euo pipefail

HOST_NAME="${1:-}"
if [[ -z "$HOST_NAME" ]]; then
  echo "Usage: sudo bash deploy/setup-ec2.sh <hostname, e.g. 13-250-10-20.sslip.io>" >&2
  exit 1
fi
if [[ $EUID -ne 0 ]]; then echo "Run with sudo." >&2; exit 1; fi
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "==> 1/7 Swap file (a small instance needs it for npm install and the Vite build)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> 2/7 System packages and PostgreSQL"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg unzip rsync postgresql debian-keyring debian-archive-keyring apt-transport-https

echo "==> 3/7 Node.js 22 LTS (matches .nvmrc)"
if ! node --version 2>/dev/null | grep -q '^v22\.'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node --version

echo "==> 4/7 Caddy web server (automatic HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi

echo "==> 5/7 App user and folders"
id shopsmart >/dev/null 2>&1 || useradd --system --create-home --home-dir /opt/shopsmart --shell /usr/sbin/nologin shopsmart
mkdir -p /opt/shopsmart/releases /var/www/shopsmart /etc/shopsmart /var/log/caddy
chown -R shopsmart:shopsmart /opt/shopsmart
chown caddy:caddy /var/log/caddy

echo "==> 6/7 Database and server-only settings"
# PostgreSQL on Ubuntu listens on localhost only by default; it is not reachable from the internet.
if [[ ! -f /etc/shopsmart/api.env ]]; then
  DB_PASSWORD="$(openssl rand -hex 24)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'shopsmart_user') THEN
    CREATE ROLE shopsmart_user LOGIN PASSWORD '${DB_PASSWORD}';
  ELSE
    ALTER ROLE shopsmart_user WITH LOGIN PASSWORD '${DB_PASSWORD}';
  END IF;
END \$\$;
SQL
  sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='shopsmart'" | grep -q 1 \
    || sudo -u postgres createdb -O shopsmart_user shopsmart
  sed -e "s/__SHOPSMART_HOST__/${HOST_NAME}/g" -e "s/__DB_PASSWORD__/${DB_PASSWORD}/g" "$HERE/api.env.template" > /etc/shopsmart/api.env
  chmod 600 /etc/shopsmart/api.env && chown root:root /etc/shopsmart/api.env
  echo "    Created /etc/shopsmart/api.env (database password generated; it is not printed)."
else
  sed -i "s#^FRONTEND_URL=.*#FRONTEND_URL=https://${HOST_NAME}#" /etc/shopsmart/api.env
  echo "    Kept existing /etc/shopsmart/api.env (updated FRONTEND_URL only)."
fi

echo "==> 7/7 Caddy site and API service"
sed "s/__SHOPSMART_HOST__/${HOST_NAME}/g" "$HERE/Caddyfile.template" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
# validate runs as root and may create the access log as root; Caddy runs as "caddy" and must own it.
touch /var/log/caddy/shopsmart-access.log
chown -R caddy:caddy /var/log/caddy
cp "$HERE/shopsmart-api.service" /etc/systemd/system/shopsmart-api.service
systemctl daemon-reload
systemctl enable postgresql caddy shopsmart-api >/dev/null
systemctl reload-or-restart caddy

echo
echo "Setup finished for https://${HOST_NAME}"
echo "Next: sudo bash deploy/deploy.sh ~/shopsmart-release.zip --seed   (first deploy only uses --seed)"
