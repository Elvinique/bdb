# BDB Project — Database Architecture & Security Documentation

**Engine:** PostgreSQL (via Supabase)  
**Migrations:**
1. `supabase/migrations/20260919000000_initial_campaign_schema.sql` — Initial schema & ward seed data.
2. `supabase/migrations/20260920000000_grant_permissions.sql` — Legacy overpermissive grants (superseded & revoked by migration 3).
3. `supabase/migrations/20261204000000_security_rls_payments_integrity.sql` — Additive security, RLS, payment integrity, constraints, and atomic RPC migration.

---

## 1. Tables & Relationships

| Table | Purpose | Key Constraints & Relationships |
|---|---|---|
| `roles` | Staff RBAC role catalog (`SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `CONTENT_MANAGER`, `FINANCE_ADMIN`, `COMPLIANCE_OFFICER`, `VOLUNTEER_MANAGER`, `EVENTS_MANAGER`, `COMMUNICATIONS_MANAGER`, `VIEWER`) | PK `id TEXT` |
| `profiles` | Staff user profiles | PK `id UUID`, `email TEXT UNIQUE NOT NULL`, `auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE`, `is_active BOOLEAN` |
| `user_roles` | Staff role assignments | PK `id UUID`, `profile_id -> profiles(id) ON DELETE CASCADE`, `role_id -> roles(id) ON DELETE CASCADE`, `assigned_by -> profiles(id)`, `UNIQUE(profile_id, role_id)` |
| `geographic_areas` | Khana (19 wards) & Gokana (17 wards) | PK `id UUID`, `UNIQUE(lga_name, ward_number)` |
| `candidate_profile` | Public candidate & campaign metadata | PK `id UUID` |
| `campaign_priorities` | Legislative priority pillars | PK `id TEXT`, `status` (`PUBLISHED`, etc.) |
| `community_feedback` | Citizen Voice petitions | PK `id UUID`, `reference_code TEXT UNIQUE NOT NULL`, `assigned_to -> profiles(id)` |
| `volunteers` | Grassroots volunteer roster | PK `id UUID`, `volunteer_code TEXT UNIQUE NOT NULL` |
| `events` | Campaign events & town halls | PK `id TEXT`, `slug TEXT UNIQUE NOT NULL`, `CHECK (capacity >= 0 AND registered_count >= 0 AND registered_count <= capacity)` |
| `event_registrations` | Event attendee RSVPs | PK `id UUID`, `pass_code TEXT UNIQUE NOT NULL`, `event_id -> events(id) ON DELETE CASCADE`, `CHECK (seats >= 1 AND seats <= 10)`, `UNIQUE(event_id, email)` |
| `articles` | Campaign newsroom dispatches | PK `id TEXT`, `slug TEXT UNIQUE NOT NULL` |
| `campaign_finance_config` | Authoritative fundraising & compliance config (`id = 'MAIN'`) | `CHECK (payment_environment IN ('test', 'production'))`, `CHECK (min_donation_ngn > 0 AND max_donation_ngn >= min_donation_ngn)`, `enabled DEFAULT FALSE`, `compliance_approved DEFAULT FALSE` |
| `donations` | Voluntary contributions ledger | PK `id UUID`, `reference TEXT UNIQUE NOT NULL`, `flw_transaction_id TEXT UNIQUE`, `idempotency_key TEXT UNIQUE`, `CHECK (payment_status IN ('pending','processing','successful','failed','cancelled','refunded'))`, `CHECK (verification_status IN ('unverified','verified','mismatch','failed'))`, `CHECK (environment IN ('test','production'))`, `CHECK (amount > 0 AND amount <= 50000000)` |
| `payment_webhook_events` | Webhook deduplication & audit log | PK `id UUID`, `UNIQUE(provider, event_key)` |
| `contact_messages` | Direct liaison inquiries | PK `id UUID`, `reference_code TEXT UNIQUE NOT NULL`, `CHECK (status IN ('NEW','REVIEWED','RESPONDED','ARCHIVED'))` |
| `newsletter_subscribers` | Dispatch email subscribers | PK `id UUID`, `email TEXT UNIQUE NOT NULL`, `CHECK (status IN ('SUBSCRIBED','UNSUBSCRIBED'))` |
| `audit_logs` | Immutable operational & security audit log | PK `id UUID` |

---

## 2. Database Functions (RPCs)

- **`public.has_any_role(allowed_roles TEXT[])`** (`SECURITY DEFINER`, `SET search_path = public`): Checks whether `auth.uid()` maps to an active `profiles` row holding at least one matching role in `user_roles`.
- **`public.reserve_event_seats(...)`** (`SECURITY DEFINER`, executable by `service_role` only): Locks the target `events` row `FOR UPDATE`, validates `status = 'PUBLISHED'`, checks remaining seat capacity, prevents duplicate `(event_id, LOWER(email))` reservations, inserts into `event_registrations`, and increments `registered_count` atomically.
- **`public.get_public_transparency_totals()`** (`SECURITY DEFINER`, executable by `anon, authenticated, service_role`): Aggregates total contributions and donor count strictly where `payment_status = 'successful' AND verification_status = 'verified' AND environment = 'production'`, active/verified volunteers, and completed events.

---

## 3. Row Level Security (RLS) & Privileges Matrix

- **All 17 tables** have `ROW LEVEL SECURITY` enabled.
- All prior `anon` / `authenticated` `INSERT`, `SELECT`, and `ALTER DEFAULT PRIVILEGES` grants from `20260920000000_grant_permissions.sql` are explicitly revoked.
- **`anon` role**: `SELECT` only on `geographic_areas`, `candidate_profile`, `campaign_finance_config`, and `PUBLISHED` rows in `campaign_priorities`, `events`, `articles`. Zero direct access to PII, donations, webhooks, or audit logs.
- **`authenticated` (ordinary non-staff user)**: Same public read access plus `SELECT` on their own `profiles` and `user_roles` rows (`auth.uid() = auth_user_id`). Zero access to other users' PII or admin tables.
- **`authenticated` (staff roles)**: Read access scoped by `public.has_any_role(...)` per domain (e.g., `FINANCE_ADMIN` / `COMPLIANCE_OFFICER` for `donations`; `VOLUNTEER_MANAGER` for `volunteers`). All mutations go through the Express backend (`service_role`) with Zod validation and audit logging.
- **`service_role`**: Full server-side access, used exclusively in `server/` and `scripts/provision-admin.ts`.

---

## 4. Data Protection & Migration Notes

- Migration `20261204000000_security_rls_payments_integrity.sql` is **additive and idempotent** (`IF NOT EXISTS`, `DROP POLICY IF EXISTS`). Existing rows are preserved.
- Before applying in production, take a PostgreSQL snapshot via Supabase Dashboard -> Database -> Backups.
- Note: If any pre-existing `event_registrations` table contains duplicate `(event_id, email)` rows or `events.registered_count > events.capacity`, reconcile those duplicates before adding `uq_event_registrations_event_email` / `chk_events_capacity_counts` (or clean them in a pre-check query).
