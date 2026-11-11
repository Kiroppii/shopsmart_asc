# ShopSmart Test Record (PDC50 Final Lab)

**Tester:** Kian Robe P. Sinio (individual submission)
**Date:** 2026-11-11
**Base version:** commit `e79f321` ("ai assist") plus the release fixes listed in `DEFECTS.md`

**Test environment:** Node 22, PostgreSQL 16, a brand-new `shopsmart` database. The migration was applied from `backend/prisma/migrations/20260910095532_initial_schema` and the six sample products (IDs 1–6) were seeded **once, into the empty database**. The database was never reseeded afterwards. Frontend: `http://localhost:5173`. API: `http://localhost:3000/api`. Browser tests used Chromium (Playwright).

**Test customers:** four fictional customers: Kian (`kian@example.com`), Igor (`igor@example.com`), Jehd (`jehd@example.com`) and James (`james@example.com`). Addresses are made-up streets in Angeles City. `@example.com` is a domain reserved for testing, so these emails cannot reach a real inbox.

**Run order:** the "before fix" evidence (T01–T12, T21, T22, T27; screenshots 01–14) was captured on the original code. The code was then switched to the fixed version for the retests and smoke test (screenshots 15–20) and the API tests T13–T19.

## Activity 1: Baseline and feature inventory

| Item | Result |
| --- | --- |
| Baseline `npm run check` before any change | **Pass.** Frontend lint and backend lint clean, 4 frontend tests passed, 33 backend tests passed, Vite build succeeded. Log: `logs/01-baseline-npm-run-check.log` |
| `GET /api/health` | `200 {"status":"ok"}` |
| Home page | Loads with 6 product cards (`screenshots/01-products.png`) |
| Authentication / roles | **Absent.** No sign-in exists, so the guest, owner and other-customer requests are not applicable. |
| Live AI | **Present.** The server calls the Gemini Interactions API, with a backup model list, a draft verifier and a rule-based fallback. The key is server-side only. |
| Other features | Product search, category filter and sort; product details; cart (add, +/−, typed quantity, remove); simulated checkout; stock enforcement in a DB transaction; grounded assistant with sources |

## Activity 2: Customer journey tests

Legend: **PASS**, **FAIL** (a DEF number links to `DEFECTS.md`), **BLOCKED**.

