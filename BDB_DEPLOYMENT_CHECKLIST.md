# BDB Project — Production Deployment Checklist (Payment-Free Architecture)

**Target Frontend Reference:** `https://bdb-beta.vercel.app`  
**Backend Runtime:** Express 4 (`dist/server.cjs`) on Node.js >= 20 (LTS 22)  
**Package Manager:** `pnpm@12.26.0` (enforced via `packageManager` and `pnpm-lock.yaml`)

---

## 1. Hosting Architecture Requirement

The repository builds a static React/Vite frontend (`dist/index.html` + `dist/assets/`) AND a persistent Express 4 Node server (`dist/server.cjs`).

**Vercel static hosting does NOT run `dist/server.cjs` as a persistent Express server automatically.** Choose one of two supported topologies:

- **Option A (Recommended — Unified Node Host):** Deploy the entire built application (`pnpm build && pnpm start`) to a Node.js hosting provider (Render, Railway, Fly.io, or VPS behind HTTPS proxy). Same-origin cookies (`bdb_admin_session`, `bdb_csrf_token`) work out of the box with `VITE_API_BASE_URL=""`.
- **Option B (Split Hosting — Vercel Frontend + Node Backend):**
  - Host the static `dist/` frontend on Vercel (`https://bdb-beta.vercel.app`).
  - Host `dist/server.cjs` on an HTTPS Node.js backend (e.g., `https://api.yourdomain.ng`).
  - Set `VITE_API_BASE_URL=https://api.yourdomain.ng` in Vercel build env vars.
  - Set `ALLOWED_ORIGINS=https://bdb-beta.vercel.app` on the Express backend.

---

## 2. Required Environment Variables

| Variable | Scope | Requirement |
|---|---|---|
| `NODE_ENV` | Server | `production` |
| `PORT` | Server | Assigned port (e.g., `3000` or platform `$PORT`) |
| `SESSION_SECRET` | Server-only | Random >= 32-byte hex string (`openssl rand -hex 32`) |
| `ALLOWED_ORIGINS` | Server | Exact HTTPS origin(s), e.g., `https://bdb-beta.vercel.app` |
| `VITE_APP_URL` | Public/Server | Canonical HTTPS site URL |
| `VITE_API_BASE_URL` | Frontend build | Empty string if same-origin, or backend HTTPS URL |
| `VITE_SUPABASE_URL` | Frontend & Server | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Frontend & Server | Supabase public `anon` key |
| `SUPABASE_URL` | Server | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | Supabase `service_role` key (NEVER prefix with `VITE_`) |
| `GEMINI_API_KEY` | **Server-only** | Google Gemini API key (optional; helpdesk shows offline notice if omitted) |
| `GEMINI_MODEL` | Server | `gemini-2.5-flash` |

*(No Flutterwave, payment, or fundraising environment variables are required or supported.)*

---

## 3. Database Migration Steps (Supabase)

1. Take a manual database backup in Supabase Dashboard before applying migrations.
2. Apply migrations in chronological order:
   - `supabase/migrations/20260919000000_initial_campaign_schema.sql`
   - `supabase/migrations/20260920000000_grant_permissions.sql` (if not already applied)
   - `supabase/migrations/20261204000000_security_rls_payments_integrity.sql`
   - `supabase/migrations/20261204100000_remove_payment_runtime_dependencies.sql`
   - `supabase/migrations/20261204110000_lock_archived_tables_and_restrict_viewer.sql`
3. Verify in Supabase SQL Editor:
   - All 17 tables have `RLS enabled = true`.
   - `public.donations`, `public.campaign_finance_config`, and `public.payment_webhook_events` have zero privileges for `PUBLIC`, `anon`, `authenticated`, **and `service_role`**, and have active `BEFORE INSERT OR UPDATE OR DELETE` + `BEFORE TRUNCATE` read-only triggers.
   - `VIEWER` role is absent from RLS `SELECT` policies on `volunteers`, `community_feedback`, `event_registrations`, `contact_messages`, and `audit_logs`.
   - `SELECT public.get_public_transparency_totals();` returns `{"activeVolunteers": ..., "eventsCompleted": ...}`.

---

## 4. Administrator Provisioning

Run from a secure workstation with `.env.local` pointing to the target Supabase project:
```bash
PROVISION_ADMIN_EMAIL="director@buradumforhouse.ng" \
PROVISION_ADMIN_NAME="Campaign Director" \
PROVISION_ADMIN_ROLE="SUPER_ADMIN" \
PROVISION_ADMIN_PASSWORD="<12+-char-unique-password>" \
pnpm provision:admin
```

---

## 5. Production Build, CI & Smoke Tests

1. Build & validate locally with `pnpm` (same pipeline enforced by `.github/workflows/ci.yml`):
   ```bash
   pnpm install --frozen-lockfile
   pnpm lint
   pnpm typecheck
   pnpm test
   pnpm build
   ```
2. Optional live PostgreSQL RLS verification (staging environment only with dedicated test credentials):
   ```bash
   SUPABASE_INTEGRATION_TEST=true \
   SUPABASE_URL="https://<project>.supabase.co" \
   VITE_SUPABASE_ANON_KEY="<anon-key>" \
   SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
   pnpm test
   ```
3. Post-deploy smoke checks (HTTPS):
   - `GET /api/health` returns `{ status: "ok", databaseConfigured: true, authConfigured: true }`.
   - `GET /api/admin/overview` unauthenticated returns `401`.
   - Authenticated `VIEWER` receives `200` on `GET /api/admin/overview` (counts only) and `403` on `/api/admin/volunteers`, `/api/admin/feedback`, `/api/admin/events/:eventId/registrations`, `/api/admin/contact-messages`, and `/api/admin/audit-logs`.
   - `POST /api/donations/initialize`, `POST /api/webhooks/flutterwave`, and `/api/fundraising/config` return `404`.
   - Staff login via `POST /api/auth/login` sets `HttpOnly; Secure; SameSite=Lax` cookie and loads authorized `/api/admin/*` endpoints.
   - Volunteer, Community Voice, Contact, Newsletter, and Event RSVP submissions persist rows in Supabase.
