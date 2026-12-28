# Jabili Restaurant

QR table ordering for Jabili Restaurant, Srikakulam. Guests scan the code on their table, order from their phone and follow the order until it is served.

## Pages

| Page | Who uses it | What it does |
|---|---|---|
| `/` | Guests | Menu, ordering, order status, waiter and bill requests |
| `/counter` | Counter (Windows computer) | Accept orders, follow them until served, pause phone ordering |
| `/captain` | Captain (tablet or phone) | Table calls, bill requests, mark food ready and served |
| `/admin` | Manager | Prices, dishes, sold-out items, publishing the menu, staff logins |
| `/tables` | Manager | Number of tables and QR codes |
| `/staff` | Staff | Links to all staff pages |

## Every day

1. Counter: open `/counter`, sign in and tap once to turn the sound on. Sign-in lasts 8 hours.
2. Keep the counter page open. Phone ordering closes about 45 seconds after it is closed. The captain's screen alone does not keep it open.
3. For each new order, tap **Accept order** and tell the kitchen.
4. The counter or the captain taps **Mark ready** when the food is cooked and **Mark served** when it reaches the table.
5. The captain answers waiter and bill requests with **On my way**.
6. Hide sold-out dishes in the manager workspace under **Today's availability**. They return at midnight.

## Logins

There are three: manager, counter and captain. The manager can open every screen. The manager sets the other two passwords in the manager workspace under **Staff logins**, and can sign out all counter or captain devices or turn a login off there.

## KOT printing

Off until the printer is ready. To start, connect the printer to the counter computer, open **KOT printing** on the counter page, print a test, then tick **Print a KOT when I accept an order**. The separate kitchen screen is switched off; it can be restored from the project history.

## Changing the menu

To change a price or dish: edit it in the manager workspace, save the draft, then choose **Review & publish**.

There is no online payment. Guests pay at the restaurant. If the internet is down, take orders on paper.

## For developers

Runs on Cloudflare Workers with a D1 database. New orders and status changes reach open pages at once through a small Durable Object (`cloudflare/live.js`), which stores nothing; if that connection drops, pages check on a timer instead.

    npm install
    npm test
    npx wrangler deploy

First-time setup on a new Cloudflare account: `bash cloudflare/setup.sh`. For a new account, first remove the `d1_databases` entry in `wrangler.jsonc`.

The manager password (`ADMIN_PASSWORD`, 16 or more characters) and `TABLES_SECRET` are Cloudflare secrets and are never stored in this repository. The counter and captain passwords are kept in the database only as keyed hashes. Changing `TABLES_SECRET` makes every printed QR code and both staff passwords stop working.