| ID | Case and starting state | Action and test data | Expected result | Observed result and evidence | Decision |
| --- | --- | --- | --- | --- | --- |
| T01 | Browse, catalog seeded | Open `/` | 6 product cards with price and stock | 6 cards: Wireless Mouse ₱650 … USB Headset ₱1,350 (`01-products.png`) | PASS |
| T02 | Search | Type `keyboard` | Only the keyboard | 1 card: "Compact Mechanical Keyboard" (`02-search-keyboard.png`) | PASS |
| T03 | Search, no results | Type `tent` | Useful empty state | "No products match your filters." (`03-search-none.png`). API: `GET /api/products?search=tent` → `{"products":[]}` | PASS |
| T04 | Search with special characters | Type `%` (also tried `_`) | No products, since no name contains "%" | **All 6 products returned** (`03b-search-percent.png`). The SQL LIKE wildcard was not escaped | FAIL → DEF-04 → retest PASS: "No products match your filters." (`15-after-search-percent.png`) |
| T05 | Cart, empty | Add Wireless Mouse ×2 and USB-C Study Lamp ×1 | Items 3, total 2×650 + 900 = ₱2,200 | Items 3, Total ₱2,200 (`04-cart-added.png`) | PASS |
| T06 | Cart from T05 | Press **+** on the mouse | Items 4, ₱2,850 | Items 4, Total ₱2,850 | PASS |
| T07 | Cart from T06, mouse stock 12 | Type quantity `20` | Refused, totals unchanged | "Only 12 unit(s) are available." Items 4, Total ₱2,850 unchanged (`05-cart-overstock.png`) | PASS |
| T08 | Cart from T07 | Remove the lamp | Items 3, ₱1,950 | Items 3, Total ₱1,950 (`06-cart-removed.png`) | PASS |
| T09 | Cart from T08 | Refresh the browser (F5) | By design the cart is kept in memory only | Cart is empty after refresh (`07-cart-refresh.png`) | PASS (design limitation LIM-01) |
| T10 | Checkout, Laptop Stand ×1 | Name "Jehd", email `jehd@example.com`, address `short` | Refused | Browser blocks: "Please lengthen this text to 10 characters or more" (`08-checkout-invalid.png`) | PASS |
| T11 | Same as T10, browser validation bypassed (`novalidate`) | Submit, so the API receives the bad address | API refuses with HTTP 422 and the page names the problem field | 422 refused, but the page only said "Check the customer and cart information." (`09-checkout-server-refused.png`) | FAIL (minor) → DEF-05 → retest PASS: "Please check your delivery address." (`16-after-checkout-field-error.png`) |
| T12 | Same cart as T10 | Address `12 Mabini Street, Angeles City, Pampanga` | One order is created and the cart is cleared | "Thank you, Jehd! … order number is #1. Total: ₱1,200.00". Header shows Cart (0) (`10-checkout-success.png`) | PASS |
| T13 | API order | `POST /api/orders` with mouse ×2 + lamp ×1, customer Jehd, `jehd@example.com` | 201, total 2200, unit prices taken from the DB | 201, order #4, `"total":2200`, unitPrice 650 and 900. Mouse stock 12→10 and lamp 10→9 | PASS |
| T14 | API order validation | Customer Igor. Separate requests with: email `igor-at-example`; address `short`; `items: []`; quantity 0; quantity 2.5; name `"   "` | 422 for each | Each returned 422 `INVALID_ORDER` (email: `fieldErrors.email: ["Invalid email address"]`) | PASS |
| T15 | API price tampering | Customer Kian. Send `"total":1` and `"unitPrice":1` with USB Headset ×1 | Server ignores the client price | Order #5 created with `"total":1350` | PASS |
| T16 | Stock limit, webcam stock 6 | Customer James. `POST /api/orders` with webcam ×7 | 409, stock unchanged | 409 `INSUFFICIENT_STOCK` "Only 6 unit(s) of 1080p Webcam are available." Stock still 6 | PASS |
| T17 | Stock race, webcam stock 6 | Customer James sends 3 simultaneous orders for webcam ×6 | Exactly one succeeds, no overselling | One 201 (order #6, ₱8,700) and two 409. Stock = 0, never negative | PASS |
| T17b | Stock, stale cart in the browser. Laptop Stand stock 8 | James puts all 8 Laptop Stands in his cart. In a second browser, Igor buys 1. Then James checks out | Igor's order succeeds. James is refused with a clear message and his cart stays unchanged | Igor: "Thank you, Igor! … order number is #3" (`19-stock-igor-order-success.png`). James: "Only 7 unit(s) of Laptop Stand are available." Cart still shows 8 × ₱1,200 = ₱9,600 and no order was created (`20-stock-james-refused.png`) | PASS |
| T18 | Product out of stock (stock 0) | Order webcam ×1 | Refused | 409 "Only 0 unit(s) of 1080p Webcam are available." | PASS |
| T19 | Unknown product | Order `productId: 999` | Refused | 422 `PRODUCT_UNAVAILABLE` | PASS |
| T20 | Product route validation | `GET /api/products/abc`, `/999`, `/1.5` | 400 / 404 / 400 | 400 `INVALID_PRODUCT_ID` / 404 `PRODUCT_NOT_FOUND` / 400 | PASS |
| T21 | Assistant, supported question | Ask "Which keyboard is below ₱2,000?" | Correct product, current price and a source link | Compact Mechanical Keyboard ₱1,850, 8 in stock. Sources (1) links to the product record (`11-assistant-match.png`) | PASS |
| T22 | Assistant, no match | Ask "Do you sell camping tents?" | Honest no-match and no sources | "I could not find an active, in-stock ShopSmart product…", Sources (0) (`12-assistant-nomatch.png`). The provider was not called | PASS |
| T23 | Assistant, sold-out product | Ask "Is there a 1080p webcam?" after T17 (stock 0) | Must not recommend the sold-out item | Honest no-match answer | PASS |
| T24 | Assistant validation | Question `hi` | 422 | 422 `INVALID_QUESTION` "Question must contain between 3 and 300 characters." | PASS |
| T25 | AI provider failure | Provider unreachable in the test environment | Loading ends quickly with a catalog fallback and a notice | 200 in 0.05 s, `generatedBy: "rules"`, notice "The AI service is unavailable right now, so this answer was written from catalog rules." (`11-assistant-match.png`) | PASS |
| T26 | Live AI draft with a valid key | Ask the T21 question with a real key | `generatedBy: "ai-verified"` | Not run: the test environment has no outbound access to Google, and the committed key must be revoked (DEF-01). The automated tests cover this path with a fake provider: verified draft, 503 → backup model, 429, timeout, invented price or spec rejected | BLOCKED (see LIM-03) |
| T27 | API down | Stop the backend, open `/` and `/assistant` | Loading ends and a useful message appears | "Could not reach the ShopSmart server. Check your connection and try again. Make sure the backend is running." The assistant shows the same message (`13-products-api-down.png`, `14-assistant-api-down.png`) | PASS |
| T28 | Database down | Stop PostgreSQL. `GET /api/health`, `GET /api/products` | Health reports the outage. Products fails with a generic message | **Health returned `200 {"status":"ok"}`.** Products returned 500 with **code `P1001`** (internal Prisma code) | FAIL → DEF-02, DEF-03 → retest PASS: health `503 {"status":"degraded","database":"unavailable"}`, products `500 INTERNAL_ERROR` with a traceId. After restarting the DB, health went back to `200 ok` |
| T29 | Malformed JSON | `POST /api/orders` with body `{bad` | 400 with a clear error code | 400 but `code: "INTERNAL_ERROR"` and a raw parser message | FAIL → DEF-03 → retest PASS: `400 INVALID_JSON` "Request body must be valid JSON." |
| T30 | Secrets in the repository | Inspect tracked files and git history | No real key in any committed file | **A real `GEMINI_API_KEY` was in `backend/.env.example`**, a tracked file. It was committed in `e79f321` and pushed to `origin/main` | FAIL → DEF-01 → file fixed. Key revocation pending (UNRESOLVED until revoked) |
| T31 | Secrets in the frontend bundle | Search `frontend/dist/assets/*.js` for the key, `GEMINI`, `DATABASE_URL`, `postgresql://`, the DB password | None found | No matches, before and after the fixes. The bundle contains only the public `VITE_API_URL` value `http://localhost:3000/api` | PASS |
| T32 | Unknown API route | `GET /api/nope` | 404 JSON | 404 `ROUTE_NOT_FOUND` | PASS |
| T33 | Data survives final verification | Count orders after stopping and restarting PostgreSQL, with no reseed | Earlier orders still present | All 6 orders present at the end: #1 Jehd ₱1,200, #2 Kian ₱1,350, #3 Igor ₱1,200, #4 Jehd ₱2,200, #5 Kian ₱1,350, #6 James ₱8,700 | PASS |

## Activity 3: Repeat tests after fixes

| Check | Result |
| --- | --- |
| Final `npm run check` | **Pass.** Lint clean, 6 frontend tests and 40 backend tests (9 new regression tests), build OK. Log: `logs/02-final-npm-run-check.log` |
| Affected journeys rerun | T04, T11, T28, T29 retested and passed (see above) |

## Activity 5: Local release smoke test (after fixes)

| Step | Observed |
| --- | --- |
| Health | `GET /api/health` → `200 {"status":"ok","database":"ok"}` |
| Products | 6 product cards. Search `%` → "No products match your filters." |
| Cart | USB Headset ×1 → Items 1, Total ₱1,350 |
| Checkout | Bad address refused with "Please check your delivery address." Customer Kian (`kian@example.com`, 34 Rizal Avenue). The valid address created order #2, ₱1,350.00 (`17-after-checkout-success.png`) |
| Assistant | Keyboard question → Compact Mechanical Keyboard ₱1,850 with 1 source and the fallback notice (`18-after-assistant.png`) |
| Data | All 6 orders present after a database restart, no reseed |
| Privacy | Fictional customers (Kian, Igor, Jehd, James) with `@example.com` emails only. No credentials appear in any screenshot |
