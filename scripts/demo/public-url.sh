#!/bin/zsh
# Public demo link: serves this machine's app at a temporary Cloudflare URL
# so stakeholders can use it from their own phone or laptop.
#
# Security (Architecture checklist, Ayaan, 29 Nov 2026):
#  - only the frontend port (4173) goes through the tunnel; /api is proxied
#    to localhost, the database, broker and mail catcher stay on localhost
#  - every data route needs a login; sign up is closed (ALLOW_REGISTRATION=false)
#  - a fresh random JWT_SECRET each time; demo account with demo data only
#  - the tunnel stops by itself after PUBLIC_DEMO_HOURS (default 3)
#
# Needs: PostgreSQL, the MQTT broker and the Analytics service already running
# (see backend/README.md), backend/.env filled in, Homebrew for cloudflared.
#
# Usage: scripts/demo/public-url.sh <demo email> <demo password>
set -u
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
LOGS="${PUBLIC_DEMO_LOGS:-$REPO/.public-demo}"
HOURS="${PUBLIC_DEMO_HOURS:-3}"
EMAIL="${1:?demo email}"
PASSWORD="${2:?demo password (12+ characters)}"
mkdir -p "$LOGS"

stop_pid() { [ -f "$LOGS/$1.pid" ] && kill "$(cat "$LOGS/$1.pid")" 2>/dev/null; rm -f "$LOGS/$1.pid"; }

echo "== cloudflared"
command -v cloudflared >/dev/null || brew install cloudflared || exit 1

echo "== build the frontend for one origin (/api)"
cd "$REPO/frontend" && VITE_API_BASE_URL=/api npm run build >"$LOGS/build.log" 2>&1 || { echo "build failed, see $LOGS/build.log"; exit 1; }

echo "== restart the backend with a fresh secret and sign up closed"
stop_pid backend
lsof -ti tcp:3000 | xargs kill 2>/dev/null; sleep 1
cd "$REPO/backend"
JWT_SECRET="$(openssl rand -hex 48)" ALLOW_REGISTRATION=false \
  nohup node src/server.js >"$LOGS/backend.log" 2>&1 & echo $! >"$LOGS/backend.pid"
for i in {1..30}; do curl -fsS localhost:3000/ready >/dev/null 2>&1 && break; sleep 1; done

echo "== demo account"
node scripts/create-demo-user.js "$EMAIL" "$PASSWORD" || exit 1

echo "== serve the built app on 4173"
stop_pid preview
cd "$REPO/frontend" && nohup npm run preview >"$LOGS/preview.log" 2>&1 & echo $! >"$LOGS/preview.pid"
for i in {1..30}; do curl -fsS localhost:4173 >/dev/null 2>&1 && break; sleep 1; done

echo "== tunnel"
stop_pid tunnel
nohup cloudflared tunnel --no-autoupdate --url http://localhost:4173 >"$LOGS/tunnel.log" 2>&1 & echo $! >"$LOGS/tunnel.pid"
URL=""
for i in {1..60}; do
  URL="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOGS/tunnel.log" | head -1)"
  [ -n "$URL" ] && break; sleep 1
done
[ -z "$URL" ] && { echo "no tunnel URL, see $LOGS/tunnel.log"; exit 1; }
echo "$URL" >"$LOGS/url.txt"

# Switch the tunnel off by itself when the demo window is over.
( sleep $((HOURS * 3600)); kill "$(cat "$LOGS/tunnel.pid" 2>/dev/null)" 2>/dev/null; echo "tunnel stopped after ${HOURS}h" >>"$LOGS/tunnel.log" ) >/dev/null 2>&1 &

echo "PUBLIC_URL $URL"
echo "Account $EMAIL (sign up closed, MFA off for this account). Stops in ${HOURS}h."
