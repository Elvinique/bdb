import fs from 'fs';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { extractCookies, startTestServer } from './helpers/mockDeps';

describe('Payment & Donation Complete Removal Verification', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      await closers.pop()!();
    }
  });

  it('returns 404 for all legacy payment, donation, fundraising, and webhook endpoints', async () => {
    const ctx = await startTestServer();
    closers.push(ctx.close);

    // Log in as SUPER_ADMIN to confirm even authenticated admins get 404 on removed admin payment routes
    ctx.authProvider.users.set('super@bdb.ng', {
      authUserId: 'auth-super-1',
      password: 'SuperStrongPassword!123',
    });
    ctx.store.profiles.push({
      profileId: 'prof-super-1',
      authUserId: 'auth-super-1',
      email: 'super@bdb.ng',
      fullName: 'Super Administrator',
      isActive: true,
      roles: ['SUPER_ADMIN'],
    });
    const loginRes = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'super@bdb.ng', password: 'SuperStrongPassword!123' }),
    });
    const cookies = extractCookies(loginRes);
    const cookieHeader = `bdb_admin_session=${cookies.bdb_admin_session}; bdb_csrf_token=${cookies.bdb_csrf_token}`;
    const csrf = decodeURIComponent(cookies.bdb_csrf_token);

    const removedEndpoints: Array<{ method: string; url: string; authed?: boolean }> = [
      { method: 'GET', url: '/api/fundraising/config' },
      { method: 'GET', url: '/api/compliance/config' },
      { method: 'GET', url: '/api/payments/config' },
      { method: 'POST', url: '/api/donations/initialize' },
      { method: 'POST', url: '/api/donations/verify' },
      { method: 'POST', url: '/api/webhooks/flutterwave' },
      { method: 'GET', url: '/api/admin/donations', authed: true },
      { method: 'PATCH', url: '/api/admin/donations/123/status', authed: true },
      { method: 'POST', url: '/api/admin/transparency/recalculate', authed: true },
      { method: 'GET', url: '/api/admin/compliance', authed: true },
      { method: 'PATCH', url: '/api/admin/compliance', authed: true },
    ];

    for (const ep of removedEndpoints) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (ep.authed) {
        headers.Cookie = cookieHeader;
        headers['X-CSRF-Token'] = csrf;
      }
      const res = await fetch(`${ctx.baseUrl}${ep.url}`, {
        method: ep.method,
        headers,
        body: ep.method === 'GET' ? undefined : JSON.stringify({}),
      });
      expect(res.status, `${ep.method} ${ep.url} should be 404`).toBe(404);
    }
  });

  it('exposes zero payment or fundraising metadata on /api/health, /api/transparency, and /api/public/bootstrap', async () => {
    const ctx = await startTestServer();
    closers.push(ctx.close);

    const health = (await (await fetch(`${ctx.baseUrl}/api/health`)).json()) as Record<string, unknown>;
    expect(health.paymentEnvironment).toBeUndefined();
    expect(health.paymentProvider).toBeUndefined();

    const transparency = (await (await fetch(`${ctx.baseUrl}/api/transparency`)).json()) as {
      data: Record<string, unknown>;
    };
    expect(transparency.data.totalContributionsAmount).toBeUndefined();
    expect(transparency.data.supporterCount).toBeUndefined();
    expect(transparency.data.excludesTestTransactions).toBeUndefined();
    expect(typeof transparency.data.activeVolunteers).toBe('number');
    expect(typeof transparency.data.eventsCompleted).toBe('number');

    const bootstrap = (await (await fetch(`${ctx.baseUrl}/api/public/bootstrap`)).json()) as {
      fundraisingConfig?: unknown;
      transparency: Record<string, unknown>;
    };
    expect(bootstrap.fundraisingConfig).toBeUndefined();
    expect(bootstrap.transparency.totalContributionsAmount).toBeUndefined();
  });

  it('contains no Flutterwave script in index.html or payment modules in src/ or server/', () => {
    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    expect(indexHtml.toLowerCase()).not.toContain('flutterwave');

    expect(fs.existsSync(path.resolve(process.cwd(), 'server/flutterwave.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/lib/payments/flutterwave.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/lib/payments/provider.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/components/modals/DonationModal.tsx'))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/components/home/DonationSection.tsx'))).toBe(false);
  });
});
