# BDB — Post-Payment-Removal Security Report

**Date:** 2026-12-04  
**Scope:** Security posture after complete removal of donations, fundraising, and Flutterwave payment processing.

---

## 1. Security Improvements Achieved by Removing Payment Processing

1. **Elimination of Financial Fraud & Payment Bypass Surface:**
   - Removed all payment initialization, transaction verification, and webhook endpoints (`/api/donations/initialize`, `/api/donations/verify`, `/api/webhooks/flutterwave`, `/api/fundraising/config`, `/api/compliance/config`, `/api/payments/config`). Every one of these routes now returns `HTTP 404`.
2. **Tighter Content Security Policy (CSP) & Zero Third-Party Checkout Scripts:**
   - Removed `<script src="https://checkout.flutterwave.com/v3.js"></script>` from `index.html` and removed `https://checkout.flutterwave.com`, `https://api.flutterwave.com`, and `https://*.flutterwave.com` from `helmet` CSP `scriptSrc`, `connectSrc`, and `frameSrc` in `server/app.ts`.
   - `scriptSrc` is now strictly restricted to `'self'`.
3. **Reduced Secret Footprint:**
   - Removed `FLW_PUBLIC_KEY`, `FLW_SECRET_KEY`, `FLW_WEBHOOK_HASH`, `PAYMENT_ENVIRONMENT`, `TEST_FUNDRAISING_ENABLED`, and `LIVE_FUNDRAISING_ENABLED`.
   - Only `SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, and optional `GEMINI_API_KEY` remain as server-side secrets.
4. **Least-Privilege Database & RBAC Tightening:**
   - Migration `20261204100000_remove_payment_runtime_dependencies.sql` revokes all `PUBLIC`, `anon`, and `authenticated` privileges on `donations`, `campaign_finance_config`, and `payment_webhook_events`, removing any PostgREST access to legacy donor PII or financial config.
   - Removed `FINANCE_ADMIN` and all `donations:*` / `compliance:*` permissions from `server/rbac.ts`.

---

## 2. Preserved Security Controls

- **Authentication:** Server-side Supabase Auth (`POST /api/auth/login`) with active profile + `user_roles` verification, AES-256-GCM encrypted `HttpOnly`, `SameSite=Lax` (`Secure` in production) session cookies, and server-side token revocation on logout (`POST /api/auth/logout`).
- **Authorization & CSRF:** All `/api/admin/*` routes enforce `requireAuth`, `requireCsrf` (`X-CSRF-Token` double-submit), and `requirePermission`.
- **API Hardening:** `helmet` security headers, strict `cors` allowlist (`ALLOWED_ORIGINS`), `100kb` JSON body limit, Zod input validation, and sliding-window rate limiters across global API, login, public forms, and AI chat.
- **Database RLS:** All 17 tables have RLS enabled; public visitors have read-only access solely to non-PII reference/published tables.

---

## 3. Verification That No Payment Endpoint Remains Exposed

Verified through both direct code inspection (`server/app.ts`, `server/store.ts`, `src/`) and automated HTTP tests (`tests/no-payments.test.ts`):
- All 11 legacy public and admin payment/donation/fundraising/webhook endpoints return `HTTP 404` for both anonymous callers and authenticated `SUPER_ADMIN` sessions.
- `GET /api/health`, `GET /api/transparency`, and `GET /api/public/bootstrap` expose zero payment or fundraising fields.
- Production build `dist/assets/` contains zero Flutterwave or donation code.

---

## 4. Remaining Security Concerns

1. **In-Memory Rate Limiting & Session Revocation:** `SlidingWindowRateLimiter` and `revokedTokenHashes` are process-local. Multi-instance scaling requires backing them with Redis or PostgreSQL.
2. **Manual Database Migration Execution Required:** `supabase/migrations/20261204100000_remove_payment_runtime_dependencies.sql` (along with `20261204000000_security_rls_payments_integrity.sql` if not yet applied) must be executed against the live Supabase database.
3. **Production Hosting Separation:** The persistent Express server (`dist/server.cjs`) must be deployed and configured with HTTPS, `SESSION_SECRET`, `ALLOWED_ORIGINS`, and `VITE_API_BASE_URL` (Vercel static hosting alone does not run `server.ts`).
