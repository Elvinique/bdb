-- =============================================================================
-- BDB Campaign Platform — Safe Removal of Runtime Payment Dependencies
-- Preserves historical donation/finance records in read-only archival status.
-- Do NOT delete historical records; see BDB_PAYMENT_REMOVAL_REPORT.md for
-- manual archival export procedures if decommission is desired later.
-- =============================================================================

-- 1. Remove runtime dependency on donations from public transparency RPC
CREATE OR REPLACE FUNCTION public.get_public_transparency_totals()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'activeVolunteers', COALESCE((
      SELECT COUNT(*)
      FROM public.volunteers
      WHERE status IN ('ACTIVE', 'VERIFIED')
    ), 0),
    'eventsCompleted', COALESCE((
      SELECT COUNT(*)
      FROM public.events
      WHERE status = 'COMPLETED'
    ), 0)
  );
$$;

-- 2. Lock legacy finance config row if present (non-destructive)
UPDATE public.campaign_finance_config
SET enabled = FALSE,
    compliance_approved = FALSE,
    updated_at = NOW()
WHERE id = 'MAIN';

-- 3. Remove public/authenticated access to legacy payment/finance tables
REVOKE ALL ON TABLE public.donations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.campaign_finance_config FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.payment_webhook_events FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Public can read finance compliance config" ON public.campaign_finance_config;
DROP POLICY IF EXISTS "Authorized finance staff can read donations" ON public.donations;

-- Ensure RLS remains enabled on all archived payment tables with zero client access
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_finance_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

-- 4. Remove FINANCE_ADMIN from active audit_logs read policy while preserving roles table integrity
DROP POLICY IF EXISTS "Authorized staff can read audit logs" ON public.audit_logs;
CREATE POLICY "Authorized staff can read audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'COMPLIANCE_OFFICER', 'VIEWER']));

-- 5. Annotate archived payment tables for DBA clarity
COMMENT ON TABLE public.donations IS
  'ARCHIVED (READ-ONLY): Historical contribution ledger retained for legal/accounting archival. Unused by application runtime.';
COMMENT ON TABLE public.campaign_finance_config IS
  'ARCHIVED (READ-ONLY): Legacy fundraising configuration retained for historical reference. Unused by application runtime.';
COMMENT ON TABLE public.payment_webhook_events IS
  'ARCHIVED (READ-ONLY): Historical Flutterwave webhook log retained for audit reference. Unused by application runtime.';
