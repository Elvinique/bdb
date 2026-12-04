# BDB Project — Production Deployment Checklist (Payment-Free Architecture)

**Target Frontend Reference:** `https://bdb-beta.vercel.app`  
**Backend Runtime:** Express 4 (`dist/server.cjs`) on Node.js >= 20

---

## 1. Hosting Architecture Requirement

The repository builds a static React/Vite frontend (`dist/index.html` + `dist/assets/`) AND a persistent Express 4 Node server (`dist/server.cjs`).

**Vercel static hosting does NOT run `dist/server.cjs` as a persistent Express server automatically.** Choose one of two supported topologies:

- **Option A (Recommended — Unified Node Host):** Deploy the entire built application (`npm run build && npm start`) to a Node.js hosting provider (Render, Railway, Fly.io, or VPS behind HTTPS proxy). Same-origin cookies (`bdb_admin_session`, `bdb_csrf_token`) work out of the box with `VITE_API_BASE_URL=""`.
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
3. Verify in Supabase SQL Editor:
   - All 17 tables have `RLS enabled = true`.
   - `public.donations`, `public.campaign_finance_config`, and `public.payment_webhook_events` have zero `anon` or `authenticated` grants or policies.
   - `SELECT public.get_public_transparency_totals();` returns `{"activeVolunteers": ..., "eventsCompleted": ...}`.

---

## 4. Administrator Provisioning

Run from a secure workstation with `.env.local` pointing to the target Supabase project:
```bash
PROVISION_ADMIN_EMAIL="director@buradumforhouse.ng" \
PROVISION_ADMIN_NAME="Campaign Director" \
PROVISION_ADMIN_ROLE="SUPER_ADMIN" \
PROVISION_ADMIN_PASSWORD="<12+-char-unique-password>" \
npm run provision:admin
```

---

## 5. Production Build & Smoke Tests

1. Build & test:
   ```bash
   pnpm install --frozen-lockfile
   npm run typecheck
   npm test
   npm run build
   ```
2. Post-deploy smoke checks (HTTPS):
   - `GET /api/health` returns `{ status: "ok", databaseConfigured: true, authConfigured: true }`.
   - `GET /api/admin/overview` unauthenticated returns `401`.
   - `POST /api/donations/initialize`, `POST /api/webhooks/flutterwave`, and `/api/fundraising/config` return `404`.
   - Staff login via `POST /api/auth/login` sets `HttpOnly; Secure; SameSite=Lax` cookie and loads `/api/admin/overview`.
   - Volunteer, Community Voice, Contact, Newsletter, and Event RSVP submissions persist rows in Supabase.
