# BDB Project — Application & Infrastructure Security Report

**Assessment Date:** 2026-12-04  
**Scope:** Full-stack React/Vite frontend, Express 4 backend, Supabase schema/RLS, Flutterwave payment workflow, Gemini AI integration, and secret management.

---

## 1. Authentication Security

- **Previous Vulnerability:** Static passcode `'2255'` embedded in `vite.config.ts` (`__ADMIN_PORTAL_PASSWORD__`), `.env.example`, `server.ts`, `CampaignContext.tsx`, and `AdminLoginModal.tsx`, paired with client-side `sessionStorage` trust.
- **Remediation:**
  - Removed all hardcoded credentials and client-side fallback authentication paths.
  - Authentication now uses **Supabase Auth** (`signInWithPassword`) executed server-side via `POST /api/auth/login`.
  - Session tokens are sealed in an **AES-256-GCM encrypted cookie** (`bdb_admin_session`) configured with `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` (in production).
  - Every authenticated request is independently verified against Supabase Auth (`auth.getUser(accessToken)`), session expiration (`expiresAt`), a server-side revocation blocklist (`revokedTokenHashes`), and active profile/role membership in `public.profiles` + `public.user_roles`.
  - Login brute-force protection enforces 10 attempts per 15-minute window per IP + email (`HTTP 429`).

---

## 2. Authorization Security (RBAC)

- **Model:** 9 explicit staff roles (`SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `CONTENT_MANAGER`, `FINANCE_ADMIN`, `COMPLIANCE_OFFICER`, `VOLUNTEER_MANAGER`, `EVENTS_MANAGER`, `COMMUNICATIONS_MANAGER`, `VIEWER`) plus unauthenticated public visitors and ordinary authenticated non-staff users (who receive `403 Forbidden` on admin login/routes).
- **Enforcement:**
  - Every `/api/admin/*` route passes through `sessionManager.requireAuth`, `sessionManager.requireCsrf` (double-submit `bdb_csrf_token` cookie vs `X-CSRF-Token` header), and `sessionManager.requirePermission(...)`.
  - Frontend UI never grants authorization; privileged operations are strictly authorized on the backend.

---

## 3. Payment Security (Flutterwave)

- **Previous Vulnerability:** Browser JS callback from Flutterwave v3.js directly marked donations `'Verified'` and incremented client-side financial totals.
- **Remediation:**
  - **Server Initialization (`POST /api/donations/initialize`):** Validates statutory limits (`₦500`–`₦50,000,000`), requires `declarationsAccepted === true`, checks authoritative fundraising status, supports `idempotencyKey`, and inserts a `pending`/`processing` donation row before checkout.
  - **Server Verification (`POST /api/donations/verify`):** Calls Flutterwave `GET /v3/transactions/:id/verify` directly using `FLW_SECRET_KEY`. Verifies `status === 'successful'`, `tx_ref === donation.reference`, exact `amount`, exact `currency`, and uniqueness of `flw_transaction_id` (`409` on transaction ID reuse). Mismatches mark `verification_status = 'mismatch'` and log a `FLAGGED` audit event.
  - **Webhook Security (`POST /api/webhooks/flutterwave`):** Verifies `verif-hash` with `crypto.timingSafeEqual` (via SHA-256 normalized digest comparison), deduplicates events in `payment_webhook_events`, independently re-verifies with Flutterwave API, and handles `refund.completed`.
  - **Test vs Production Separation:** Cross-environment keys (`FLWPUBK_TEST-` in production or live keys in test) fail fast at startup. Public transparency totals strictly filter `environment = 'production' AND payment_status = 'successful' AND verification_status = 'verified'`.

---

## 4. Database & Row Level Security (RLS)

- Migration `20261204000000_security_rls_payments_integrity.sql` enables RLS on all 17 tables, revokes `PUBLIC` / `anon` / `authenticated` schema-wide table/sequence/default privileges, and removes permissive `WITH CHECK (true)` `anon` policies.
- PII tables (`donations`, `volunteers`, `community_feedback`, `event_registrations`, `contact_messages`, `newsletter_subscribers`, `audit_logs`, `profiles`, `user_roles`) are inaccessible to `anon` via PostgREST and restricted to authorized staff roles via `public.has_any_role(...)`.
- `SUPABASE_SERVICE_ROLE_KEY` is restricted exclusively to the Express backend (`server/store.ts`, `server/auth.ts`, `scripts/provision-admin.ts`).

---

## 5. Secret Management

- Frontend `vite.config.ts` `define` block removed completely.
- `server/env.ts` blocks startup if any server-only secret (`SUPABASE_SERVICE_ROLE_KEY`, `FLW_SECRET_KEY`, `GEMINI_API_KEY`) is prefixed with `VITE_`, and requires `SESSION_SECRET` (>= 32 chars) in production.
- Built bundle scan (`dist/assets/*.js`) confirmed zero occurrences of `2255`, `SUPABASE_SERVICE_ROLE_KEY`, `FLW_SECRET_KEY`, `FLW_WEBHOOK_HASH`, `GEMINI_API_KEY`, or `__ADMIN_PORTAL_PASSWORD__`.
- **Git History Note:** `.git` metadata is not present in this local workspace archive. If this codebase was previously pushed to GitHub (`Elvinique/bdb`), run a secret scan (`gitleaks` / `trufflehog`) across full Git history and rotate any credentials ever present in `.env` / `.env.local` or legacy `2255` passcodes.

---

## 6. API Security & Privacy Risks

- **Security Controls:** `helmet` CSP & security headers, `cors` strict origin allowlist (`ALLOWED_ORIGINS`), `100kb` JSON body limit, sliding-window rate limiters (global, login, public forms, AI chat), strict Zod validation, sanitized provider metadata storage (no card PAN/CVV/tokens stored), and centralized error responses hiding internal stack traces.
- **Privacy (NDPR Minimization):** Only fields strictly needed for receipts, volunteering, feedback, or event check-in are collected. Public endpoints return aggregate counts only (`get_public_transparency_totals()`), never donor/volunteer/attendee PII.

---

## 7. Remaining Security Concerns

1. **In-Memory Rate Limiting & Revocation Store:** `SlidingWindowRateLimiter` and `revokedTokenHashes` are stored in process memory. For multi-instance or serverless deployments, back these with Redis or a Supabase table.
2. **External Penetration / Live Integration Verification:** Live Supabase Auth, Supabase RLS policy execution under `anon`/`authenticated` JWTs, and live Flutterwave sandbox webhook delivery require execution against deployed Supabase & Flutterwave environments.
3. **Email Verification / SPF-DKIM:** Transactional email notifications are not yet active; when enabled, configure SPF, DKIM, and DMARC on the sending domain.
