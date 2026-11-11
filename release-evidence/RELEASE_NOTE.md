# ShopSmart Release Note: PDC50 Local Release Candidate

**Version and date:** 2026-11-11, based on commit `e79f321` ("ai assist") plus the PDC50 release fixes in this folder. *Commit these changes before zipping and quote the new commit hash here.*
**Prepared by:** Kian Robe P. Sinio (individual)

## Deployment status

**Local release candidate only. No live staging was deployed** because no hosting or hosted database was approved. A hosting plan is in `DEPLOYMENT_PLAN.md`. The local smoke test passed: health, products, cart, simulated checkout, assistant (`TEST_RECORD.md`, Activity 5).

## Working features (verified)

- Product list, case-insensitive search (now a literal search), no-results state, category filter and sort, product details page.
- Cart: add, +/−, typed quantity limited to stock, remove. Totals stayed correct through each action.
- Simulated checkout: valid fictional details create one order. Invalid details are refused by the browser and by the API (422), and the page names the field to fix. The server ignores client-sent prices and computes totals from the database.
- Stock rule: orders above stock return 409, simultaneous orders cannot oversell (DB transaction), and out-of-stock items cannot be added or recommended.
- Grounded assistant: recommends only active, in-stock catalog products with source links, and answers "no match" honestly. If the AI provider is unavailable, slow or not configured, it answers from catalog rules with a notice.
- Failure handling: an unreachable API ends loading with "Could not reach the ShopSmart server…". `/api/health` now reports database outages (503). Internal error codes are no longer exposed.

## Fixed in this release

DEF-01 secret in `.env.example` · DEF-02 health ignored the database · DEF-03 internal error codes leaked / malformed JSON mislabelled · DEF-04 `%`/`_` search wildcards · DEF-05 vague checkout refusal. Details and reproductions are in `DEFECTS.md`. There are 9 new automated tests. `npm run check`: lint clean, 6 frontend and 40 backend tests passing, build OK.

## Known limitations

- **Authentication:** none. Orders are anonymous and there is no order-history route. Do not expose the app publicly or use real personal data.
- **AI:** live Gemini drafting was not verified end to end in this test run (blocked). The fallback and verifier are covered by tests. **The previously committed Gemini key must be revoked** (it is still in git history).
- **Stock:** enforced on the server. The cart's stock figure is a snapshot, so a stale cart gets a clear 409 at checkout.
- **Cart** is lost when the page is refreshed (in-memory design).
- **Order route** has no rate limit. Hosted deployments need `trust proxy` configured.
- **Hosting:** none. Local only.
- **Seeding** deletes all orders. Never reseed a database whose data must be kept.

## Local startup for an evaluator

Follow `README.md` (sections "Set up the ShopSmart project" steps 1–11). Extra notes for this version:

1. Copy `backend/.env.example` to `backend/.env`. The AI key is optional: leave the placeholder or set `AI_PROVIDER=none`, and the assistant answers from catalog rules.
2. Run `npm install`, `npm run db:generate`, `npm run db:migrate`, then `npm run db:seed` **only on a new empty database**.
3. Run `npm run check`, then `npm run dev`.
4. `http://localhost:3000/api/health` should show `{"status":"ok","database":"ok"}`. The frontend is at `http://localhost:5173`.

## Individual contribution record

| Person | Test I ran | Contribution I made | Issue I can explain |
| --- | --- | --- | --- |
| Kian Robe P. Sinio | T28: stopped PostgreSQL and called `/api/health` and `/api/products` | Database-aware health check and safe error handler (DEF-02, DEF-03) with regression tests | DEF-01: why a key in a tracked `.env.example` is a leak even after the file is fixed, and why revoking the key matters more than rewriting git history |
