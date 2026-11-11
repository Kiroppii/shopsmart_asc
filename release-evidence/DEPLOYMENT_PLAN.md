# ShopSmart Deployment Plan

**Status:** plan only. No hosting or hosted database was approved, so this submission is a **local release candidate**. The commands below are platform-neutral npm and Prisma commands. Commands and settings for a particular host must be checked against that platform's current documentation before use.

![Deployment diagram](deployment-diagram.png)

Diagram source: `deployment-diagram.mmd`.

## Services, connections and configuration

| # | Connection | Crosses the internet? | Protection |
| --- | --- | --- | --- |
| 1 | Browser → static frontend host | Yes | HTTPS |
| 2 | Browser → Express API (`/api/*`) | Yes | HTTPS. CORS allows only the `FRONTEND_URL` origin |
| 3 | API → PostgreSQL | Private network if the host offers one, otherwise the internet | TLS (`sslmode=require` in `DATABASE_URL`), strong DB password |
| 4 | API → Gemini (AI provider) | Yes | HTTPS. The key is sent in the `x-goog-api-key` header from the server only |

| Service | Public configuration | Secrets (host's secret/environment settings only) |
| --- | --- | --- |
| Frontend (Vite build) | `VITE_API_URL=https://<api-host>/api` (set at **build time** and visible in the bundle) | None. A secret must never use the `VITE_` prefix |
| Express API | `FRONTEND_URL=https://<frontend-host>`, `NODE_ENV=production`, `PORT` (usually provided by the host), `AI_PROVIDER`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS`, `AI_TIMEOUT_MS` | `DATABASE_URL`, `GEMINI_API_KEY` |
| PostgreSQL | Region and size | Admin password (used only to build `DATABASE_URL`) |

## Answers to the plan questions

**1. Where will the Vite build files be hosted? Which URL will the frontend use for the API?**
On a static site host. Build with `npm ci` then `npm run build`. The publish directory is `frontend/dist`. Set `VITE_API_URL=https://<api-host>/api` in the host's build environment before building, because Vite bakes `VITE_` variables into the browser bundle when it builds. The app uses `BrowserRouter`, so the host needs a rewrite rule that sends every path (for example `/cart` and `/assistant`) to `/index.html`. Without it, refreshing a deep link returns a 404.

**2. Where will the Express server run, and what public URL will serve `/api/health`?**
On a Node.js web service, Node 22 to match `.nvmrc`. Build command: `npm ci && npm run db:generate`. Start command: `npm start --workspace backend`. The health URL will be `https://<api-host>/api/health`. After this release it also checks the database: `200 {"status":"ok","database":"ok"}` or `503 … "unavailable"`, so it can serve as the host's health-check path. Before going live, add `app.set('trust proxy', 1)` so `express-rate-limit` sees real client IPs behind the host's proxy.

**3. Where will PostgreSQL run, and how will the server receive `DATABASE_URL` securely?**
On a managed PostgreSQL 16 instance, ideally in the same region as the API, with automatic backups turned on. The API service receives `DATABASE_URL` through the host's secret environment settings, never through a committed file. Use `?schema=public&sslmode=require`. `backend/.env` stays local and is ignored by git.

**4. Which origin will `FRONTEND_URL` and the API CORS configuration permit?**
Exactly one origin: the deployed frontend, for example `https://shopsmart-<name>.<static-host>`. It must use `https`, have no trailing slash and no path. `app.js` passes this value to `cors({ origin })`, so no other site can call the API from a browser.

**5. Where will the provider key be stored, and how is it kept out of the bundle and repository?**
Only as `GEMINI_API_KEY` in the API service's secret settings, and in each developer's own ignored `backend/.env`. It never has a `VITE_` prefix, and only `backend/src/services/aiProvider.js` reads it, sending it in a request header. Before each release: (a) `.env.example` files hold placeholders only (DEF-01 fixed this), (b) search `frontend/dist/assets` for the key, `DATABASE_URL` and `postgresql://` and expect no matches (T31), (c) check `git ls-files` for any `.env`. **The previously committed key must be revoked and replaced before any deployment.**

**6. How will migrations be applied before first use without wiping existing orders?**
Run the committed migrations with Prisma's production workflow, `npx prisma migrate deploy` (from `backend`, with the production `DATABASE_URL`), as a pre-deploy or release step before the new API version starts. `migrate deploy` only applies pending migrations from `prisma/migrations` and never resets data. Do **not** use `npm run db:migrate` (`prisma migrate dev` is for local development and can prompt to reset). Run `npm run db:seed` **once at most, only on the brand-new empty database**, to load the fictional catalog, and never again: the seed deletes all orders and products. Afterwards, catalog changes go in as new migrations or as manual inserts.

**7. Who can access the staging app, and will only fictional data be used?**
Only the student and the instructor. Access is restricted with the host's private or password-protected preview feature, and the URLs are shared only through the submission. There is no authentication and checkout stores names, emails and addresses, so staging must **not** be shared publicly. Only fictional customers (`@example.com` addresses, made-up street addresses) may be entered, and the page footer already says "Simulated purchases only".

## Deployment order (when hosting is approved)

1. Revoke the leaked Gemini key and create a new one (DEF-01).
2. Create the PostgreSQL database. Record `DATABASE_URL` in the API service's secret settings only.
3. Create the API service with the environment from the table above, then run `prisma migrate deploy`, then the start command. Seed once, only if the DB is empty.
4. Check `https://<api-host>/api/health` returns `{"status":"ok","database":"ok"}`.
5. Build and deploy the frontend with `VITE_API_URL` pointing at the API, and add the SPA rewrite.
6. Set `FRONTEND_URL` on the API to the exact frontend origin and redeploy the API.
7. Repeat the Activity 5 smoke test on the live URLs: health, products, cart, checkout with fictional details, assistant. Record the date, URLs and results, with no credentials in screenshots.
8. Check the deployed JavaScript bundle for secrets (step 5(b) above).
