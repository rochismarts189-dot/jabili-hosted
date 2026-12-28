#!/bin/bash
# One-time setup, run by the site's owner: adds the free database and the staff passwords to Vercel.
# Passwords go straight to Vercel. They are not shown, saved on this computer or added to the code.
set -euo pipefail
cd "$(dirname "$0")/.."
has() { local names; names=$(vercel env ls production 2>/dev/null) || true; [[ $names == *"$1"* ]]; }
save() { printf '%s' "$2" | vercel env add "$1" --environment production --sensitive >/dev/null 2>&1 && echo "  Saved $1" || { echo "  Could not save $1. Run this again."; exit 1; }; }
ask() {
  local again
  while true; do
    read -rsp "$1: " REPLY_VALUE; echo
    if [ ${#REPLY_VALUE} -lt 16 ]; then echo "  Too short: use at least 16 characters."; continue; fi
    if [ "$REPLY_VALUE" = "${2:-}" ]; then echo "  Use a different password from the manager one."; continue; fi
    read -rsp "Type it again: " again; echo
    [ "$REPLY_VALUE" = "$again" ] && return
    echo "  They did not match. Try again."
  done
}

echo; echo "Step 1 of 2: free database (Turso Starter, 0 dollars a month, Mumbai)"
if has TURSO_DATABASE_URL; then echo "  Already added."; else
  echo "  Read and accept Turso's terms if asked. If it asks for a card, press Ctrl-C to stop."
  vercel integration add tursocloud --name jabili-orders --meta region=bom1 --billing-plan starter --environment production --no-env-pull
  has TURSO_DATABASE_URL || { echo "  The database is not connected yet. Finish it in the browser, then run this again."; exit 1; }
fi

echo; echo "Step 2 of 2: staff passwords. Nothing appears while you type; that is normal."
if has ADMIN_PASSWORD && has KITCHEN_PASSWORD; then echo "  Already added."; else
  ask "New manager password (16+ characters)"; manager=$REPLY_VALUE
  ask "New kitchen password (16+ characters)" "$manager"; kitchen=$REPLY_VALUE
  has ADMIN_PASSWORD && vercel env rm ADMIN_PASSWORD production --yes >/dev/null 2>&1
  has KITCHEN_PASSWORD && vercel env rm KITCHEN_PASSWORD production --yes >/dev/null 2>&1
  save ADMIN_PASSWORD "$manager"; save KITCHEN_PASSWORD "$kitchen"
fi
# Signs the table codes. Changing it later would stop printed QR codes from working.
has TABLES_SECRET || save TABLES_SECRET "$(openssl rand -hex 32)"
echo; echo "All set."
