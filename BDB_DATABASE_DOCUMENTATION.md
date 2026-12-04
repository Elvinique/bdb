# BDB Project — Database Architecture & Security Documentation

**Engine:** PostgreSQL (via Supabase)  
**Migrations:**
1. `supabase/migrations/20260919000000_initial_campaign_schema.sql` — Initial schema & ward seed data.
2. `supabase/migrations/20260920000000_grant_permissions.sql` — Legacy overpermissive grants (revoked by migration 3).
3. `supabase/migrations/20261204000000_security_rls_payments_integrity.sql` — Security, RLS, constraints, contact/newsletter tables, and atomic RPCs.
4. `supabase/migrations/20261204100000_remove_payment_runtime_dependencies.sql` — Safe removal of runtime payment dependencies; moves historical donation/finance/webhook tables to read-only archival status without deleting production data.

---

## 1. Active Application Tables

| Table | Purpose | Key Constraints & Relationships |
|---|---|---|
| `roles` | Staff RBAC role catalog (`SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `CONTENT_MANAGER`, `COMPLIANCE_OFFICER`, `VOLUNTEER_MANAGER`, `EVENTS_MANAGER`, `COMMUNICATIONS_MANAGER`, `VIEWER`) | PK `id TEXT` (`FINANCE_ADMIN` retained in catalog for FK integrity only; unused in runtime RBAC) |
| `profiles` | Staff user profiles | PK `id UUID`, `email TEXT UNIQUE NOT NULL`, `auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE`, `is_active BOOLEAN` |
| `user_roles` | Staff role assignments | PK `id UUID`, `profile_id -> profiles(id) ON DELETE CASCADE`, `role_id -> roles(id) ON DELETE CASCADE`, `assigned_by -> profiles(id)`, `UNIQUE(profile_id, role_id)` |
| `geographic_areas` | Khana (19 wards) & Gokana (17 wards) | PK `id UUID`, `UNIQUE(lga_name, ward_number)` |
| `candidate_profile` | Public candidate & campaign metadata | PK `id UUID` |
| `campaign_priorities` | Legislative priority pillars | PK `id TEXT`, `status` |
| `community_feedback` | Citizen Voice petitions | PK `id UUID`, `reference_code TEXT UNIQUE NOT NULL`, `assigned_to -> profiles(id)` |
| `volunteers` | Grassroots volunteer roster | PK `id UUID`, `volunteer_code TEXT UNIQUE NOT NULL` |
| `events` | Campaign events & town halls | PK `id TEXT`, `slug TEXT UNIQUE NOT NULL`, `CHECK (capacity >= 0 AND registered_count >= 0 AND registered_count <= capacity)` |
| `event_registrations` | Event attendee RSVPs | PK `id UUID`, `pass_code TEXT UNIQUE NOT NULL`, `event_id -> events(id) ON DELETE CASCADE`, `CHECK (seats >= 1 AND seats <= 10)`, `UNIQUE(event_id, email)` |
| `articles` | Campaign newsroom dispatches | PK `id TEXT`, `slug TEXT UNIQUE NOT NULL` |
| `contact_messages` | Direct liaison inquiries | PK `id UUID`, `reference_code TEXT UNIQUE NOT NULL`, `CHECK (status IN ('NEW','REVIEWED','RESPONDED','ARCHIVED'))` |
| `newsletter_subscribers` | Dispatch email subscribers | PK `id UUID`, `email TEXT UNIQUE NOT NULL`, `CHECK (status IN ('SUBSCRIBED','UNSUBSCRIBED'))` |
| `audit_logs` | Immutable operational & security audit log | PK `id UUID` |

---

## 2. Archived Tables (Non-Runtime, Read-Only Retention)

The following tables are **unused by the application runtime** and preserved non-destructively in Supabase for legal, accounting, and audit retention:

- `public.donations` — All `PUBLIC`, `anon`, and `authenticated` grants and RLS policies are revoked by migration `20261204100000_remove_payment_runtime_dependencies.sql`.
- `public.campaign_finance_config` — `enabled` and `compliance_approved` locked to `FALSE`; all `PUBLIC`, `anon`, and `authenticated` grants/policies revoked.
- `public.payment_webhook_events` — All `PUBLIC`, `anon`, and `authenticated` grants revoked.

---

## 3. Database Functions (RPCs)

- **`public.has_any_role(allowed_roles TEXT[])`** (`SECURITY DEFINER`, `SET search_path = public`): Checks whether `auth.uid()` maps to an active `profiles` row holding at least one matching role in `user_roles`.
- **`public.reserve_event_seats(...)`** (`SECURITY DEFINER`, `service_role` only): Atomically locks `events`, validates capacity, prevents duplicate `(event_id, LOWER(email))`, inserts `event_registrations`, and increments `registered_count`.
- **`public.get_public_transparency_totals()`** (`SECURITY DEFINER`, `anon, authenticated, service_role`): Returns `{ activeVolunteers, eventsCompleted }` strictly from `public.volunteers` and `public.events` (zero dependency on `public.donations`).

---

## 4. Row Level Security (RLS) Summary

- **All 17 tables** have `ROW LEVEL SECURITY` enabled.
- `anon` has `SELECT` only on `geographic_areas`, `candidate_profile`, and `PUBLISHED` rows in `campaign_priorities`, `events`, `articles`.
- `authenticated` (ordinary user) can additionally read only their own `profiles` and `user_roles` rows.
- `authenticated` (staff roles) can read domain tables scoped by `public.has_any_role(...)`.
- Archived payment tables (`donations`, `campaign_finance_config`, `payment_webhook_events`) have **zero** `anon` or `authenticated` grants or policies.
