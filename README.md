# Jabili Restaurant

QR table ordering for Jabili Restaurant, Srikakulam. Guests scan the code on their table, order from their phone and follow the order until it is served.

## Pages

| Page | Who uses it | What it does |
|---|---|---|
| `/` | Guests | Menu, ordering, order status, waiter and bill requests |
| `/orders` | Manager | Order desk: check new orders, print the KOT, mark ready and served |
| `/kitchen` | Kitchen (optional) | Live order board, KOT printing |
| `/admin` | Manager | Prices, dishes, sold-out items, publishing the menu |
| `/tables` | Manager | Number of tables and QR codes |
| `/staff` | Staff | Links to all staff pages |

## Every day

1. Open the order desk, sign in and tap once to turn the sound on. Sign-in lasts 8 hours.
2. Keep the page open. Ordering stops after about 45 seconds if neither the order desk nor the kitchen page is open.
3. For each new order, check it and tap **Print KOT & send to kitchen**. Close the print window straight away.
4. Tap **Mark ready** when the food is cooked and **Mark served** when it reaches the table.
5. If a ticket did not print, tap **Reprint KOT**.
6. Hide sold-out dishes in the manager workspace under **Today's availability**. They return at midnight.

To change a price or dish: edit it in the manager workspace, save the draft, then choose **Review & publish**.

There is no online payment. Guests pay at the restaurant. If the internet is down, take orders on paper.

## For developers

Runs on Cloudflare Workers with a D1 database.

    npm install
    npm test
    npx wrangler deploy

First-time setup on a new Cloudflare account: `bash cloudflare/setup.sh`. For a new account, first remove the `d1_databases` entry in `wrangler.jsonc`.

Staff passwords (`ADMIN_PASSWORD`, `KITCHEN_PASSWORD`, 16 or more characters each) and `TABLES_SECRET` are Cloudflare secrets and are never stored in this repository. Changing `TABLES_SECRET` makes every printed QR code stop working.
