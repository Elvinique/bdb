-- =============================================================================
-- BDB Campaign Platform — Security, RLS, Payment Integrity & Persistence Migration
-- Safe, additive, idempotent migration (preserves existing production data).
-- =============================================================================

-- 1. ADDITIVE SCHEMA ENHANCEMENTS
-- -----------------------------------------------------------------------------

-- Link profiles to Supabase Auth users (auth.users)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE;

-- Track who assigned a role
ALTER TABLE public.user_roles
  ADD COLUMN IF NOT EXISTS assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Authoritative fundraising & payment environment configuration
ALTER TABLE public.campaign_finance_config
  ADD COLUMN IF NOT EXISTS constituency TEXT DEFAULT 'Khana/Gokana Federal Constituency',
  ADD COLUMN IF NOT EXISTS payment_provider TEXT NOT NULL DEFAULT 'flutterwave',
  ADD COLUMN IF NOT EXISTS payment_environment TEXT NOT NULL DEFAULT 'test',
  ADD COLUMN IF NOT EXISTS supported_currencies JSONB NOT NULL DEFAULT '["NGN"]'::jsonb,
  ADD COLUMN IF NOT EXISTS min_donation_ngn NUMERIC NOT NULL DEFAULT 500,
  ADD COLUMN IF NOT EXISTS max_donation_ngn NUMERIC NOT NULL DEFAULT 50000000,
  ADD COLUMN IF NOT EXISTS compliance_approved BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_finance_payment_environment'
  ) THEN
    ALTER TABLE public.campaign_finance_config
      ADD CONSTRAINT chk_finance_payment_environment
      CHECK (payment_environment IN ('test', 'production'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_finance_min_max_amounts'
  ) THEN
    ALTER TABLE public.campaign_finance_config
      ADD CONSTRAINT chk_finance_min_max_amounts
      CHECK (min_donation_ngn > 0 AND max_donation_ngn >= min_donation_ngn);
  END IF;
END $$;

-- Donations ledger integrity, server-side verification, and test/production separation
ALTER TABLE public.donations
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'NGN',
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'test',
  ADD COLUMN IF NOT EXISTS flw_transaction_id TEXT,
  ADD COLUMN IF NOT EXISTS flw_ref TEXT,
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS provider_metadata JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Fix unsafe legacy column defaults without altering existing rows
ALTER TABLE public.donations ALTER COLUMN status SET DEFAULT 'PENDING';
ALTER TABLE public.donations ALTER COLUMN payment_provider SET DEFAULT 'flutterwave';
ALTER TABLE public.donations ALTER COLUMN compliance_checked SET DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_donations_payment_status'
  ) THEN
    ALTER TABLE public.donations
      ADD CONSTRAINT chk_donations_payment_status
      CHECK (payment_status IN ('pending', 'processing', 'successful', 'failed', 'cancelled', 'refunded'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_donations_environment'
  ) THEN
    ALTER TABLE public.donations
      ADD CONSTRAINT chk_donations_environment
      CHECK (environment IN ('test', 'production'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_donations_verification_status'
  ) THEN
    ALTER TABLE public.donations
      ADD CONSTRAINT chk_donations_verification_status
      CHECK (verification_status IN ('unverified', 'verified', 'mismatch', 'failed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_donations_amount_bounds'
  ) THEN
    ALTER TABLE public.donations
      ADD CONSTRAINT chk_donations_amount_bounds
      CHECK (amount > 0 AND amount <= 50000000);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_donations_frequency'
  ) THEN
    ALTER TABLE public.donations
      ADD CONSTRAINT chk_donations_frequency
      CHECK (frequency IN ('one-time', 'monthly'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_donations_flw_transaction_id'
  ) THEN
    ALTER TABLE public.donations
      ADD CONSTRAINT uq_donations_flw_transaction_id UNIQUE (flw_transaction_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_donations_idempotency_key'
  ) THEN
    ALTER TABLE public.donations
      ADD CONSTRAINT uq_donations_idempotency_key UNIQUE (idempotency_key);
  END IF;
END $$;

-- Event registrations constraints
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_event_registrations_seats'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD CONSTRAINT chk_event_registrations_seats CHECK (seats >= 1 AND seats <= 10);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_event_registrations_event_email'
  ) THEN
    ALTER TABLE public.event_registrations
      ADD CONSTRAINT uq_event_registrations_event_email UNIQUE (event_id, email);
  END IF;
END $$;

-- Events capacity constraint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_events_capacity_counts'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT chk_events_capacity_counts
      CHECK (capacity >= 0 AND registered_count >= 0 AND registered_count <= capacity);
  END IF;
END $$;

-- Webhook idempotency & audit table
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    provider TEXT NOT NULL DEFAULT 'flutterwave',
    event_key TEXT NOT NULL,
    event_type TEXT NOT NULL,
    tx_ref TEXT,
    flw_transaction_id TEXT,
    processing_status TEXT NOT NULL DEFAULT 'processed',
    payload_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, event_key)
);

