import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

const runLiveIntegration =
  process.env.SUPABASE_INTEGRATION_TEST === 'true' &&
  Boolean(
    process.env.SUPABASE_URL &&
      process.env.VITE_SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );

describe.skipIf(!runLiveIntegration)(
  'Live Supabase PostgreSQL RLS & Archived Payment Privilege Integration',
  () => {
    const supabaseUrl = process.env.SUPABASE_URL || '';
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY || '';
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

    it('denies service_role SELECT and INSERT on archived payment tables', async () => {
      const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      for (const table of ['donations', 'campaign_finance_config', 'payment_webhook_events']) {
        const selectRes = await serviceClient.from(table).select('*').limit(1);
        expect(selectRes.error, `service_role SELECT on ${table} must fail`).not.toBeNull();

        const insertRes = await serviceClient.from(table).insert({});
        expect(insertRes.error, `service_role INSERT on ${table} must fail`).not.toBeNull();
      }
    });

    it('blocks anon access to sensitive PII tables and archived payment tables', async () => {
      const anonClient = createClient(supabaseUrl, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      for (const table of [
        'volunteers',
        'community_feedback',
        'event_registrations',
        'contact_messages',
        'audit_logs',
        'donations',
        'campaign_finance_config',
        'payment_webhook_events',
      ]) {
        const res = await anonClient.from(table).select('*').limit(1);
        const denied = Boolean(res.error) || (Array.isArray(res.data) && res.data.length === 0);
        expect(denied, `anon must not read rows from ${table}`).toBe(true);
      }
    });

    it('blocks authenticated VIEWER credentials from PII tables when viewer test credentials are provided', async () => {
      const viewerEmail = process.env.SUPABASE_TEST_VIEWER_EMAIL;
      const viewerPassword = process.env.SUPABASE_TEST_VIEWER_PASSWORD;
      if (!viewerEmail || !viewerPassword) {
        return;
      }

      const viewerClient = createClient(supabaseUrl, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const signIn = await viewerClient.auth.signInWithPassword({
        email: viewerEmail,
        password: viewerPassword,
      });
      expect(signIn.error).toBeNull();

      for (const table of [
        'volunteers',
        'community_feedback',
        'event_registrations',
        'contact_messages',
        'audit_logs',
      ]) {
        const res = await viewerClient.from(table).select('*').limit(1);
        const denied = Boolean(res.error) || (Array.isArray(res.data) && res.data.length === 0);
        expect(denied, `VIEWER must not access rows in ${table}`).toBe(true);
      }
    });
  }
);
