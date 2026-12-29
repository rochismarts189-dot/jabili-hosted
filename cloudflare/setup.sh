#!/bin/bash
# One-time setup, run by the site's owner: signs in to Cloudflare, adds the free database, publishes the site
# and sets the manager password. It goes straight to Cloudflare and is not shown or saved on this computer.
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_HIDE_BANNER=true WRANGLER_SEND_METRICS=false
wr() { npx --yes wrangler@4.177.0 "$@"; }
stop() { echo "  $1"; exit 1; }
ask() {
  local again
  while true; do
    read -rsp "$1: " REPLY_VALUE; echo
    if [ ${#REPLY_VALUE} -lt 16 ]; then echo "  Too short: use at least 16 characters."; continue; fi
    read -rsp "Type it again: " again; echo
    [ "$REPLY_VALUE" = "$again" ] && return
    echo "  They did not match. Try again."
  done
}

echo; echo "Step 1 of 4: sign in to Cloudflare"
who=$(wr whoami 2>&1) || true
if [[ $who == *"not authenticated"* ]]; then
  echo "  Your browser will open. Sign in or create a free account, then click Allow."
  wr login || stop "Sign-in did not finish. Run this again."
else echo "  Already signed in."; fi

echo; echo "Step 2 of 4: free database"
if grep -q '"database_id"' wrangler.jsonc; then echo "  Already added."; else
  wr d1 create jabili-orders --location apac --binding DB --update-config || stop "The database was not created. Send the message above to your developer."
  grep -q '"database_id"' wrangler.jsonc || stop "The database is not linked yet. Contact your developer."
fi
tables=$(wr d1 execute jabili-orders --remote --json --command "SELECT name,sql FROM sqlite_master WHERE type='table'" 2>&1) || stop "Could not reach the database. Run this again."
[[ $tables == *'"tickets"'* ]] || wr d1 execute jabili-orders --remote --yes --file drizzle/0000_restaurant.sql >/dev/null || stop "The tables were not created. Contact your developer."
[[ $tables == *'"calls"'* ]] || wr d1 execute jabili-orders --remote --yes --file drizzle/0002_calls.sql >/dev/null || stop "The tables were not created. Contact your developer."
[[ $tables == *"seats INTEGER"* ]] || wr d1 execute jabili-orders --remote --yes --file drizzle/0004_table_count.sql >/dev/null || stop "The tables were not updated. Contact your developer."
[[ $tables == *staff_logins* ]] || wr d1 execute jabili-orders --remote --yes --file drizzle/0005_staff_logins.sql >/dev/null || stop "The tables were not updated. Contact your developer."
[[ $tables == *last_staff* ]] || wr d1 execute jabili-orders --remote --yes --file drizzle/0006_alerts.sql >/dev/null || stop "The tables were not updated. Contact your developer."
[[ $tables == *"paid INTEGER"* ]] || wr d1 execute jabili-orders --remote --yes --file drizzle/0007_paid.sql >/dev/null || stop "The tables were not updated. Contact your developer."
echo "  Tables are ready."

echo; echo "Step 3 of 4: publish the site"
echo "  If it asks for a workers.dev name, choose a short one. It becomes part of the web address."
wr deploy || stop "Publishing did not finish. Send the message above to your developer."

echo; echo "Step 4 of 4: manager password. Nothing appears while you type; that is normal."
names=$(wr secret list 2>&1) || stop "Could not check the settings. Run this again."
if [[ $names == *ADMIN_PASSWORD* && $names == *TABLES_SECRET* ]]; then echo "  Already added."; else
  ask "New manager password (16+ characters)"; manager=$REPLY_VALUE
  # Signs the table codes. Changing it later would stop printed QR codes from working, so it is only set once.
  table=""; [[ $names == *TABLES_SECRET* ]] || table=$(openssl rand -hex 32)
  printf '%s\n%s\n' "$manager" "$table" | node -e 'const [a,t]=require("fs").readFileSync(0,"utf8").split("\n");console.log(JSON.stringify({ADMIN_PASSWORD:a,...(t&&{TABLES_SECRET:t})}))' | wr secret bulk >/dev/null || stop "The password was not saved. Run this again."
  echo "  Password saved. Set the counter and captain passwords in the manager workspace, under Staff logins."
fi
echo; echo "All set."