-- Direct Contact Liaison Messages table
CREATE TABLE IF NOT EXISTS public.contact_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reference_code TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'REVIEWED', 'RESPONDED', 'ARCHIVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Newsletter Subscribers table
CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'SUBSCRIBED' CHECK (status IN ('SUBSCRIBED', 'UNSUBSCRIBED')),
    subscribed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    unsubscribed_at TIMESTAMPTZ
);

-- Useful performance & integrity indexes
CREATE INDEX IF NOT EXISTS idx_donations_payment_env ON public.donations (payment_status, verification_status, environment);
CREATE INDEX IF NOT EXISTS idx_donations_created_at ON public.donations (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_volunteers_email ON public.volunteers (email);
CREATE INDEX IF NOT EXISTS idx_volunteers_status ON public.volunteers (status);
CREATE INDEX IF NOT EXISTS idx_feedback_created_at ON public.community_feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_roles_profile ON public.user_roles (profile_id, role_id);
CREATE INDEX IF NOT EXISTS idx_profiles_auth_user ON public.profiles (auth_user_id);

-- 2. ROLE HELPER & ATOMIC SERVER FUNCTIONS
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.has_any_role(allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.profile_id
    WHERE p.auth_user_id = auth.uid()
      AND p.is_active = TRUE
      AND ur.role_id = ANY(allowed_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.reserve_event_seats(
  p_event_id TEXT,
  p_pass_code TEXT,
  p_attendee_name TEXT,
  p_email TEXT,
  p_phone TEXT,
  p_seats INT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_reg_id UUID;
BEGIN
  IF p_seats IS NULL OR p_seats < 1 OR p_seats > 10 THEN
    RAISE EXCEPTION 'INVALID_SEATS: Seats must be between 1 and 10.';
  END IF;

  SELECT * INTO v_event
  FROM public.events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EVENT_NOT_FOUND: Event does not exist.';
  END IF;

  IF v_event.status <> 'PUBLISHED' THEN
    RAISE EXCEPTION 'EVENT_UNAVAILABLE: Event is not open for registration.';
  END IF;

  IF v_event.registered_count + p_seats > v_event.capacity THEN
    RAISE EXCEPTION 'EVENT_FULL: Not enough seats remaining.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.event_registrations
    WHERE event_id = p_event_id AND LOWER(email) = LOWER(p_email)
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_RSVP: This email is already registered for this event.';
  END IF;

  INSERT INTO public.event_registrations (
    pass_code, event_id, attendee_name, email, phone, seats
  ) VALUES (
    p_pass_code, p_event_id, p_attendee_name, LOWER(p_email), NULLIF(p_phone, ''), p_seats
  ) RETURNING id INTO v_reg_id;

  UPDATE public.events
  SET registered_count = registered_count + p_seats
  WHERE id = p_event_id;

  RETURN jsonb_build_object(
    'registration_id', v_reg_id,
    'pass_code', p_pass_code,
    'event_id', p_event_id,
    'registered_count', v_event.registered_count + p_seats,
    'capacity', v_event.capacity
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_transparency_totals()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'totalContributionsAmount', COALESCE((
      SELECT SUM(amount)
      FROM public.donations
      WHERE payment_status = 'successful'
        AND verification_status = 'verified'
        AND environment = 'production'
    ), 0),
    'supporterCount', COALESCE((
      SELECT COUNT(*)
      FROM public.donations
      WHERE payment_status = 'successful'
        AND verification_status = 'verified'
        AND environment = 'production'
    ), 0),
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

-- 3. ENABLE ROW LEVEL SECURITY ON ALL PUBLIC TABLES
-- -----------------------------------------------------------------------------

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.geographic_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidate_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_priorities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_finance_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

-- 4. REVOKE OVERPERMISSIVE GRANTS & APPLY LEAST-PRIVILEGE GRANTS
-- -----------------------------------------------------------------------------

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ROUTINES FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO service_role;

-- Public read-only reference tables
GRANT SELECT ON TABLE public.geographic_areas TO anon, authenticated;
GRANT SELECT ON TABLE public.candidate_profile TO anon, authenticated;
GRANT SELECT ON TABLE public.campaign_priorities TO anon, authenticated;
GRANT SELECT ON TABLE public.events TO anon, authenticated;
GRANT SELECT ON TABLE public.articles TO anon, authenticated;
GRANT SELECT ON TABLE public.campaign_finance_config TO anon, authenticated;

-- Authenticated-only table grants (strictly filtered by RLS policies below)
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT SELECT ON TABLE public.user_roles TO authenticated;
GRANT SELECT ON TABLE public.roles TO authenticated;
GRANT SELECT ON TABLE public.community_feedback TO authenticated;
GRANT SELECT ON TABLE public.volunteers TO authenticated;
GRANT SELECT ON TABLE public.event_registrations TO authenticated;
GRANT SELECT ON TABLE public.donations TO authenticated;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;
GRANT SELECT ON TABLE public.contact_messages TO authenticated;
GRANT SELECT ON TABLE public.newsletter_subscribers TO authenticated;

-- Function execution grants
GRANT EXECUTE ON FUNCTION public.has_any_role(TEXT[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_transparency_totals() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reserve_event_seats(TEXT, TEXT, TEXT, TEXT, TEXT, INT) TO service_role;

-- 5. DROP LEGACY PERMISSIVE POLICIES & CREATE STRICT ROLE-BASED RLS POLICIES
-- -----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Public can submit community feedback" ON public.community_feedback;
DROP POLICY IF EXISTS "Public can register as volunteer" ON public.volunteers;
DROP POLICY IF EXISTS "Public can reserve event RSVP" ON public.event_registrations;
DROP POLICY IF EXISTS "Public can view published priorities" ON public.campaign_priorities;
DROP POLICY IF EXISTS "Public can view published events" ON public.events;
DROP POLICY IF EXISTS "Public can view published articles" ON public.articles;

-- Public reference content policies
DROP POLICY IF EXISTS "Public can read geographic areas" ON public.geographic_areas;
CREATE POLICY "Public can read geographic areas"
  ON public.geographic_areas FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public can read candidate profile" ON public.candidate_profile;
CREATE POLICY "Public can read candidate profile"
  ON public.candidate_profile FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public can read finance compliance config" ON public.campaign_finance_config;
CREATE POLICY "Public can read finance compliance config"
  ON public.campaign_finance_config FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public can view published priorities"
  ON public.campaign_priorities FOR SELECT
  TO anon, authenticated
  USING (status = 'PUBLISHED' OR public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'CONTENT_MANAGER']));

CREATE POLICY "Public can view published events"
  ON public.events FOR SELECT
  TO anon, authenticated
  USING (status = 'PUBLISHED' OR public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'EVENTS_MANAGER']));

CREATE POLICY "Public can view published articles"
  ON public.articles FOR SELECT
  TO anon, authenticated
  USING (status = 'PUBLISHED' OR public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'CONTENT_MANAGER']));

-- Profiles, roles, user_roles policies
DROP POLICY IF EXISTS "Users can view own profile or admins" ON public.profiles;
CREATE POLICY "Users can view own profile or admins"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = auth_user_id OR public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN']));

DROP POLICY IF EXISTS "Users can view own role assignments or super admin" ON public.user_roles;
CREATE POLICY "Users can view own role assignments or super admin"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = user_roles.profile_id AND p.auth_user_id = auth.uid()
    )
    OR public.has_any_role(ARRAY['SUPER_ADMIN'])
  );

