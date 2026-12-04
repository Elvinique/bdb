# BDB Project — Database Architecture & Security Documentation

**Engine:** PostgreSQL (via Supabase)  
**Migrations (in chronological order):**
1. `supabase/migrations/20260919000000_initial_campaign_schema.sql` — Initial schema & ward seed data.
2. `supabase/migrations/20260920000000_grant_permissions.sql` — Legacy overpermissive grants (revoked by migration 3).
3. `supabase/migrations/20261204000000_security_rls_payments_integrity.sql` — Security, RLS, constraints, contact/newsletter tables, and atomic RPCs.
4. `supabase/migrations/20261204100000_remove_payment_runtime_dependencies.sql` — Safe removal of runtime payment dependencies and `get_public_transparency_totals()` decoupling from `public.donations`.
5. `supabase/migrations/20261204110000_lock_archived_tables_and_restrict_viewer.sql` — Revokes ALL privileges (including `service_role`) on archived payment tables, enforces immutability triggers (`INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`), and removes `VIEWER` access from sensitive PII & audit RLS policies.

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

## 2. Archived Payment Tables & Exact Privilege Model

The following historical tables are **unused by the application runtime** and preserved non-destructively in PostgreSQL for legal, accounting, and audit retention:

- `public.donations`
- `public.campaign_finance_config`
- `public.payment_webhook_events`

### Database Enforcement Guarantees (`20261204110000_lock_archived_tables_and_restrict_viewer.sql`)
1. **Privilege Revocation:** `REVOKE ALL PRIVILEGES` is executed for `PUBLIC`, `anon`, `authenticated`, **and `service_role`** on all three tables. The application runtime (`service_role`) has **zero** `SELECT`, `INSERT`, `UPDATE`, `DELETE`, or `TRUNCATE` privileges on these archived tables.
2. **RLS Default-Deny:** `ROW LEVEL SECURITY` remains enabled on all three tables, and permissive SELECT policies (`Public can read finance compliance config`, `Authorized finance staff can read donations`, `Service role only payment webhooks`) are dropped.
3. **Database-Level Immutability Triggers:** `public.prevent_archived_payment_table_mutations()` is attached via `BEFORE INSERT OR UPDATE OR DELETE` row triggers and `BEFORE TRUNCATE` statement triggers on all three tables, raising SQLSTATE `42501` (`insufficient_privilege`) on any write or truncation attempt.
4. **Optional Read-Only Archival Role:** Where PostgreSQL `CREATEROLE` is permitted, migration creates a `NOLOGIN NOINHERIT` role `bdb_finance_archivist` granted `SELECT`-only access (`USAGE ON SCHEMA public` + `SELECT`) on the three archived tables. If a hosted environment withholds `CREATEROLE`, the block logs a `NOTICE` and skips role creation while preserving full revocation for `PUBLIC`, `anon`, `authenticated`, and `service_role`.
5. **Privilege Boundary Note:** As in all PostgreSQL/Supabase clusters, the PostgreSQL table owner / superuser role (used by Supabase SQL Editor / `postgres`) inherently retains owner/DDL authority unless altered by infrastructure admins. All API and application roles (`anon`, `authenticated`, `service_role`) are blocked from reading or modifying historical payment rows.

---

## 3. Database Functions (RPCs)

- **`public.has_any_role(allowed_roles TEXT[])`** (`SECURITY DEFINER`, `SET search_path = public`): Checks whether `auth.uid()` maps to an active `profiles` row holding at least one matching role in `user_roles`.
- **`public.reserve_event_seats(...)`** (`SECURITY DEFINER`, `service_role` only): Atomically locks `events`, validates capacity, prevents duplicate `(event_id, LOWER(email))`, inserts `event_registrations`, and increments `registered_count`.
- **`public.get_public_transparency_totals()`** (`SECURITY DEFINER`, `anon, authenticated, service_role`): Returns `{ activeVolunteers, eventsCompleted }` strictly from `public.volunteers` and `public.events` (zero dependency on `public.donations`).

---

## 4. Row Level Security (RLS) & RBAC Alignment

- **All 17 tables** have `ROW LEVEL SECURITY` enabled.
- **`anon`** has `SELECT` only on `geographic_areas`, `candidate_profile`, and `PUBLISHED` rows in `campaign_priorities`, `events`, and `articles`.
- **`authenticated` (ordinary user)** can additionally read only their own `profiles` and `user_roles` rows.
- **`authenticated` (staff roles)** are strictly scoped via `public.has_any_role(...)` matching `server/rbac.ts` 1:1:
  - `public.community_feedback`: `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `CONTENT_MANAGER`, `COMMUNICATIONS_MANAGER` (`VIEWER` excluded)
  - `public.volunteers`: `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `VOLUNTEER_MANAGER` (`VIEWER` excluded)
  - `public.event_registrations`: `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `EVENTS_MANAGER` (`VIEWER` excluded)
  - `public.contact_messages`: `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `COMMUNICATIONS_MANAGER`, `CONTENT_MANAGER` (`VIEWER` excluded)
  - `public.newsletter_subscribers`: `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `COMMUNICATIONS_MANAGER` (`VIEWER` excluded)
  - `public.audit_logs`: `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `COMPLIANCE_OFFICER` (`VIEWER` excluded)
- **`VIEWER`** access in the application is restricted strictly to non-PII public campaign data (`articles`, `candidate_profile`) and aggregate overview counts (`GET /api/admin/overview`).
