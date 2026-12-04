import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { PERMISSION_ROLES } from '../server/rbac';

describe('Supabase Schema, RLS, Archived Payment Lock & VIEWER Restriction Verification', () => {
  const securityMigrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261204000000_security_rls_payments_integrity.sql'
  );
  const removalMigrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261204100000_remove_payment_runtime_dependencies.sql'
  );
  const lockAndViewerMigrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261204110000_lock_archived_tables_and_restrict_viewer.sql'
  );

  const securitySql = fs.readFileSync(securityMigrationPath, 'utf8');
  const removalSql = fs.readFileSync(removalMigrationPath, 'utf8');
  const lockAndViewerSql = fs.readFileSync(lockAndViewerMigrationPath, 'utf8');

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
    for (const sql of [removalSql, lockAndViewerSql]) {
      expect(sql).not.toMatch(/DROP TABLE/i);
      expect(sql).not.toMatch(/DELETE FROM/i);
    }

    expect(removalSql).toContain('REVOKE ALL ON TABLE public.donations FROM PUBLIC, anon, authenticated;');
    expect(removalSql).toContain('REVOKE ALL ON TABLE public.campaign_finance_config FROM PUBLIC, anon, authenticated;');
    expect(removalSql).toContain('REVOKE ALL ON TABLE public.payment_webhook_events FROM PUBLIC, anon, authenticated;');

    // Public transparency RPC no longer queries public.donations
    const rpcSection = removalSql
      .split('CREATE OR REPLACE FUNCTION public.get_public_transparency_totals()')[1]
      .split('$$;')[0];
    expect(rpcSection).not.toContain('public.donations');
    expect(rpcSection).toContain('public.volunteers');
    expect(rpcSection).toContain('public.events');
  });

  it('revokes ALL privileges including service_role on archived payment tables and enforces read-only triggers', () => {
    for (const tbl of ['donations', 'campaign_finance_config', 'payment_webhook_events']) {
      expect(lockAndViewerSql).toContain(`ALTER TABLE IF EXISTS public.${tbl} ENABLE ROW LEVEL SECURITY;`);
      expect(lockAndViewerSql).toContain(
        `REVOKE ALL PRIVILEGES ON TABLE public.${tbl} FROM PUBLIC, anon, authenticated, service_role;`
      );
      expect(lockAndViewerSql).toContain(`trg_${tbl}_archive_readonly`);
      expect(lockAndViewerSql).toContain(`trg_${tbl}_archive_no_truncate`);
      expect(lockAndViewerSql).not.toMatch(new RegExp(`GRANT .* ON TABLE public\\.${tbl} TO service_role`, 'i'));
    }

    expect(lockAndViewerSql).toContain('DROP POLICY IF EXISTS "Public can read finance compliance config" ON public.campaign_finance_config;');
    expect(lockAndViewerSql).toContain('DROP POLICY IF EXISTS "Authorized finance staff can read donations" ON public.donations;');
    expect(lockAndViewerSql).toContain('GRANT SELECT ON TABLE public.donations TO bdb_finance_archivist;');
    expect(lockAndViewerSql).not.toContain('GRANT INSERT ON TABLE public.donations');
    expect(lockAndViewerSql).not.toContain('GRANT UPDATE ON TABLE public.donations');
    expect(lockAndViewerSql).not.toContain('GRANT DELETE ON TABLE public.donations');
  });

  it('removes VIEWER from sensitive PII & audit RLS policies and matches server/rbac.ts 1:1', () => {
    const policyChecks: Array<{
      table: string;
      policyName: string;
      permission: keyof typeof PERMISSION_ROLES;
    }> = [
      {
        table: 'community_feedback',
        policyName: 'Authorized staff can read community feedback',
        permission: 'feedback:read',
      },
      {
        table: 'volunteers',
        policyName: 'Authorized staff can read volunteers',
        permission: 'volunteers:read',
      },
      {
        table: 'event_registrations',
        policyName: 'Authorized staff can read event registrations',
        permission: 'events:read',
      },
      {
        table: 'contact_messages',
        policyName: 'Authorized staff can read contact messages',
        permission: 'contact:read',
      },
      {
        table: 'audit_logs',
        policyName: 'Authorized staff can read audit logs',
        permission: 'audit:read',
      },
    ];

    for (const check of policyChecks) {
      const marker = `CREATE POLICY "${check.policyName}"\n  ON public.${check.table} FOR SELECT`;
      expect(lockAndViewerSql).toContain(marker);
      const policyBlock = lockAndViewerSql.split(marker)[1].split(';')[0];

      // Must NOT include VIEWER anywhere in the RLS USING clause
      expect(policyBlock).not.toContain("'VIEWER'");
      expect(PERMISSION_ROLES[check.permission]).not.toContain('VIEWER');

      // Verify exact alignment between DB RLS role list and server/rbac.ts
      for (const role of PERMISSION_ROLES[check.permission]) {
        expect(policyBlock).toContain(`'${role}'`);
      }
    }
  });
});