DROP POLICY IF EXISTS "Admins can view role catalog" ON public.roles;
CREATE POLICY "Admins can view role catalog"
  ON public.roles FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN']));

-- Sensitive PII & operational tables (Admin read only; writes via backend service_role)
DROP POLICY IF EXISTS "Authorized staff can read community feedback" ON public.community_feedback;
CREATE POLICY "Authorized staff can read community feedback"
  ON public.community_feedback FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'CONTENT_MANAGER', 'COMMUNICATIONS_MANAGER', 'VIEWER']));

DROP POLICY IF EXISTS "Authorized staff can read volunteers" ON public.volunteers;
CREATE POLICY "Authorized staff can read volunteers"
  ON public.volunteers FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'VOLUNTEER_MANAGER', 'VIEWER']));

DROP POLICY IF EXISTS "Authorized staff can read event registrations" ON public.event_registrations;
CREATE POLICY "Authorized staff can read event registrations"
  ON public.event_registrations FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'EVENTS_MANAGER', 'VIEWER']));

DROP POLICY IF EXISTS "Authorized finance staff can read donations" ON public.donations;
CREATE POLICY "Authorized finance staff can read donations"
  ON public.donations FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'FINANCE_ADMIN', 'COMPLIANCE_OFFICER', 'VIEWER']));

DROP POLICY IF EXISTS "Authorized staff can read audit logs" ON public.audit_logs;
CREATE POLICY "Authorized staff can read audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'FINANCE_ADMIN', 'COMPLIANCE_OFFICER', 'VIEWER']));

DROP POLICY IF EXISTS "Authorized staff can read contact messages" ON public.contact_messages;
CREATE POLICY "Authorized staff can read contact messages"
  ON public.contact_messages FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'COMMUNICATIONS_MANAGER', 'CONTENT_MANAGER']));

DROP POLICY IF EXISTS "Authorized staff can read newsletter subscribers" ON public.newsletter_subscribers;
CREATE POLICY "Authorized staff can read newsletter subscribers"
  ON public.newsletter_subscribers FOR SELECT
  TO authenticated
  USING (public.has_any_role(ARRAY['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'COMMUNICATIONS_MANAGER']));
