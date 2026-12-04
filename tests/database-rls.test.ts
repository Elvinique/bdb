import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

describe('Priority 3: Supabase Schema, Grants & RLS Migration Verification', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261204000000_security_rls_payments_integrity.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  it('enables RLS on all sensitive and public tables', () => {
    const expectedTables = [
      'roles',
      'profiles',
      'user_roles',
      'geographic_areas',
      'candidate_profile',
      'campaign_priorities',
      'community_feedback',
      'volunteers',
      'events',
      'event_registrations',
      'articles',
      'campaign_finance_config',
      'donations',
      'audit_logs',
      'payment_webhook_events',
      'contact_messages',
      'newsletter_subscribers',
    ];

    for (const table of expectedTables) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it('revokes overpermissive anon/authenticated table and default privileges', () => {
    expect(sql).toContain('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('DROP POLICY IF EXISTS "Public can submit community feedback" ON public.community_feedback;');
    expect(sql).toContain('DROP POLICY IF EXISTS "Public can register as volunteer" ON public.volunteers;');
    expect(sql).toContain('DROP POLICY IF EXISTS "Public can reserve event RSVP" ON public.event_registrations;');
  });

  it('does not grant anon SELECT or INSERT on PII tables and restricts PII policies to authorized roles', () => {
    const piiTables = [
      'volunteers',
      'community_feedback',
      'event_registrations',
      'donations',
      'audit_logs',
      'contact_messages',
      'newsletter_subscribers',
      'payment_webhook_events',
    ];

    for (const table of piiTables) {
      expect(sql).not.toContain(`ON TABLE public.${table} TO anon`);
      expect(sql).not.toContain(`ON public.${table} FOR SELECT\n  TO anon`);
      expect(sql).not.toContain(`ON public.${table} FOR INSERT\n  TO anon`);
    }

    expect(sql).not.toContain('WITH CHECK (true)');
    expect(sql).toContain("ALTER TABLE public.donations ALTER COLUMN status SET DEFAULT 'PENDING';");
    expect(sql).toContain("WHERE payment_status = 'successful'");
    expect(sql).toContain("AND verification_status = 'verified'");
    expect(sql).toContain("AND environment = 'production'");
  });
});
