# ShopSmart hosted test record (Azure VM)

| Item | Value |
| --- | --- |
| Site | https://shopsmart-kian.indonesiacentral.cloudapp.azure.com |
| Host | Azure VM `shopsmart-vm`, Standard_B2ats_v2, Ubuntu 24.04 LTS, Region **Indonesia Central** (zone 1), resource group `shopsmart-rg` |
| Public IP | `70.153.143.101` (static) |
| Subscription | Azure for Students |
| Release | `20261126-072436`, commit `3a1adff45d86c65c2ae2212528884805e6ce8f79` |
| Frontend bundle | `index-BBPAYQPi.js` |
| AI provider | `AI_PROVIDER=none` (catalog rules; labeled in the UI) |
| Tested | 2026-11-26 07:26–07:34 UTC (15:26–15:34 PHT), fictional data only (accounts Vex and Saint, @example.com) |
| Why Azure | The AWS account used for the first hosted release (commit `c77d2f9`, all 11 checks passed on 2026-11-21) was suspended pending ID verification; the instructor asked for the deployment on Azure. Same scripts and design; see `docs/DEPLOY_AZURE.md`. |

## Results

| # | Check | Expected (written before running) | Observed | Result | Evidence |
| --- | --- | --- | --- | --- | --- |
| 1 | Direct load of a React route (`/cart`) | App loads, not a 404 | `/cart` loaded the SPA; heading "Shopping cart" | Pass | 03-cart-quantities-and-total.jpg |
| 2 | HTTPS API health; HTTP redirects | `200 {"status":"ok","database":"ok"}`; `http://` → `308` to `https://` | Health `200 {"status":"ok","database":"ok"}` over HTTPS. `curl.exe -I http://…` → `HTTP/1.1 308 Permanent Redirect`, `Location: https://shopsmart-kian.indonesiacentral.cloudapp.azure.com/`, `Server: Caddy` | Pass | 02-api-health-200.jpg, 02-http-308-redirect.png |
| 3 | Catalog, search, cart | 6 products; "keyboard" finds the keyboard; totals correct | 6 products; search returned "Compact Mechanical Keyboard ₱1,850 (stock 8)"; cart Wireless Mouse ×2 (₱1,300) + Keyboard ×1 (₱1,850) = 3 items, ₱3,150 | Pass | 03-cart-quantities-and-total.jpg |
| 4a | Guest refused private data | `401 AUTH_REQUIRED`; checkout asks to sign in | `/api/orders/1` → 401 `AUTH_REQUIRED`; `/api/orders` → 401; checkout shows "Sign in to place your order" | Pass | 04a-guest-api-orders-1-401.jpg, 04a-guest-checkout-requires-sign-in.jpg |
| 4b | Owner can read own order | Order created; owner sees it (200) | Vex placed order #1 (Wireless Mouse ×1, ₱650.00, fictional address); `/orders/1` shows it; `/api/orders/1` → 200 for Vex; My account lists it | Pass | 04b-vex-order-placed.jpg, 04b-vex-owner-sees-order-1.jpg, 04b-vex-my-account-orders.jpg |
| 4c | Other customer denied | `404 ORDER_NOT_FOUND` on page and direct API request | Saint (0 orders) opening `/orders/1`: "Order could not be found."; `GET /api/orders/1` → 404 `ORDER_NOT_FOUND` | Pass | 04c-saint-opens-vex-order-page-denied.jpg, 04c-saint-api-orders-1-404.jpg |
| 5 | Excess quantity refused | `409` "Only N unit(s)…"; stock unchanged | As Saint, `POST /api/orders` Laptop Stand ×14 (stock 9) → 409 `INSUFFICIENT_STOCK` "Only 9 unit(s) of Laptop Stand are available."; stock still 9; Saint 0 orders. (The cart page caps quantity at stock, so the server check was tested directly.) | Pass | (API result recorded here) |
| 6 | Assistant grounded + no-match | Keyboard question links a real product; bicycles → clear no-match; label shows rules | Keyboard: Compact Mechanical Keyboard (₱1,850, 8 in stock), 1 source, label "Answer from catalog rules". Bicycles: "I could not find an active, in-stock ShopSmart product…", 0 sources | Pass | 06a-assistant-keyboard-match.jpg, 06b-assistant-no-match.jpg |
| 7 | Restart persistence | Data survives `systemctl restart shopsmart-api` | API restarted 07:40:04 UTC; health `200 ok` right after. At 07:43 UTC Saint was still signed in (sessions stored in PostgreSQL) and Wireless Mouse stock was 11 (12 minus Vex's order #1) | Pass | 07-08-restart-health-and-logs.png |
| 8 | Logs without secrets | Request lines only | `journalctl -u shopsmart-api -n 30`: method, path, status and time only (e.g. `POST /api/orders 201`, `GET /api/orders/1 404`, `POST /api/orders 409`, `POST /api/auth/logout 204`) plus restart lines; no passwords, cookies, keys or `DATABASE_URL` | Pass | 07-08-restart-health-and-logs.png |
| 9 | Session cookie flags | HttpOnly, Secure, SameSite=Lax | HttpOnly confirmed: while Vex was signed in and `/api/orders/1` returned 200, `document.cookie` was empty. Secure/SameSite: _confirm in DevTools_ | Partial | |
| 10 | No secrets in browser files | No `postgresql`, `GEMINI`, `DATABASE_URL`, `localhost:3000` | Scanned `index-BBPAYQPi.js` (284,216 bytes): all four absent | Pass | (scan result recorded here) |
| 11 | Credits within plan | Usage within the student offer | Before deployment: Azure for Students, US$100 of $100 available, expires 11/26/2027, November costs $0.00. _After-check to add_ | Pending | |

## Deployment notes

| Item | Note |
| --- | --- |
| Region policy | Azure for Students allows only certain regions for this subscription (Korea Central, Indonesia Central, Malaysia West, India South Central, a Japan region). East Asia was refused with `RequestDisallowedByAzure`; Southeast Asia had no B-series capacity. Indonesia Central with B2ats_v2 worked. |
| No code changes | The same `deploy/setup-ec2.sh` and `deploy/deploy.sh` from the AWS release ran unchanged on the Azure Ubuntu VM. |
| OBS-01 (pre-existing) | Clearing the cart quantity box removes the item; logged in the AWS record, not changed. |
