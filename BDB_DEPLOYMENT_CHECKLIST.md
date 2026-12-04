# BDB Project — Production Deployment Checklist

**Target Frontend Reference:** `https://bdb-beta.vercel.app`  
**Backend Runtime:** Express 4 (`dist/server.cjs`) on Node.js >= 20

---

## 1. Hosting Architecture Requirement (Important)

The repository builds a static React/Vite frontend (`dist/index.html` + `dist/assets/`) AND a persistent Express 4 Node server (`dist/server.cjs`).

**Vercel static hosting does NOT run `dist/server.cjs` as a persistent Express server automatically.** Choose one of two supported production topologies:

- **Option A (Recommended — Unified Node Host):** Deploy the entire built application (`npm run build && npm start`) to a Node.js hosting provider (e.g., Render, Railway, Fly.io, or VPS behind Nginx/Caddy with TLS). Same-origin cookies (`bdb_admin_session`, `bdb_csrf_token`) work out of the box with `VITE_API_BASE_URL=""`.
- **Option B (Split Hosting — Vercel Frontend + Node Backend):**
  - Host the static `dist/` frontend on Vercel (`https://bdb-beta.vercel.app`).
  - Host `dist/server.cjs` on an HTTPS Node.js backend (e.g., `https://api.yourdomain.ng`).
  - Set `VITE_API_BASE_URL=https://api.yourdomain.ng` in Vercel build env vars.
  - Set `ALLOWED_ORIGINS=https://bdb-beta.vercel.app` on the Express backend.
  - Note: For cross-site cookies (`bdb-beta.vercel.app` -> different domain), either put `/api/*` behind a Vercel rewrite / custom subdomain under the same parent domain (e.g., `app.yourdomain.ng` + `api.yourdomain.ng`) or update `SameSite=None; Secure` if strictly cross-site. Same-site subdomain or unified Node hosting is strongly recommended.

---

## 2. Required Environment Variables (Production)

Configure these in your backend host secret manager (never commit `.env` files):

| Variable | Scope | Requirement |
|---|---|---|
| `NODE_ENV` | Server | `production` |
| `PORT` | Server | Assigned port (e.g., `3000` or platform `$PORT`) |
| `SESSION_SECRET` | Server-only | Random >= 32-byte hex string (`openssl rand -hex 32`) |
| `ALLOWED_ORIGINS` | Server | Exact HTTPS origin(s), e.g., `https://bdb-beta.vercel.app` |
| `VITE_APP_URL` | Public/Server | Canonical HTTPS site URL |
| `VITE_API_BASE_URL` | Frontend build | Empty string if same-origin, or `https://api.yourdomain.ng` |
| `VITE_SUPABASE_URL` | Frontend & Server | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Frontend & Server | Supabase public `anon` key |
| `SUPABASE_URL` | Server | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | Supabase `service_role` key (NEVER prefix with `VITE_`) |
| `PAYMENT_ENVIRONMENT` | Server | Keep `test` until compliance sign-off; set `production` only after approval |
| `TEST_FUNDRAISING_ENABLED` | Server | `false` in production (`true` only in staging/sandbox) |
| `LIVE_FUNDRAISING_ENABLED` | Server | `false` until legal, INEC, and Flutterwave merchant approvals are verified |
| `FLW_PUBLIC_KEY` | Server | `FLWPUBK_TEST-...` in `test`, `FLWPUBK-...` in `production` |
| `FLW_SECRET_KEY` | **Server-only** | `FLWSECK_TEST-...` in `test`, `FLWSECK-...` in `production` |
| `FLW_WEBHOOK_HASH` | **Server-only** | Secret hash configured in Flutterwave Dashboard -> Webhooks |
| `GEMINI_API_KEY` | **Server-only** | Google Gemini API key (optional; helpdesk shows offline notice if omitted) |
| `GEMINI_MODEL` | Server | `gemini-2.5-flash` |

---

## 3. Database Migration Steps (Supabase)

