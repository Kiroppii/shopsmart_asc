# ShopSmart hosted test record (AWS EC2)

| Item | Value |
| --- | --- |
| Site | https://16-176-124-218.sslip.io |
| Host | EC2 `i-08a27457f6880565b`, Ubuntu 24.04, Region `ap-southeast-2` (Sydney), Elastic IP `16.176.124.218` |
| Release | `20261120-162637`, commit `c77d2f9fb8c2225491643549163880ce13229a61` |
| Frontend bundle | `index-BBPAYQPi.js` |
| AI provider | `AI_PROVIDER=none` (catalog rules; labeled in the UI) |
| Tested | 2026-11-20 16:36–16:48 UTC (2026-11-21 00:36–00:48 PHT), fresh browser session, fictional data only (accounts Vex and Saint, @example.com) |

## Results

| # | Check | Expected (written before running) | Observed | Result | Evidence |
| --- | --- | --- | --- | --- | --- |
| 1 | Direct load of a React route (`/cart`) | App loads, not a 404 | `https://16-176-124-218.sslip.io/cart` loaded the SPA; heading "Shopping cart" | Pass | 03-cart-quantities-and-total.jpg |
| 2 | HTTPS API health | `200 {"status":"ok","database":"ok"}` | `200 {"status":"ok","database":"ok"}` over HTTPS | Pass | 02-api-health-200.jpg |
| 3 | Catalog, search, cart | 6 products; "keyboard" finds the keyboard; totals correct | 6 products; search returned "Compact Mechanical Keyboard ₱1,850 (stock 8)"; cart Wireless Mouse ×2 (₱1,300) + Keyboard ×1 (₱1,850) = 3 items, ₱3,150 | Pass | 03-cart-quantities-and-total.jpg |
| 4a | Guest refused private data | `401 AUTH_REQUIRED` for `/api/orders/1` and `/api/orders`; checkout asks to sign in | `/api/orders/1` → 401 `AUTH_REQUIRED` "Please sign in first."; `/api/orders` → 401; checkout shows "Sign in to place your order" | Pass | 04a-guest-api-orders-1-401.jpg, 04a-guest-checkout-requires-sign-in.jpg |
| 4b | Owner can read own order | Order created; owner sees it (200) | Account **Vex** (`vex@example.com`) placed order #1 (Wireless Mouse ×1, ₱650.00, fictional address). `/orders/1` shows it; `/api/orders/1` → 200 for Vex; My account lists 1 order | Pass | 04b-vex-order-placed.jpg, 04b-vex-owner-sees-order-1.jpg, 04b-vex-my-account-orders.jpg |
| 4c | Other customer denied | `404 ORDER_NOT_FOUND` on page and direct API request | Account **Saint** (`saint@example.com`), signed in, has 0 orders. `/orders/1` shows "Order could not be found."; direct `GET /api/orders/1` → 404 `ORDER_NOT_FOUND` | Pass | 04c-saint-opens-vex-order-page-denied.jpg, 04c-saint-api-orders-1-404.jpg |
| 5 | Excess quantity refused | `409` "Only N unit(s)…"; stock unchanged | As Saint, direct `POST /api/orders` for Laptop Stand ×14 (stock 9) → 409 `INSUFFICIENT_STOCK` "Only 9 unit(s) of Laptop Stand are available."; stock still 9; Saint still has 0 orders. (The cart page itself caps quantity at stock, so the server check was tested directly.) | Pass | (API result recorded here) |
| 6 | Assistant grounded + no-match | Keyboard question links a real product; bicycles → clear no-match; label shows rules | Keyboard: "Compact Mechanical Keyboard (₱1,850, 8 in stock)", 1 source, link shown, label "Answer from catalog rules". Bicycles: "I could not find an active, in-stock ShopSmart product…", 0 sources | Pass | 06a-assistant-keyboard-match.jpg, 06b-assistant-no-match.jpg |
| 7 | Restart persistence | Data and orders survive `systemctl restart shopsmart-api` | API restarted at 16:49 and 16:51 UTC; health `200 {"status":"ok","database":"ok"}` right after. At 16:53 UTC Saint was still signed in (sessions are stored in PostgreSQL) and Wireless Mouse stock was 11 (12 minus Vex's order #1), so the saved order's effect persisted | Pass | 07-08-restart-health-and-logs.png |
| 8 | Logs without secrets | Request lines and trace IDs only | `journalctl -u shopsmart-api -n 30`: method, path, status, time, plus start/stop lines. The 404s for Saint, the 409 and the 204 logout are traceable; no passwords, cookies, keys or `DATABASE_URL` | Pass | 07-08-restart-health-and-logs.png |
| 9 | Session cookie flags | `shopsmart_session` HttpOnly, Secure, SameSite=Lax | DevTools shows `shopsmart_session`, Path `/`, HttpOnly ✓, Secure ✓, SameSite Lax, 7-day expiry. Also, `document.cookie` was empty while signed in | Pass | 09-session-cookie-flags-redacted.png (value blacked out) |
| 10 | No secrets in browser files | Bundle has no `postgresql`, `GEMINI`, `DATABASE_URL`, `localhost:3000` | Scanned `index-BBPAYQPi.js` (284,216 bytes): all four absent; uses `/api` | Pass | (scan result recorded here) |
| 11 | Credits within plan | Usage within plan | _to be completed (Billing console)_ | Pending | |

## Defects found during hosting and retests

| ID | Symptom | Cause | Fix | Retest |
| --- | --- | --- | --- | --- |
| HOST-01 | Caddy failed to start: `open /var/log/caddy/shopsmart-access.log: permission denied` | `caddy validate` ran as root and created the log file owned by root | `chown caddy:caddy` on the log; `setup-ec2.sh` now does this after validation | Caddy active; site served over HTTPS |
| HOST-02 | Hosted page: "Could not reach the ShopSmart server" | Release built from a commit where `api.js` fell back to `http://localhost:3000/api` | Production build defaults to `/api` (`import.meta.env.PROD`); redeployed commit `c77d2f9` | Products load; bundle scan shows no `localhost:3000` (check 10) |
| OBS-01 (pre-existing, not fixed) | In the cart, clearing the quantity box to type a new number removes the item ("Item removed from cart.") | The quantity field treats an empty value as 0, and 0 removes the item | Not changed in this release; candidate improvement: ignore empty input until the field loses focus | obs-cart-quantity-field-clears-item.jpg |
