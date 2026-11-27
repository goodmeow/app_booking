#!/usr/bin/env bash
# Install the build artifacts to /opt/360booking, install systemd and nginx, then
# start the service. Assumes build/ + package.json + package-lock.json are in the
# repo root of this host (the result of 03-build.sh), and 02-provision-database.sh has
# already been run. Run as root: sudo ./deploy/04-install-app.sh
set -euo pipefail

ENV_FILE="/etc/360booking/app.env"
[[ -f "$ENV_FILE" ]] || { echo "$ENV_FILE does not exist." >&2; exit 1; }
SKIP_NGINX="${SKIP_NGINX:-0}"
# shellcheck disable=SC1090
source "$ENV_FILE"
SERVER_PORT="${SERVER_PORT:-9091}"
[[ "$SERVER_PORT" =~ ^[0-9]+$ ]] && (( SERVER_PORT >= 1 && SERVER_PORT <= 65535 )) || {
  echo "Invalid SERVER_PORT: $SERVER_PORT" >&2; exit 1
}

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_ROOT="/opt/360booking"

[[ -d "$REPO_ROOT/build/client" ]] || { echo "build/client does not exist; run 03-build.sh." >&2; exit 1; }
[[ -f "$REPO_ROOT/build/server/server.bundle.cjs" ]] || { echo "build/server does not exist; run 03-build.sh." >&2; exit 1; }

mkdir -p "$APP_ROOT"

# The static client is served by nginx directly; the server bundle starts from
# /opt/360booking/server and looks for node_modules in its parent.
rsync -a --delete "$REPO_ROOT/build/client/" "$APP_ROOT/client/"
rsync -a --delete "$REPO_ROOT/build/server/" "$APP_ROOT/server/"
cp "$REPO_ROOT/package.json" "$REPO_ROOT/package-lock.json" "$APP_ROOT/"

# Runtime-only dependencies (the Webpack bundle excludes node_modules).
# Install as the service user so dependency lifecycle scripts never run as root,
# then lock ownership to root:360booking so the service cannot modify its own code.
chown -R 360booking:360booking "$APP_ROOT"
runuser -u 360booking -- env HOME=/home/360booking npm ci --omit=dev --prefix "$APP_ROOT" 2>/dev/null
chown -R root:360booking "$APP_ROOT"
chmod -R go-w "$APP_ROOT"

install -m 0644 "$REPO_ROOT/deploy/systemd/360booking-server.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now 360booking-server.service

if [[ "$SKIP_NGINX" == "1" ]]; then
  echo "SKIP_NGINX=1: nginx config not installed; use the external nginx."
else
  install -m 0644 "$REPO_ROOT/deploy/nginx/360booking.conf" /etc/nginx/sites-available/360booking.conf
  sed -i "s/127.0.0.1:9091/127.0.0.1:${SERVER_PORT}/g" /etc/nginx/sites-available/360booking.conf
  ln -sf /etc/nginx/sites-available/360booking.conf /etc/nginx/sites-enabled/360booking.conf
  rm -f /etc/nginx/sites-enabled/default
  nginx -t
  systemctl reload nginx
fi

systemctl status 360booking-server.service --no-pager | head -6
sync
# Health endpoint for probes: /api/health without a token.
http_code="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:${SERVER_PORT:-9091}/api/health || true)"
if [[ "$http_code" == "200" ]]; then
  echo "API hidup (respons 200)."
else
  echo "The API is not healthy (HTTP ${http_code:-000}); check: journalctl -u 360booking-server -n 30"
  exit 1
fi

# /api/health is a liveness endpoint; it does not query PostgreSQL.
if ! PGPASSWORD="${PGPASSWORD:-}" psql \
  -h "${PGHOST:-127.0.0.1}" -p "${PGPORT:-5432}" \
  -U "${PGUSER:?}" -d "${PGDATABASE:?}" \
  -Atqc "SELECT 1" >/dev/null 2>&1; then
  echo "Database check failed for ${PGUSER}@${PGHOST:-127.0.0.1}:${PGPORT:-5432}/${PGDATABASE}." >&2
  exit 1
fi
echo "Database check OK."
