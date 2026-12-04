# BDB Project — Final Security Hardening Report

## 1. Executive Summary

This report documents the final security hardening, database privilege remediation, RBAC/UI privacy enforcement, package-manager standardization, and CI setup completed on the BDB campaign platform. All donation, fundraising, and Flutterwave payment features remain permanently removed.

---

## 2. Archived Payment Table Privilege Remediation

**Migration added:** `supabase/migrations/20261204110000_lock_archived_tables_and_restrict_viewer.sql`

Prior migration `20261204100000_remove_payment_runtime_dependencies.sql` revoked privileges on `public.donations`, `public.campaign_finance_config`, and `public.payment_webhook_events` from `PUBLIC`, `anon`, and `authenticated`, leaving `service_role` with prior `ALL` grants from `20261204000000_security_rls_payments_integrity.sql`.

The new idempotent migration enforces:
1. **Explicit Privilege Revocation (including `service_role`):**
   - `REVOKE ALL PRIVILEGES ON TABLE public.donations FROM PUBLIC, anon, authenticated, service_role;`
   - `REVOKE ALL PRIVILEGES ON TABLE public.campaign_finance_config FROM PUBLIC, anon, authenticated, service_role;`
   - `REVOKE ALL PRIVILEGES ON TABLE public.payment_webhook_events FROM PUBLIC, anon, authenticated, service_role;`
2. **RLS Default-Deny:** `ROW LEVEL SECURITY` remains enabled on all three archived tables, and residual `SELECT` / service-role policies on those tables are dropped.
3. **Database-Level Immutability Triggers:**
   - Function `public.prevent_archived_payment_table_mutations()` (`SET search_path = public`) raises `insufficient_privilege` (`42501`).
   - Attached via `BEFORE INSERT OR UPDATE OR DELETE` row triggers (`trg_*_archive_readonly`) and `BEFORE TRUNCATE` statement triggers (`trg_*_archive_no_truncate`) on all three archived tables.
4. **Optional Read-Only Archival Role:** Attempts creation of a `NOLOGIN NOINHERIT` role `bdb_finance_archivist` (handling `insufficient_privilege` safely if the host restricts `CREATEROLE`) with `SELECT`-only access (`USAGE ON SCHEMA public` + `SELECT` on the three tables) and zero write privileges. `service_role` receives zero privileges.
5. **Preserved Records:** Zero `DROP TABLE` or `DELETE FROM` statements are executed; existing historical records remain untouched. As standard in PostgreSQL/Supabase, the database owner/superuser retains DDL control inside the Supabase SQL Editor.

---

## 3. Restriction of `VIEWER` Access to Identifiable PII & Audit Logs

Both backend RBAC (`server/rbac.ts`) and PostgreSQL RLS policies (`supabase/migrations/20261204110000_lock_archived_tables_and_restrict_viewer.sql`) now align 1:1 and exclude `VIEWER` from personal records and operational audit trails:

| Resource / Table | Previous `VIEWER` Access | Remediated `VIEWER` Access | Authorized Operational Roles |
|---|---|---|---|
| `volunteers` / `/api/admin/volunteers` | Read allowed | **Denied (`403` / RLS blocked)** | `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `VOLUNTEER_MANAGER` |
| `community_feedback` / `/api/admin/feedback` | Read allowed | **Denied (`403` / RLS blocked)** | `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `CONTENT_MANAGER`, `COMMUNICATIONS_MANAGER` |
| `event_registrations` / `/api/admin/events/:eventId/registrations` | Read allowed | **Denied (`403` / RLS blocked)** | `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `EVENTS_MANAGER` |
| `contact_messages` / `/api/admin/contact-messages` | Backend RBAC allowed; RLS excluded | **Denied (`403` / RLS blocked)** | `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `COMMUNICATIONS_MANAGER`, `CONTENT_MANAGER` |
| `audit_logs` / `/api/admin/audit-logs` | Read allowed | **Denied (`403` / RLS blocked)** | `SUPER_ADMIN`, `CAMPAIGN_ADMIN`, `COMPLIANCE_OFFICER` |
| `/api/admin/overview` | Aggregate counts allowed | **Aggregate counts & civic totals only (zero PII)** | All 8 staff roles |

### Frontend Privacy Alignment
- `src/context/CampaignContext.tsx`: Replaced initial hardcoded volunteer/feedback state (`INITIAL_VOLUNTEERS` / `INITIAL_FEEDBACK`) with empty initial arrays populated strictly after authorized API responses; clears restricted arrays on `403`; fetches `/api/admin/overview` for aggregate counts (`adminOverviewCounts`).
- `src/components/admin/AdminDashboard.tsx`: Renders role-scoped tabs (`Community Voice`, `Volunteers`, `Audit Trail`, `Candidate Settings`) only when the authenticated user holds the corresponding role; renders an aggregate overview summary for `VIEWER` with zero PII leakage.

---

## 4. Verification Scope & Live Environment Notice

- **Verified locally (static + HTTP Express integration + JSDOM React tests):** `pnpm test` (`25 passed`, `3 skipped` live Supabase integration specs).
- **Not executed locally (requires live Supabase project):** Live SQL migration execution and `tests/supabase-rls.integration.test.ts` (gated by `SUPABASE_INTEGRATION_TEST=true` and target project credentials). Apply `20261204110000_lock_archived_tables_and_restrict_viewer.sql` in Supabase before running the optional live integration suite against staging.
