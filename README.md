# Engr. Buradum Baribefe Daniel Campaign Platform (BDB)

Official digital campaign, civic-engagement, and constituency participation platform for **Engr. Buradum Baribefe Daniel**, NNPP candidate for the **Federal House of Representatives — Khana/Gokana Federal Constituency, Rivers State, Nigeria (2027)**.

---

## 1. Actual System Architecture

Contrary to earlier planning drafts, the implemented application is a **React 19 + Vite 6 + TypeScript + Tailwind CSS 4** single-page frontend served alongside (or connected to) an **Express 4** backend API backed by **Supabase (PostgreSQL + Auth)**, **Flutterwave**, and **Google Gemini**.

```text
Browser (React 19 + Vite 6 + Tailwind CSS 4)
   │  HttpOnly Session Cookie + X-CSRF-Token + JSON API (VITE_API_BASE_URL or same-origin /api)
   ▼
Express 4 Backend (server.ts / server/app.ts)
   ├── Helmet CSP/Headers + CORS Allowlist + Sliding-Window Rate Limiters + Zod Validation
   ├── Supabase Auth + RBAC Session Manager (AES-256-GCM Encrypted HttpOnly Cookie)
   ├── Flutterwave Server Gateway (Initialize + /verify API + verif-hash Webhook Handler)
   ├── Google Gemini Server Client (@google/genai)
   └── Supabase PostgreSQL (service_role client + RLS + Atomic RPCs)
```

---

## 2. Feature Implementation Status

| Feature Area | Status | Notes |
|---|---|---|
| Public campaign website & constituency views | **Implemented** | React 19 UI, responsive navigation, candidate profile, 36-ward Khana/Gokana overview |
| Administrator authentication & RBAC | **Implemented** | Supabase Auth (`POST /api/auth/login`), AES-256-GCM HttpOnly cookies, CSRF, 9-role RBAC; requires Supabase credentials & provisioned admin account |
| Volunteer registration persistence | **Implemented** | `POST /api/volunteers` -> Zod validation -> Supabase `volunteers` |
| Community Voice feedback persistence | **Implemented** | `POST /api/community-feedback` -> Zod validation -> Supabase `community_feedback` |
| Event RSVP & atomic seat capacity | **Implemented** | `POST /api/events/rsvp` -> `reserve_event_seats()` PostgreSQL RPC |
| Direct contact & newsletter subscriptions | **Implemented** | `POST /api/contact` & `POST /api/newsletter/subscribe` -> Supabase tables |
| Flutterwave donation verification & webhook | **Implemented (Test Mode Default)** | Server initialization, `/api/donations/verify`, and `/api/webhooks/flutterwave` (`verif-hash` + independent verify); live fundraising disabled pending compliance approval |
| Public financial transparency totals | **Implemented** | Computed exclusively from `successful` + `verified` + `production` DB records via `get_public_transparency_totals()` |
| Beacon AI Helpdesk (Google Gemini) | **Implemented (Disabled Pending Key)** | Server-side `/api/chat`; returns controlled `503 AI_UNCONFIGURED` when `GEMINI_API_KEY` is unset |
| Live production payment processing | **Disabled Pending Configuration** | Requires Flutterwave live merchant onboarding, legal compliance sign-off, `PAYMENT_ENVIRONMENT=production`, and `LIVE_FUNDRAISING_ENABLED=true` |
| Transactional email notifications (Brevo/Resend) | **Planned** | Env placeholders exist; email dispatch is not yet wired |

---

## 3. API Endpoints

### Public & Submission Endpoints
- `GET /api/health` — Runtime health and non-secret configuration flags.
- `GET /api/public/bootstrap` — Initial public payload (fundraising config, transparency totals, published events, articles, candidate profile).
- `GET /api/fundraising/config` (aliases: `/api/compliance/config`, `/api/payments/config`) — Authoritative server fundraising status, limits, environment (`test`/`production`), and public key when enabled.
- `GET /api/transparency` — Verified production-only transparency totals.
- `POST /api/volunteers` — Validated, rate-limited volunteer persistence.
- `POST /api/community-feedback` — Validated, rate-limited community petition persistence.
- `POST /api/events/rsvp` — Atomic seat reservation via PostgreSQL RPC.
- `POST /api/contact` — Validated, rate-limited direct liaison message persistence.
- `POST /api/newsletter/subscribe` — Idempotent dispatch subscription.
- `POST /api/donations/initialize` — Validates compliance limits and creates a `pending`/`processing` donation record.
- `POST /api/donations/verify` — Independently verifies transaction with Flutterwave `GET /v3/transactions/:id/verify`.
- `POST /api/webhooks/flutterwave` — Verifies `verif-hash`, deduplicates events in `payment_webhook_events`, independently verifies transaction, handles refunds.
- `POST /api/chat` — Validated, rate-limited Gemini AI endpoint.

