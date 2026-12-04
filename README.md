# Engr. Buradum Baribefe Daniel Campaign Platform (BDB)

Official digital campaign, civic-engagement, and constituency participation platform for **Engr. Buradum Baribefe Daniel**, NNPP candidate for the **Federal House of Representatives — Khana/Gokana Federal Constituency, Rivers State, Nigeria (2027)**.

> **Platform Scope:** BDB is a strictly payment-free civic-engagement and campaign communications platform. Online donations, fundraising flows, and payment gateway integrations have been completely removed.

---

## 1. System Architecture

The application is built with **React 19 + Vite 6 + TypeScript + Tailwind CSS 4** on the frontend, paired with an **Express 4** backend API backed by **Supabase (PostgreSQL + Auth)** and **Google Gemini**.

```text
Browser (React 19 + Vite 6 + Tailwind CSS 4)
   │  HttpOnly Session Cookie + X-CSRF-Token + JSON API (VITE_API_BASE_URL or same-origin /api)
   ▼
Express 4 Backend (server.ts / server/app.ts)
   ├── Helmet CSP/Headers + CORS Allowlist + Sliding-Window Rate Limiters + Zod Validation
   ├── Supabase Auth + RBAC Session Manager (AES-256-GCM Encrypted HttpOnly Cookie)
   ├── Google Gemini Server Client (@google/genai)
   └── Supabase PostgreSQL (service_role client + RLS + Atomic RPCs)
```

---

## 2. Feature Status

| Feature Area | Status | Notes |
|---|---|---|
| Public campaign website & constituency views | **Implemented** | Candidate profile, 36-ward Khana/Gokana map & overview, newsroom, media gallery, social feed |
| Administrator authentication & RBAC | **Implemented** | Supabase Auth (`POST /api/auth/login`), AES-256-GCM HttpOnly cookies, CSRF, 8-role RBAC; requires Supabase credentials & provisioned admin account |
| Volunteer registration persistence | **Implemented** | `POST /api/volunteers` -> Zod validation -> Supabase `volunteers` |
| Community Voice feedback persistence | **Implemented** | `POST /api/community-feedback` -> Zod validation -> Supabase `community_feedback` |
| Event RSVP & atomic seat capacity | **Implemented** | `POST /api/events/rsvp` -> `reserve_event_seats()` PostgreSQL RPC |
| Direct contact & newsletter subscriptions | **Implemented** | `POST /api/contact` & `POST /api/newsletter/subscribe` -> Supabase tables |
| Civic participation transparency metrics | **Implemented** | Computed from verified DB `volunteers` and `events` via `get_public_transparency_totals()` |
| Beacon AI Helpdesk (Google Gemini) | **Implemented (Offline Pending Key)** | Server-side `/api/chat`; returns controlled `503 AI_UNCONFIGURED` when `GEMINI_API_KEY` is unset |
| Online donations / payment processing | **Removed** | All donation UI, Flutterwave code, and payment endpoints have been permanently removed |
| Transactional email notifications (Brevo/Resend) | **Planned** | Env placeholders exist; email dispatch is not yet wired |

---

## 3. API Endpoints

### Public & Civic Engagement Endpoints
- `GET /api/health` — Runtime health and non-secret configuration flags.
- `GET /api/public/bootstrap` — Initial public payload (civic participation counts, published events, articles, candidate profile).
- `GET /api/transparency` — Public volunteer and completed-event totals.
- `POST /api/volunteers` — Validated, rate-limited volunteer persistence.
- `POST /api/community-feedback` — Validated, rate-limited community petition persistence.
- `POST /api/events/rsvp` — Atomic seat reservation via PostgreSQL RPC.
- `POST /api/contact` — Validated, rate-limited direct liaison message persistence.
- `POST /api/newsletter/subscribe` — Idempotent dispatch subscription.
- `POST /api/chat` — Validated, rate-limited Gemini AI endpoint.

