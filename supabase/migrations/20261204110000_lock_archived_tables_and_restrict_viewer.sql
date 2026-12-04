-- =============================================================================
-- BDB CAMPAIGN PLATFORM: LOCK ARCHIVED PAYMENT TABLES & RESTRICT VIEWER RLS
-- Migration: 20261204110000_lock_archived_tables_and_restrict_viewer.sql
--
-- Purpose:
--   1. Revoke ALL privileges (including from service_role) on retained
--      historical payment tables:
--        - public.donations
--        - public.campaign_finance_config
--        - public.payment_webhook_events
--   2. Enforce archival read-only immutability via triggers and optional
--      NOLOGIN archival role (SELECT-only when CREATEROLE is available).
--   3. Remove VIEWER access from sensitive PII and operational audit RLS
--      policies so PostgreSQL RLS matches server/rbac.ts 1:1.
-- =============================================================================

-- 1. KEEP RLS ENABLED & REVOKE ALL PRIVILEGES (INCLUDING service_role)
-- -----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.campaign_finance_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.donations FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL PRIVILEGES ON TABLE public.campaign_finance_config FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL PRIVILEGES ON TABLE public.payment_webhook_events FROM PUBLIC, anon, authenticated, service_role;

-- Drop any residual permissive policies on archived payment tables (default deny)
DROP POLICY IF EXISTS "Public can read finance compliance config" ON public.campaign_finance_config;
DROP POLICY IF EXISTS "Authorized finance staff can read donations" ON public.donations;
DROP POLICY IF EXISTS "Service role only payment webhooks" ON public.payment_webhook_events;

-- 2. OPTIONAL DEDICATED READ-ONLY ARCHIVAL ROLE (NO LOGIN, SELECT ONLY)
-- -----------------------------------------------------------------------------
-- Note: Managed Postgres environments without CREATEROLE skip role creation
-- gracefully while keeping PUBLIC/anon/authenticated/service_role revoked.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bdb_finance_archivist') THEN
    CREATE ROLE bdb_finance_archivist NOLOGIN NOINHERIT;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping bdb_finance_archivist role creation due to insufficient privileges';
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bdb_finance_archivist') THEN
    GRANT USAGE ON SCHEMA public TO bdb_finance_archivist;
    GRANT SELECT ON TABLE public.donations TO bdb_finance_archivist;
    GRANT SELECT ON TABLE public.campaign_finance_config TO bdb_finance_archivist;
    GRANT SELECT ON TABLE public.payment_webhook_events TO bdb_finance_archivist;
  END IF;
END
$$;

-- 3. IMMUTABILITY TRIGGER GUARD ON ARCHIVED PAYMENT TABLES
-- -----------------------------------------------------------------------------
-- Prevents INSERT, UPDATE, and DELETE on retained historical records by any
-- application/runtime session. Only the PostgreSQL database owner/superuser
-- can alter DDL if formal data retention disposal is ever executed.
CREATE OR REPLACE FUNCTION public.prevent_archived_payment_table_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Archived payment table "%" is read-only and cannot be modified (%).', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

DROP TRIGGER IF EXISTS trg_donations_archive_readonly ON public.donations;
CREATE TRIGGER trg_donations_archive_readonly
  BEFORE INSERT OR UPDATE OR DELETE ON public.donations
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_archived_payment_table_mutations();

DROP TRIGGER IF EXISTS trg_donations_archive_no_truncate ON public.donations;
CREATE TRIGGER trg_donations_archive_no_truncate
  BEFORE TRUNCATE ON public.donations
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_archived_payment_table_mutations();

DROP TRIGGER IF EXISTS trg_campaign_finance_config_archive_readonly ON public.campaign_finance_config;
CREATE TRIGGER trg_campaign_finance_config_archive_readonly
  BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_finance_config
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_archived_payment_table_mutations();

DROP TRIGGER IF EXISTS trg_campaign_finance_config_archive_no_truncate ON public.campaign_finance_config;
CREATE TRIGGER trg_campaign_finance_config_archive_no_truncate
  BEFORE TRUNCATE ON public.campaign_finance_config
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_archived_payment_table_mutations();

DROP TRIGGER IF EXISTS trg_payment_webhook_events_archive_readonly ON public.payment_webhook_events;
CREATE TRIGGER trg_payment_webhook_events_archive_readonly
  BEFORE INSERT OR UPDATE OR DELETE ON public.payment_webhook_events
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_archived_payment_table_mutations();

DROP TRIGGER IF EXISTS trg_payment_webhook_events_archive_no_truncate ON public.payment_webhook_events;
CREATE TRIGGER trg_payment_webhook_events_archive_no_truncate
  BEFORE TRUNCATE ON public.payment_webhook_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_archived_payment_table_mutations();

-- 4. RESTRICT VIEWER ROLE FROM IDENTIFIABLE PII & AUDIT LOGS (MATCH RBAC 1:1)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authorized staff can read community feedback" ON public.community_feedback;
CREATE POLICY "Authorized staff can read community feedback"
  ON public.community_feedback FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'CONTENT_MANAGER', 'COMMUNICATIONS_MANAGER']));

DROP POLICY IF EXISTS "Authorized staff can read volunteers" ON public.volunteers;
CREATE POLICY "Authorized staff can read volunteers"
  ON public.volunteers FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'VOLUNTEER_MANAGER']));

DROP POLICY IF EXISTS "Authorized staff can read event registrations" ON public.event_registrations;
CREATE POLICY "Authorized staff can read event registrations"
  ON public.event_registrations FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'EVENTS_MANAGER']));

DROP POLICY IF EXISTS "Authorized staff can read contact messages" ON public.contact_messages;
CREATE POLICY "Authorized staff can read contact messages"
  ON public.contact_messages FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'COMMUNICATIONS_MANAGER', 'CONTENT_MANAGER']));

DROP POLICY IF EXISTS "Authorized staff can read audit logs" ON public.audit_logs;
CREATE POLICY "Authorized staff can read audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'COMPLIANCE_OFFICER']));
