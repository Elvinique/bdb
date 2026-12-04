import { afterEach, describe, expect, it } from 'vitest';
import { encryptSessionCookie } from '../server/security';
import { extractCookies, startTestServer } from './helpers/mockDeps';

describe('Priority 1: Administrator Authentication & RBAC Authorization', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      await closers.pop()!();
    }
  });

  async function setupUsers() {
    const ctx = await startTestServer();
    closers.push(ctx.close);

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

    ctx.authProvider.users.set('volmgr@bdb.ng', {
      authUserId: 'auth-vol-1',
      password: 'VolunteerPassword!123',
    });
    ctx.store.profiles.push({
      profileId: 'prof-vol-1',
      authUserId: 'auth-vol-1',
      email: 'volmgr@bdb.ng',
      fullName: 'Volunteer Coordinator',
      isActive: true,
      roles: ['VOLUNTEER_MANAGER'],
    });

    // Ordinary non-admin user
    ctx.authProvider.users.set('citizen@bdb.ng', {
      authUserId: 'auth-user-1',
      password: 'OrdinaryUserPass!123',
    });
    ctx.store.profiles.push({
      profileId: 'prof-user-1',
      authUserId: 'auth-user-1',
      email: 'citizen@bdb.ng',
      fullName: 'Ordinary Citizen',
      isActive: true,
      roles: [],
    });

    return ctx;
  }

  it('rejects anonymous access to protected admin routes with 401', async () => {
    const { baseUrl } = await setupUsers();

    for (const endpoint of [
      '/api/admin/overview',
      '/api/admin/donations',
      '/api/admin/volunteers',
      '/api/admin/feedback',
      '/api/admin/audit-logs',
      '/api/admin/users',
    ]) {
      const res = await fetch(`${baseUrl}${endpoint}`);
      expect(res.status).toBe(401);
    }
  });

  it('rejects invalid credentials (including legacy 2255 passcode) with 401', async () => {
    const { baseUrl, store } = await setupUsers();

    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'super@bdb.ng', password: 'WrongPassword123!' }),
    });
    expect(res.status).toBe(401);
    expect(store.auditLogs.some((l) => l.action === 'ADMIN_LOGIN_FAILED')).toBe(true);

    // Ensure short legacy passcode '2255' fails validation cleanly
    const legacyRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'super@bdb.ng', password: '2255' }),
    });
    expect(legacyRes.status).toBe(400);
  });

  it('denies ordinary users without admin roles with 403 Forbidden', async () => {
    const { baseUrl, store } = await setupUsers();

    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'citizen@bdb.ng', password: 'OrdinaryUserPass!123' }),
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(store.auditLogs.some((l) => l.action === 'ADMIN_LOGIN_UNAUTHORIZED')).toBe(true);
  });

  it('issues HttpOnly session cookie + CSRF cookie on valid login and enforces RBAC + CSRF', async () => {
    const { baseUrl } = await setupUsers();

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'volmgr@bdb.ng', password: 'VolunteerPassword!123' }),
    });
    expect(loginRes.status).toBe(200);
    const setCookies = loginRes.headers.getSetCookie();
    expect(setCookies.some((c) => c.includes('bdb_admin_session=') && c.includes('HttpOnly'))).toBe(true);

    const cookies = extractCookies(loginRes);
    const cookieHeader = `bdb_admin_session=${cookies.bdb_admin_session}; bdb_csrf_token=${cookies.bdb_csrf_token}`;

    // Allowed: reading volunteers
    const volRes = await fetch(`${baseUrl}/api/admin/volunteers`, {
      headers: { Cookie: cookieHeader },
    });
    expect(volRes.status).toBe(200);

    // Forbidden: VOLUNTEER_MANAGER cannot manage users or update compliance
    const usersRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Cookie: cookieHeader },
    });
    expect(usersRes.status).toBe(403);

    const complianceRes = await fetch(`${baseUrl}/api/admin/compliance`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': decodeURIComponent(cookies.bdb_csrf_token),
      },
      body: JSON.stringify({ enabled: true }),
    });
    expect(complianceRes.status).toBe(403);

    // Missing CSRF header on state-changing request is rejected with 403
    const missingCsrfRes = await fetch(`${baseUrl}/api/admin/volunteers/fake-id/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
      },
      body: JSON.stringify({ status: 'VERIFIED' }),
    });
    expect(missingCsrfRes.status).toBe(403);
  });

  it('rejects tampered, expired, and revoked sessions (logout revocation)', async () => {
    const { baseUrl, config } = await setupUsers();

    // 1. Tampered session cookie
    const tamperedRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: 'bdb_admin_session=invalid.tampered.cookie' },
    });
    expect(tamperedRes.status).toBe(401);

    // 2. Expired session cookie
    const expiredCookie = encryptSessionCookie(
      {
        jti: 'expired-jti',
        authUserId: 'auth-super-1',
        profileId: 'prof-super-1',
        email: 'super@bdb.ng',
        fullName: 'Super Administrator',
        accessToken: 'any-token',
        refreshToken: 'any-refresh',
        expiresAt: Math.floor(Date.now() / 1000) - 60,
      },
      config.sessionSecret
    );
    const expiredRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: `bdb_admin_session=${expiredCookie}` },
    });
    expect(expiredRes.status).toBe(401);

    // 3. Valid login -> logout -> replay old cookie must be 401
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'super@bdb.ng', password: 'SuperStrongPassword!123' }),
    });
    expect(loginRes.status).toBe(200);
    const cookies = extractCookies(loginRes);
    const cookieHeader = `bdb_admin_session=${cookies.bdb_admin_session}; bdb_csrf_token=${cookies.bdb_csrf_token}`;

    const beforeLogout = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Cookie: cookieHeader },
    });
    expect(beforeLogout.status).toBe(200);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-CSRF-Token': decodeURIComponent(cookies.bdb_csrf_token),
      },
    });
    expect(logoutRes.status).toBe(200);

    const replayAfterLogout = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Cookie: cookieHeader },
    });
    expect(replayAfterLogout.status).toBe(401);
  });

  it('enforces brute-force login rate limiting (429)', async () => {
    const { baseUrl } = await setupUsers();

    let lastStatus = 0;
    for (let i = 0; i < 11; i++) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'super@bdb.ng', password: 'WrongPassword123!' }),
      });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