1. Take a manual database backup in Supabase Dashboard before altering schema.
2. Apply migrations in order via Supabase SQL Editor or `supabase db push`:
   - `supabase/migrations/20260919000000_initial_campaign_schema.sql`
   - `supabase/migrations/20260920000000_grant_permissions.sql` (if not already applied)
   - `supabase/migrations/20261204000000_security_rls_payments_integrity.sql`
3. Verify in Supabase SQL Editor that:
   - All 17 tables show `RLS enabled = true`.
   - `SELECT * FROM public.donations` using the `anon` key returns 0 rows / permission denied.
   - `public.campaign_finance_config` (`id = 'MAIN'`) has `enabled = false` and `payment_environment = 'test'` until approved.

---

## 4. Administrator Provisioning

1. Disable public self-signup or auto-admin promotion in Supabase Auth if not needed for public users.
2. Run the provisioning script from a secure workstation with `.env.local` pointing to the target Supabase project:
   ```bash
   PROVISION_ADMIN_EMAIL="director@buradumforhouse.ng" \
   PROVISION_ADMIN_NAME="Campaign Director" \
   PROVISION_ADMIN_ROLE="SUPER_ADMIN" \
   PROVISION_ADMIN_PASSWORD="<12+-char-unique-password>" \
   npm run provision:admin
   ```
3. Verify the newly created user can sign into Staff Portal -> Operations Console and appears in `audit_logs`.

---

## 5. Flutterwave Configuration

1. **Sandbox First:** Configure `PAYMENT_ENVIRONMENT=test`, `FLW_PUBLIC_KEY=FLWPUBK_TEST-...`, `FLW_SECRET_KEY=FLWSECK_TEST-...`, and `FLW_WEBHOOK_HASH`.
2. In Flutterwave Dashboard -> Settings -> Webhooks:
   - Webhook URL: `https://<your-backend-domain>/api/webhooks/flutterwave`
   - Secret Hash: exact value of `FLW_WEBHOOK_HASH`
   - Enable `charge.completed` and `refund.completed`.
3. **Before Enabling Live Fundraising:**
   - Obtain written Flutterwave merchant clearance confirming political campaign fundraising is permitted on the account.
   - Obtain NNPP / campaign legal compliance sign-off under Electoral Act 2022 § 88(4).
   - Switch to live keys, set `PAYMENT_ENVIRONMENT=production`, `LIVE_FUNDRAISING_ENABLED=true`, and update `campaign_finance_config` (`enabled = true`, `compliance_approved = true`).

---

## 6. Production Build & Smoke Tests

1. Build & verify locally:
   ```bash
   pnpm install --frozen-lockfile
   npm run typecheck
   npm test
   npm run build
   ```
2. Confirm `dist/assets/*.js` contains zero secrets (`SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `FLW_SECRET_KEY`, `GEMINI_API_KEY`).
3. Post-deploy smoke checks (over HTTPS):
   - `GET /api/health` returns `{ status: "ok", databaseConfigured: true, authConfigured: true }`.
   - `GET /api/admin/overview` unauthenticated returns `401`.
   - Staff login via `POST /api/auth/login` sets `HttpOnly; Secure; SameSite=Lax` cookie and loads `/api/admin/overview`.
   - Volunteer, Community Voice, Contact, Newsletter, and Event RSVP submissions persist rows in Supabase.
   - In test mode, complete a Flutterwave test-card donation and confirm `POST /api/donations/verify` marks it `successful` + `test` and does **not** increment `/api/transparency`.

---

## 7. Rollback Considerations

- **Application Rollback:** Redeploy previous build artifact / container tag; `20261204000000_security_rls_payments_integrity.sql` is additive and does not drop columns needed by older schemas, though older insecure code should NEVER be re-exposed in production.
- **Emergency Fundraising Kill Switch:** Set `LIVE_FUNDRAISING_ENABLED=false` (or disable `campaign_finance_config.enabled = false` in Admin Compliance tab) to immediately lock checkout without redeploying code.
