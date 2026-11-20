# ShopSmart on AWS: single EC2 host runbook

This runbook puts ShopSmart online on **one Ubuntu EC2 instance**. Follow it top to bottom and fill in the blanks (`____`) as you go: they become your submission evidence.

```
Browser ──HTTPS 443──▶ Caddy (EC2) ──┬─ /api/*  ──▶ Express API on 127.0.0.1:3000 ──▶ PostgreSQL on 127.0.0.1:5432
                                     └─ other paths ─▶ React build in /var/www/shopsmart (falls back to index.html)
                                                     Express ──HTTPS──▶ Gemini (optional, server only)
```

| Port | Open to | Why |
| --- | --- | --- |
| 443 (HTTPS) | Everyone | The only way visitors reach the site and the API |
| 80 (HTTP) | Everyone | Certificate check by Let's Encrypt, then redirects to 443 |
| 22 (SSH) | **My IP only** | Your administration access |
| 3000 (Express) | Nobody: bound to 127.0.0.1 | Only Caddy on the same machine forwards to it |
| 5432 (PostgreSQL) | Nobody: localhost only | Only the API connects; the browser never does |

Because the page and the API share one HTTPS address, there is no mixed content, no cross-site CORS, and the sign-in cookie can be `Secure; HttpOnly; SameSite=Lax`.

---

## 0. Before touching AWS (on your PC)

1. **Revoke the old Gemini key.** A real-looking key was committed in `backend/.env.example`. Delete it in Google AI Studio and create a new one. Keep the new one out of every file in Git.
2. Update your local database and run the checks (PowerShell, in the project root):
   ```powershell
   npm install
   npm run db:generate
   npm run db:migrate      # applies 20261120150000_add_users_and_order_owner; keeps your data
   npm run check           # lint + tests + build
   npm run dev             # try: create an account, place an order, open My account
   ```
   `db:migrate` should report the new migration as applied and then "Already in sync".
3. Commit everything, then make the release zip from that commit:
   ```powershell
   git add -A
   git commit -m "Add sign-in, order ownership and EC2 deployment files"
   git rev-parse --short HEAD          # code version: ____
   git archive --format=zip -o shopsmart-release.zip HEAD
   ```
   `git archive` packs only committed files, so `.env` and `node_modules` never leave your PC.

## 1. Check the AWS account (Billing and Cost Management)

| Record | Value |
| --- | --- |
| Plan (Free or Paid) | ____ |
| Credits left / expiry date | ____ / ____ |
| Region used | Asia Pacific (Singapore) `ap-southeast-1` (closest to PH) |
| Demo dates / planned removal date | ____ / ____ |

- Turn on **MFA for the root user**. Do daily work as an IAM user or IAM Identity Center user, not as root.
- Billing → Budgets → create a monthly cost budget (for example US$5) with an email alert.
- Take a redacted screenshot of the plan and credits page (hide the account ID and email).

What this design uses: one EC2 instance, one EBS volume (its disk), one Elastic IP (public IPv4 is charged per hour), and data transfer. Each uses credits while it exists, **even when nobody visits**.

## 2. Launch the instance (EC2 console → Launch instance)

| Setting | Choose |
| --- | --- |
| Name tag | `shopsmart-demo` (add tags `owner=<your name>`, `purpose=PDC50 demo`) |
| AMI | **Ubuntu Server 24.04 LTS** (64-bit x86) |
| Instance type | **t3.small** (2 GB, smoother builds) or **t3.micro** (1 GB, the script adds swap). Pick one the console marks *Free tier eligible*. |
| Key pair | Create new → RSA → `.pem` → save as `shopsmart-key.pem` (never commit it) |
| Network settings → Security group | New group `shopsmart-web`: **SSH 22 from My IP**, **HTTP 80 from Anywhere**, **HTTPS 443 from Anywhere**. Nothing else. |
| Storage | 20 GiB gp3 |

Launch, then wait until *Instance state = Running* and *Status checks = 2/2*.

## 3. Give it a fixed address and an HTTPS name

1. EC2 → **Elastic IPs** → Allocate → Associate with `shopsmart-demo`. Elastic IP: `____`
2. Your hostname is the IP with dashes plus `.sslip.io`. For `13.250.10.20` it is `13-250-10-20.sslip.io`. Hostname: `____`
   sslip.io is a free DNS service that answers that name with the IP inside it, so Caddy can get a real certificate without you buying a domain. If certificate issuance ever fails because of rate limits, a free DuckDNS name pointed at the Elastic IP works the same way.

## 4. Copy the release and connect (PowerShell)

