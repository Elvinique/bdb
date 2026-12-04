import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

describe('Supabase Schema, RLS & Safe Payment Removal Migration Verification', () => {
  const securityMigrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261204000000_security_rls_payments_integrity.sql'
  );
  const removalMigrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261204100000_remove_payment_runtime_dependencies.sql'
  );

  const securitySql = fs.readFileSync(securityMigrationPath, 'utf8');
  const removalSql = fs.readFileSync(removalMigrationPath, 'utf8');

  it('enables RLS on all tables and revokes overpermissive anon/authenticated privileges', () => {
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
      expect(securitySql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
    expect(securitySql).toContain('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;');
    expect(securitySql).not.toContain('WITH CHECK (true)');
  });

  it('safely archives legacy payment tables without deleting production records or breaking shared tables', () => {
    expect(removalSql).not.toMatch(/DROP TABLE/i);
    expect(removalSql).not.toMatch(/DELETE FROM/i);

    expect(removalSql).toContain('REVOKE ALL ON TABLE public.donations FROM PUBLIC, anon, authenticated;');
    expect(removalSql).toContain('REVOKE ALL ON TABLE public.campaign_finance_config FROM PUBLIC, anon, authenticated;');
    expect(removalSql).toContain('REVOKE ALL ON TABLE public.payment_webhook_events FROM PUBLIC, anon, authenticated;');

    expect(removalSql).toContain('DROP POLICY IF EXISTS "Public can read finance compliance config" ON public.campaign_finance_config;');
    expect(removalSql).toContain('DROP POLICY IF EXISTS "Authorized finance staff can read donations" ON public.donations;');

    // Public transparency RPC no longer queries public.donations
    const rpcSection = removalSql.split('CREATE OR REPLACE FUNCTION public.get_public_transparency_totals()')[1].split('$$;')[0];
    expect(rpcSection).not.toContain('public.donations');
    expect(rpcSection).toContain('public.volunteers');
    expect(rpcSection).toContain('public.events');
  });
});
