# Jabili Restaurant

QR table ordering for Jabili Restaurant, Srikakulam. Guests scan the code on their table, order from their phone and follow the order until it is served.

## Pages

| Page | Who uses it | What it does |
|---|---|---|
| `/` | Guests | Menu, ordering, order status, waiter and bill requests |
| `/counter` | Counter (Windows computer) | Accept orders, follow them until served, pause phone ordering |
| `/captain` | Captain (tablet or phone) | Table calls, bill requests, mark food ready and served. Accepts orders when the counter page is closed |
| `/admin` | Manager | Prices, dishes, sold-out items, publishing the menu, staff logins |
| `/tables` | Manager | Number of tables and QR codes |
| `/staff` | Staff | Links to all staff pages |

## Every day

1. Open `/counter` or `/captain` and sign in. That opens phone ordering for the day. A counter or captain device stays signed in while it is in use, and for 16 hours after that. A manager sign-in lasts 16 hours.
2. The first time on each device, tap **Turn on alerts** and allow notifications. New orders then ring even when the page is closed. See **If the counter page is closed** below.
3. For each new order, tap **Accept order** and tell the kitchen.
4. The counter or the captain taps **Mark ready** when the food is cooked and **Mark served** when it reaches the table.
5. The captain answers waiter and bill requests with **On my way**.
6. For the bill, tap **See bill** on the request, or choose the table and tap its bill. It adds up every phone order at that table that is not paid yet. When the money is in, tap **Mark as paid** at the counter, so the next guests start from zero. A table marked **₹** has been served but not marked as paid. Untick orders when guests pay separately. Add taxes and anything ordered in person yourself.
7. Tapped **Mark served** by mistake? Open **History** and tap **Put back** within half an hour.
8. Hide sold-out dishes in the manager workspace under **Today's availability**. They return at 4 a.m.

## If the counter page is closed

Guests can still order. Nothing has to be switched over:

- Devices with alerts turned on ring for each new order. Tap the notification to open the order.
- New orders move to the captain's screen, with **Accept order**. The captain tells the kitchen. When the counter page opens again, orders go back to the counter.
- If the counter page is open but an order waits more than 2 minutes, the captain's device rings and the captain can accept it too.
- If no staff screen is open and no device has alerts, or nobody accepts for 2 minutes, the guest is asked to show the order to staff.

Phone ordering ends 6 hours after the last staff screen was closed, or at once with **Pause orders**. After pausing, use **Resume orders** to open it again.

Alerts need the internet and a signed-in device. On the Windows computer, Chrome or Edge must still be running, even if the page is closed. On an iPhone or iPad, open the captain page in Safari, tap **Share**, then **Add to Home Screen**. Open it from there, sign in once more and turn alerts on. The notification service only wakes the device; no order details pass through it.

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