### Authentication Endpoints
- `GET /api/auth/session` — Verifies HttpOnly cookie and returns authenticated staff profile/roles.
- `POST /api/auth/login` — Authenticates via Supabase Auth, enforces active staff role in `user_roles`, sets HttpOnly + CSRF cookies.
- `POST /api/auth/refresh` — Refreshes Supabase session and rotates cookies (CSRF-protected).
- `POST /api/auth/logout` — Revokes token server-side, signs out Supabase session, clears cookies (CSRF-protected).

### Protected Staff Endpoints (`/api/admin/*`)
All require valid authenticated session + RBAC role permission + `X-CSRF-Token` on mutations:
- `GET /api/admin/overview`
- `GET /api/admin/donations`, `PATCH /api/admin/donations/:id/status`, `POST /api/admin/transparency/recalculate`
- `GET /api/admin/volunteers`, `PATCH /api/admin/volunteers/:id/status`
- `GET /api/admin/feedback`, `PATCH /api/admin/feedback/:id/status`
- `GET /api/admin/events/:eventId/registrations`, `PATCH /api/admin/events/:eventId/registrations/:regId`
- `GET /api/admin/contact-messages`
- `POST /api/admin/articles`, `PATCH /api/admin/articles/:id`
- `PATCH /api/admin/candidate-profile`
- `GET /api/admin/compliance`, `PATCH /api/admin/compliance`
- `GET /api/admin/audit-logs`
- `GET /api/admin/users`, `POST /api/admin/users/roles` (`SUPER_ADMIN` only)

---

## 4. Environment Variables

See `.env.example` for full documentation. Critical rules:
- **Public (`VITE_*` safe)**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_URL`, `VITE_API_BASE_URL`.
- **Server-only secrets (NEVER prefix with `VITE_`)**: `SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `FLW_SECRET_KEY`, `FLW_WEBHOOK_HASH`, `GEMINI_API_KEY`.
- `server/env.ts` validates startup config and blocks cross-environment Flutterwave keys (e.g., `FLW*_TEST-` cannot run in `PAYMENT_ENVIRONMENT=production`).

---

## 5. Development, Build & Testing Commands

```bash
# Install dependencies
pnpm install

# Run development server (Express API + Vite HMR middleware)
npm run dev

# TypeScript strict check
npm run typecheck

# Production build (Vite frontend -> dist/ + esbuild server -> dist/server.cjs)
npm run build

# Start production server
npm start

# Run automated test suite (Vitest: auth, payments, API, RLS migration, React UI)
npm test

# Provision an administrator account (requires Supabase Auth + service role key)
npm run provision:admin
```

---

## 6. Security Model & Limitations

- **Authentication**: Uses Supabase Auth + server-side RBAC lookup + AES-256-GCM encrypted `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookies + double-submit `X-CSRF-Token` protection. No credentials are stored in `sessionStorage`, `localStorage`, or Vite client bundles.
- **Database**: Row Level Security (RLS) is enabled on all 17 public tables; `anon` has zero access to PII or financial tables. See [BDB_DATABASE_DOCUMENTATION.md](./BDB_DATABASE_DOCUMENTATION.md).
- **Rate Limiting**: In-memory sliding-window rate limiters protect `/api/*`, `/api/auth/login`, form endpoints, and `/api/chat`. Note: in multi-instance horizontal scaling, replace in-memory rate limiting and token revocation caches with Redis or database-backed stores.
- **Deployment**: Vercel's static hosting (`https://bdb-beta.vercel.app`) does not automatically run the persistent Express server (`server.ts`). Deploy the Express backend separately on a Node.js host (or unified Node container) and configure `VITE_API_BASE_URL` and `ALLOWED_ORIGINS`. See [BDB_DEPLOYMENT_CHECKLIST.md](./BDB_DEPLOYMENT_CHECKLIST.md).
