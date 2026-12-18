#!/bin/zsh
# Stops the public demo link: the tunnel first, then the preview server.
# The backend keeps running for local use.
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
LOGS="${PUBLIC_DEMO_LOGS:-$REPO/.public-demo}"
for name in tunnel preview; do
  [ -f "$LOGS/$name.pid" ] && kill "$(cat "$LOGS/$name.pid")" 2>/dev/null && echo "stopped $name"
  rm -f "$LOGS/$name.pid"
done
pkill -f "cloudflared tunnel --no-autoupdate --url http://localhost:4173" 2>/dev/null
rm -f "$LOGS/url.txt"
echo "Public link is off."