```powershell
# One time: Windows OpenSSH refuses keys that other users can read.
icacls.exe .\shopsmart-key.pem /inheritance:r /grant:r "$($env:USERNAME):(R)"

scp -i .\shopsmart-key.pem .\shopsmart-release.zip ubuntu@<ELASTIC-IP>:~/
ssh -i .\shopsmart-key.pem ubuntu@<ELASTIC-IP>
```

## 5. Set up the server and deploy (on the EC2 shell)

```bash
sudo apt-get update && sudo apt-get install -y unzip
unzip -o -q shopsmart-release.zip -d ~/shopsmart-src

# One time: Node 22, PostgreSQL, Caddy, swap, app user, database, /etc/shopsmart/api.env, Caddy site, systemd service.
sudo bash ~/shopsmart-src/deploy/setup-ec2.sh <YOUR-HOSTNAME>

# First release: --seed loads the 6 sample products into the empty database.
sudo bash ~/shopsmart-src/deploy/deploy.sh ~/shopsmart-release.zip --seed
```

`deploy.sh` runs, in order: `npm ci` → `prisma generate` → **`prisma migrate deploy`** (applies committed migrations, never resets data) → optional seed → `npm run build` (no `frontend/.env` on the server, so the bundle calls `/api` on the same site) → **a check that the bundle has no secrets** → copy the build to `/var/www/shopsmart` → restart the API → health check. It ends with `{"status":"ok","database":"ok"}` and `Deployed <release> (commit <hash>)`.

Open `https://<YOUR-HOSTNAME>` in a browser. The first visit can take ~30 seconds while Caddy gets the certificate.

### Optional: live Gemini assistant

Without a key the assistant answers from catalog rules and the page labels it **"Answer from catalog rules"**. To use Gemini:

```bash
sudo nano /etc/shopsmart/api.env     # AI_PROVIDER=gemini and GEMINI_API_KEY=<your NEW key>
sudo systemctl restart shopsmart-api
```

The key lives only in that root-only file on the server. Never paste it into Git, a VITE_ variable, chat or a screenshot.

## 6. Verify the hosted version

Write the expected result first, then run each check in a **fresh browser window** on the real URL. Keep the URL, status code, code version and a redacted screenshot for each one.

| # | Check | How | Expected |
| --- | --- | --- | --- |
| 1 | Frontend + direct route | Open `/`, then go to `/cart` and press F5 | Products page loads; the refresh still shows the app (not a 404) |
| 2 | HTTPS + API | `curl.exe -i https://<HOST>/api/health`; `curl.exe -I http://<HOST>/` | `200 {"status":"ok","database":"ok"}`; HTTP answers `308` to `https://` |
| 3 | Catalog + cart | Search "keyboard"; add items; change quantity | Correct products, quantities and totals |
| 4a | Guest refused | Signed out, open `https://<HOST>/api/orders/1` | `401 AUTH_REQUIRED` |
| 4b | Owner allowed | Create account A (`@example.com`), place order, open My account → the order | Order details shown (`200`) |
| 4c | Other customer denied | Sign out, create account B, paste A's order URL `/orders/<id>`, and open `/api/orders/<id>` directly | "Order could not be found." / `404 ORDER_NOT_FOUND` |
| 5 | Simulated checkout | Valid fictional order; then try a quantity above stock | Order number shown; excess refused with `409 INSUFFICIENT_STOCK` |
| 6 | Assistant | Ask "Which keyboard is below ₱2,000?"; ask about something not sold ("Do you sell bicycles?") | Linked products match the catalog; a clear no-match answer; label shows rules vs AI |
| 7 | Restart + logs | `sudo systemctl restart shopsmart-api`, then reload the site; `sudo reboot`, wait, reload | Data and orders still there; site returns after reboot |
| 8 | Logs | `sudo journalctl -u shopsmart-api -n 50` | Request lines and trace IDs, no passwords, keys or cookies |
| 9 | Secrets | In the browser DevTools → Sources, search the JS for `postgresql` and `GEMINI`; `git ls-files \| findstr .env` on your PC | No matches except `.env.example` files with placeholders |
| 10 | Cookie | DevTools → Application → Cookies | `shopsmart_session` is `HttpOnly`, `Secure`, `SameSite=Lax` |
| 11 | Credits | Billing → Credits / Free plan usage | Usage within plan |

Provider-failure test (optional): set `AI_PROVIDER=gemini` with an invalid key, restart, ask a question. The page should still answer from catalog rules. Put the real setting back afterwards.

## 7. Releasing a change later