### Authentication Endpoints
- `GET /api/auth/session` — Verifies HttpOnly cookie and returns authenticated staff profile/roles.
- `POST /api/auth/login` — Authenticates via Supabase Auth, enforces active staff role in `user_roles`, sets HttpOnly + CSRF cookies.
- `POST /api/auth/refresh` — Refreshes Supabase session and rotates cookies (CSRF-protected).
- `POST /api/auth/logout` — Revokes token server-side, signs out Supabase session, clears cookies (CSRF-protected).

### Protected Staff Endpoints (`/api/admin/*`)
All require valid authenticated session + RBAC role permission + `X-CSRF-Token` on mutations:
- `GET /api/admin/overview` — Aggregate counts & civic totals (all staff roles including `VIEWER`; zero PII)
- `GET /api/admin/volunteers`, `PATCH /api/admin/volunteers/:id/status` — Volunteer roster (`SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `VOLUNTEER_MANAGER`)
- `GET /api/admin/feedback`, `PATCH /api/admin/feedback/:id/status` — Community petitions (`SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `CONTENT_MANAGER`, `COMMUNICATIONS_MANAGER`)
- `GET /api/admin/events/:eventId/registrations`, `PATCH /api/admin/events/:eventId/registrations/:regId` — Attendee RSVPs (`SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `EVENTS_MANAGER`)
- `GET /api/admin/contact-messages` — Direct liaison messages (`SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `COMMUNICATIONS_MANAGER`, `CONTENT_MANAGER`)
- `POST /api/admin/articles`, `PATCH /api/admin/articles/:id`
- `PATCH /api/admin/candidate-profile`
- `GET /api/admin/audit-logs` — Operational & security logs (`SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `COMPLIANCE_OFFICER`)
- `GET /api/admin/users`, `POST /api/admin/users/roles` (`SUPER_ADMIN` only)

---

## 4. Environment Variables

See `.env.example` for full documentation.
- **Public (`VITE_*` safe)**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_URL`, `VITE_API_BASE_URL`.
- **Server-only secrets (NEVER prefix with `VITE_`)**: `SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`.

---

## 5. Development, Build & Testing Commands

Standardized on **`pnpm@12.26.0`** (`Node.js >= 20`, LTS 22).

```bash
# Install dependencies (reproducible lockfile install)
pnpm install --frozen-lockfile

# Run development server (Express API + Vite HMR middleware)
pnpm dev

# Run ESLint across frontend, server, scripts, and tests
pnpm lint

# Run TypeScript check
pnpm typecheck

# Run automated test suite (Vitest)
pnpm test

# Production build (Vite frontend -> dist/ + esbuild server -> dist/server.cjs)
pnpm build

# Start production server
pnpm start

# Provision an administrator account (requires Supabase Auth + service role key)
pnpm provision:admin
```

Continuous Integration (`.github/workflows/ci.yml`) runs `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` on every push and pull request targeting `main`.

---

## 6. Security & Deployment Notes

- **Authentication & Privacy:** Uses Supabase Auth + server-side RBAC lookup + AES-256-GCM encrypted `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookies + double-submit `X-CSRF-Token` protection. `VIEWER` accounts are restricted to non-PII public content and aggregate overview counts (`GET /api/admin/overview`).
- **Database:** Row Level Security (RLS) is enabled on all 17 tables; legacy payment tables (`donations`, `campaign_finance_config`, `payment_webhook_events`) are archived read-only with all privileges revoked from `PUBLIC`, `anon`, `authenticated`, and `service_role`, protected by immutability triggers (`BEFORE INSERT OR UPDATE OR DELETE` and `BEFORE TRUNCATE`), and zero runtime dependencies. See [BDB_DATABASE_DOCUMENTATION.md](./BDB_DATABASE_DOCUMENTATION.md).
- **Deployment:** Vercel's static hosting (`https://bdb-beta.vercel.app`) does not automatically run `dist/server.cjs`. Deploy the Express backend on a Node.js host (or unified Node container) and configure `VITE_API_BASE_URL` and `ALLOWED_ORIGINS`. See [BDB_DEPLOYMENT_CHECKLIST.md](./BDB_DEPLOYMENT_CHECKLIST.md).
