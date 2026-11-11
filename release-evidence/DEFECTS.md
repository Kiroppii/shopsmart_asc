# Defect Log and Fixes

Fixes are ordered by priority, following the challenge's rule: first defects that expose data or break checkout, then incorrect results, then user experience. Each fix targets the smallest underlying cause. No test was deleted or weakened.

## DEF-01: Real AI provider key committed to the repository (Critical: secret exposure)

- **Starting state:** commit `e79f321`, `.gitignore` ignores `.env` but not `.env.example`.
- **Action:** open `backend/.env.example`, run `git ls-files | grep env`, check `origin/main`.
- **Actual:** `backend/.env.example` contained a real `GEMINI_API_KEY=AQ.…` value. The file is tracked, and the commit is pushed to GitHub.
- **Expected:** example files contain placeholders only. Real keys live only in the ignored `backend/.env` or in the host's secret settings.
- **Fix:** replaced the value with `GEMINI_API_KEY=replace-with-your-own-key`, added a comment that real keys go only in `backend/.env`, and documented the optional AI setup in the README.
- **Verification:** T30 (the file is clean). T31 (the built bundle never contained the key).
- **Still open:** the old key remains in git history. **Action: revoke the key in Google AI Studio and create a new one.** A revoked key in history is harmless, so rewriting git history is not required. Status: *unresolved until the key is revoked.*

## DEF-02: `/api/health` reports "ok" while the database is down (High: deployment verification)

- **Starting state:** API running, PostgreSQL stopped.
- **Action:** `GET /api/health`
- **Actual:** `200 {"status":"ok"}`, even though every product, order and assistant request fails.
- **Expected:** health shows that the API cannot reach its database, so a deployment check (Activity 5) can catch a bad `DATABASE_URL`.
- **Fix (`backend/src/app.js`):** health now runs `SELECT 1` through Prisma. It returns `200 {"status":"ok","database":"ok"}` or `503 {"status":"degraded","database":"unavailable"}`. The check can be injected (`createApp({ checkDatabase })`), so it can be tested without a database.
- **Tests added (`backend/test/release.test.js`):** "health reports ok when the database answers" and "health returns 503 when the database is unreachable".
- **Verification:** T28 retest. After restarting the DB, health went back to `200 ok`.

## DEF-03: Error responses leak internal codes, and malformed JSON is labelled an internal error (Medium: information exposure / API contract)

- **Starting state:** PostgreSQL stopped. Separately: API up, client sends invalid JSON.
- **Action:** `GET /api/products`. Then `POST /api/orders` with body `{bad`.
- **Actual:** `500 {"code":"P1001", …}` exposed Prisma's internal error code. Invalid JSON returned `400` with `code: "INTERNAL_ERROR"` and the raw parser message.
- **Expected:** unexpected errors return a generic `INTERNAL_ERROR` message plus a traceId. Client mistakes return a 4xx status with a meaningful code.
- **Fix (`backend/src/app.js`):** moved the error handler into an exported `errorHandler`. Only intentional 4xx errors expose their code and message. Body-parser errors map to `400 INVALID_JSON` and `413 PAYLOAD_TOO_LARGE`. The request-ID middleware now runs before JSON parsing, so even parse errors carry a traceId.
- **Tests added:** "malformed JSON is a 400 INVALID_JSON", "unexpected database errors are reported generically without internal codes", "intentional 4xx errors keep their code and message".
- **Verification:** T28 and T29 retests.

## DEF-04: Searching `%` or `_` returns every product (Low/Medium: incorrect search result)

- **Starting state:** 6 products seeded.
- **Action:** type `%` in the product search (or `GET /api/products?search=%25`).
- **Actual:** all 6 products returned. Prisma's `contains` becomes an SQL `ILIKE '%…%'`, and `%` and `_` act as wildcards.
- **Expected:** a literal search, so the result is "No products match your filters."
- **Fix:** new `backend/src/lib/search.js` with `escapeLikePattern()` and `buildProductSearchWhere()`. `routes/products.js` uses them. Normal searches are unchanged (`keyboard`, `KEYboard` and `usb-c` still match).
- **Tests added:** "search escapes SQL LIKE wildcards" and "product search filter keeps active products only and trims blank searches".
- **Verification:** T04 retest against the real PostgreSQL database.

## DEF-05: Checkout refusal does not say which field is wrong (Low: failure message)

- **Starting state:** cart with 1 item. A request reaches the API with an invalid field (for example from an older browser or a bypassed form).
- **Action:** submit the address `short`.
- **Actual:** "Check the customer and cart information." The API already returns `details.fieldErrors`, but the page did not use them.
- **Expected:** a message that names the field to fix.
- **Fix:** `frontend/src/services/api.js` keeps `error.details`. New `frontend/src/utils/orderErrors.js` turns field errors into "Please check your delivery address." `CheckoutPage.jsx` uses it. Stock and network messages are unchanged.
- **Tests added (`frontend/src/utils/orderErrors.test.js`):** names the refused fields, and keeps server messages for stock and network errors.
- **Verification:** T11 retest (`16-after-checkout-field-error.png`).

## Known limitations (not fixed, with a safe temporary rule)

| ID | Limitation | Impact | Safe temporary limitation |
| --- | --- | --- | --- |
| LIM-01 | The cart is held in React memory only | Refreshing or opening a new tab empties the cart. Nothing is lost on the server | Documented. Complete checkout in one tab. Adding persistence would be a new feature, which is out of scope |
| LIM-02 | No authentication or roles. Orders are not linked to users and there is no order-read route | Anyone who can reach the API can place simulated orders. No route exposes other customers' orders | Staging must stay private (restricted access) and use fictional data only |
| LIM-03 | Live Gemini drafting was not exercised end to end in this test run | AI wording quality on a real key is unverified. The fallback and verifier are verified | The assistant always falls back to catalog rules. `AI_PROVIDER=none` is a safe switch |
| LIM-04 | `npm run db:seed` deletes all orders and products, and reseeding changes product IDs | Running it on a shared DB destroys work and breaks old assistant source links | Never seed a staging DB after first use. Use `prisma migrate deploy` only |
| LIM-05 | The leaked key remains in git history (DEF-01) | Usable by anyone until revoked | Revoke the key immediately |
| LIM-06 | The order route has no rate limit (the assistant route has one). Behind a hosting proxy, `express-rate-limit` needs Express `trust proxy` set | Order spam is possible on a public URL. Assistant limits may group all users under the proxy IP | Keep staging private. Set `app.set('trust proxy', 1)` when deploying behind the host's proxy |
| LIM-07 | This verification ran in a Linux test environment with a fresh database, not on the Windows development PC | Windows-specific setup issues would not appear here | Rerun `npm run check` and the smoke test on the Windows PC before submitting |