```powershell
git commit -am "Describe the change"
git archive --format=zip -o shopsmart-release.zip HEAD
scp -i .\shopsmart-key.pem .\shopsmart-release.zip ubuntu@<ELASTIC-IP>:~/
```
```bash
unzip -o -q shopsmart-release.zip -d ~/shopsmart-src
sudo bash ~/shopsmart-src/deploy/deploy.sh ~/shopsmart-release.zip      # no --seed
cat /opt/shopsmart/app/RELEASE.txt                                       # release + commit now live
```

A schema change needs a new committed migration (on your PC: `cd backend; npx prisma migrate dev --name <what_changed>`). `deploy.sh` applies it with `migrate deploy`. Never run the seed with `SEED_RESET=yes` on the server: it deletes all orders.

Rollback: `ls /opt/shopsmart/releases`, then `sudo ln -sfn /opt/shopsmart/releases/<older> /opt/shopsmart/app && sudo rsync -a --delete /opt/shopsmart/app/frontend/dist/ /var/www/shopsmart/ && sudo systemctl restart shopsmart-api`. Only do this if the older release does not need a newer migration.

## 8. When something is wrong

| What you see | Look here first |
| --- | --- |
| Browser cannot connect at all | Security group has 80/443 open? Instance running? `sudo systemctl status caddy` |
| Certificate error or very slow first load | `sudo journalctl -u caddy -n 50` (port 80 must be open; hostname must match the Elastic IP) |
| Home works, refresh on `/cart` gives 404 | The `try_files` line in `/etc/caddy/Caddyfile` |
| Page loads but no products | DevTools → Network on `/api/products`; `curl -s http://127.0.0.1:3000/api/health` on the server; `sudo journalctl -u shopsmart-api -n 50` |
| Health shows `"database":"unavailable"` | `sudo systemctl status postgresql`; `DATABASE_URL` in `/etc/shopsmart/api.env` |
| Sign-in looks OK but orders say "Please sign in first" | Using `https://`? Cookie present and `Secure`? `FRONTEND_URL` exactly `https://<HOST>`? |
| Checkout fails, health OK | API log line with the trace ID; were migrations applied (`deploy.sh` output)? Stock levels |
| Assistant spins or cites an unknown product | API log for provider timeouts; `AI_PROVIDER` and key; it should fall back to catalog rules |

Change one setting at a time and note the old and new value.

## 9. Resource register (keep this updated, no credentials)

| Service | Name / ID | Region | Owner | Purpose | Created | Remove by |
| --- | --- | --- | --- | --- | --- | --- |
| EC2 instance | shopsmart-demo / ____ | ap-southeast-1 | ____ | API, DB, web | ____ | ____ |
| EBS volume | ____ (20 GiB gp3) | ap-southeast-1 | ____ | Instance disk + database | ____ | ____ |
| Elastic IP | ____ | ap-southeast-1 | ____ | Fixed address / hostname | ____ | ____ |
| Security group | shopsmart-web / ____ | ap-southeast-1 | ____ | 22 (my IP), 80, 443 | ____ | ____ |
| Key pair | shopsmart-key | ap-southeast-1 | ____ | SSH | ____ | ____ |

## 10. Ending the demo (do all of these)

1. Optional backup first: `sudo -u postgres pg_dump shopsmart > ~/shopsmart-final.sql`, then `scp` it to your PC.
2. EC2 → Instances → **Terminate** `shopsmart-demo` (the 20 GiB root volume is deleted with it by default; confirm under Volumes).
3. EC2 → Elastic IPs → **Disassociate**, then **Release** the address. An unreleased Elastic IP keeps costing credits.
4. Delete the `shopsmart-web` security group and the key pair. Check **Snapshots** and **Volumes** are empty in that Region.
5. Revoke the Gemini key used for the demo.
6. Billing: confirm no running resources. Screenshot for the record.

## 11. Decision record (short form for the submission)

- **Chosen layout:** single EC2 host (Caddy + Express + PostgreSQL + static React build).
- **Why:** a short, fictional-data classroom demo. One machine means fewer services to configure and fewer credits. It also allows one HTTPS address for both the page and the API, which avoids mixed content and cross-site cookies.
- **Accepted trade-offs:** one machine is a single point of failure. I am responsible for OS updates, the database and its backups (`pg_dump`), HTTPS (automated by Caddy) and cleanup. The data is lost if the instance is terminated without a backup.
- **Security decisions:** only 80/443 are public; SSH is limited to my IP; the API and database listen on localhost only; secrets live in a root-only server file; passwords are hashed with scrypt; sessions are server-side and the cookie is HttpOnly/Secure/SameSite=Lax; the order owner comes from the session, and other customers get 404.
- **What would change for a larger release:** Amplify (or S3 + CloudFront) for the frontend, a private RDS database with automated backups, the API behind a load balancer, and secrets in AWS Secrets Manager or SSM Parameter Store.
