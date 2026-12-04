import { afterEach, describe, expect, it } from 'vitest';
import { PERMISSION_ROLES } from '../server/rbac';
import type { AdminRole } from '../server/types';
import { extractCookies, startTestServer } from './helpers/mockDeps';

describe('RBAC Privacy & Least-Privilege Access Controls', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      await closers.pop()!();
    }
  });

  async function setupSeededServerWithAllRoles() {
    const ctx = await startTestServer();
    closers.push(ctx.close);

    // Seed identifiable PII & audit data
    ctx.store.volunteers.push({
      id: 'vol-secret-1',
      volunteerCode: 'VOL-001',
      fullName: 'Confidential Volunteer',
      email: 'vol.secret@example.com',
      phone: '+2348011112222',
      lga: 'Khana',
      ward: 'Bori I',
      community: 'Zor-Sogho',
      areas: ['Digital Advocacy'],
      availability: 'Weekends',
      skills: 'Organizing',
      status: 'ACTIVE',
      createdAt: '2026-06-01T10:00:00.000Z',
    });

    ctx.store.feedback.push({
      id: 'fb-secret-1',
      referenceCode: 'FDB-001',
      fullName: 'Confidential Petitioner',
      email: 'petitioner.secret@example.com',
      phone: '+2348033334444',
      lga: 'Gokana',
      ward: 'Bodo I',
      community: 'Bodo City',
      topic: 'Clean Water',
      message: 'Private grievance detail.',
      status: 'NEW',
      createdAt: '2026-06-02T10:00:00.000Z',
    });

    ctx.store.eventRegistrations.push({
      id: 'reg-secret-1',
      passCode: 'PASS-001',
      eventId: 'evt-1',
      attendeeName: 'Confidential Attendee',
      email: 'attendee.secret@example.com',
      phone: '+2348055556666',
      seats: 1,
      checkedIn: false,
      createdAt: '2026-06-03T10:00:00.000Z',
    });

    ctx.store.contactMessages.push({
      id: 'msg-secret-1',
      referenceCode: 'MSG-001',
      fullName: 'Confidential Sender',
      email: 'sender.secret@example.com',
      phone: '+2348077778888',
      message: 'Direct contact inquiry text.',
      status: 'NEW',
      createdAt: '2026-06-04T10:00:00.000Z',
    });

    ctx.store.auditLogs.push({
      id: 'log-secret-1',
      actor: 'super@bdb.ng',
      role: 'SUPER_ADMIN',
      action: 'ROLE_UPDATED',
      resource: 'user_roles',
      resourceId: 'prof-1',
      status: 'SUCCESS',
      details: 'Internal compliance audit trace.',
      createdAt: '2026-06-05T10:00:00.000Z',
    });

    const roles: AdminRole[] = [
      'SUPER_ADMIN',
      'CAMPAIGN_ADMIN',
      'CONTENT_MANAGER',
      'COMPLIANCE_OFFICER',
      'VOLUNTEER_MANAGER',
      'EVENTS_MANAGER',
      'COMMUNICATIONS_MANAGER',
      'VIEWER',
    ];

    for (const role of roles) {
      const email = `${role.toLowerCase()}@bdb.ng`;
      const authUserId = `auth-${role.toLowerCase()}`;
      ctx.authProvider.users.set(email, {
        authUserId,
        password: 'RoleStrongPassword!123',
      });
      ctx.store.profiles.push({
        profileId: `prof-${role.toLowerCase()}`,
        authUserId,
        email,
        fullName: `${role} User`,
        isActive: true,
        roles: [role],
      });
    }

    return ctx;
  }

  async function loginAs(baseUrl: string, role: AdminRole): Promise<{ cookieHeader: string; csrfToken: string }> {
    const email = `${role.toLowerCase()}@bdb.ng`;
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'RoleStrongPassword!123' }),
    });
    expect(loginRes.status).toBe(200);
    const cookies = extractCookies(loginRes);
    return {
      cookieHeader: `bdb_admin_session=${cookies.bdb_admin_session}; bdb_csrf_token=${cookies.bdb_csrf_token}`,
      csrfToken: decodeURIComponent(cookies.bdb_csrf_token),
    };
  }

  it('restricts VIEWER to aggregate overview only and denies all PII, event attendee, contact, and audit endpoints', async () => {
    const { baseUrl } = await setupSeededServerWithAllRoles();
    const { cookieHeader, csrfToken } = await loginAs(baseUrl, 'VIEWER');

    // Allowed: aggregate overview with zero PII
    const overviewRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: cookieHeader },
    });
    expect(overviewRes.status).toBe(200);
    const overviewJson = (await overviewRes.json()) as {
      success: boolean;
      counts: { volunteers: number; feedback: number; events: number };
      transparency: { eventsCompleted: number; activeVolunteers: number };
    };
    expect(overviewJson.counts).toEqual({ volunteers: 1, feedback: 1, events: 1 });
    const serializedOverview = JSON.stringify(overviewJson);
    expect(serializedOverview).not.toContain('Confidential');
    expect(serializedOverview).not.toContain('@example.com');
    expect(serializedOverview).not.toContain('+234');

    // Forbidden reads for VIEWER
    const forbiddenGetRoutes = [
      '/api/admin/volunteers',
      '/api/admin/feedback',
      '/api/admin/events/evt-1/registrations',
      '/api/admin/contact-messages',
      '/api/admin/audit-logs',
      '/api/admin/users',
    ];

    for (const route of forbiddenGetRoutes) {
      const res = await fetch(`${baseUrl}${route}`, {
        headers: { Cookie: cookieHeader },
      });
      expect(res.status).toBe(403);
      const body = (await res.json()) as { success?: boolean; error?: string };
      expect(body.success).toBe(false);
      expect(body.error).toContain('Insufficient permissions');
    }

    // Forbidden mutations for VIEWER
    const forbiddenMutations: Array<{ method: string; path: string; body: unknown }> = [
      { method: 'PATCH', path: '/api/admin/volunteers/vol-secret-1/status', body: { status: 'VERIFIED' } },
      { method: 'PATCH', path: '/api/admin/feedback/fb-secret-1/status', body: { status: 'RESOLVED' } },
      { method: 'PATCH', path: '/api/admin/events/evt-1/registrations/reg-secret-1', body: { status: 'CANCELLED' } },
      { method: 'PATCH', path: '/api/admin/candidate-profile', body: { campaignSlogan: 'Tampered' } },
      {
        method: 'POST',
        path: '/api/admin/articles',
        body: {
          title: 'Unauthorized Draft Article',
          slug: 'unauthorized-draft-article',
          category: 'Campaign News',
          publicationDate: '2026-06-10',
          excerpt: 'This must be blocked by RBAC for VIEWER.',
          content: ['Unauthorized article paragraph content that meets length rules.'],
          author: 'Viewer Account',
        },
      },
      { method: 'POST', path: '/api/admin/users/roles', body: { profileId: 'prof-viewer', roles: ['SUPER_ADMIN'] } },
    ];

    for (const req of forbiddenMutations) {
      const res = await fetch(`${baseUrl}${req.path}`, {
        method: req.method,
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(req.body),
      });
      expect(res.status).toBe(403);
    }
  });

  it('enforces departmental least-privilege boundaries across all admin roles', async () => {
    const { baseUrl } = await setupSeededServerWithAllRoles();

    expect(PERMISSION_ROLES['volunteers:read']).not.toContain('VIEWER');
    expect(PERMISSION_ROLES['feedback:read']).not.toContain('VIEWER');
    expect(PERMISSION_ROLES['events:read']).not.toContain('VIEWER');
    expect(PERMISSION_ROLES['contact:read']).not.toContain('VIEWER');
    expect(PERMISSION_ROLES['audit:read']).not.toContain('VIEWER');

    const roleMatrix: Array<{
      role: AdminRole;
      allowed: string[];
      denied: string[];
    }> = [
      {
        role: 'VOLUNTEER_MANAGER',
        allowed: ['/api/admin/overview', '/api/admin/volunteers'],
        denied: ['/api/admin/feedback', '/api/admin/events/evt-1/registrations', '/api/admin/contact-messages', '/api/admin/audit-logs', '/api/admin/users'],
      },
      {
        role: 'EVENTS_MANAGER',
        allowed: ['/api/admin/overview', '/api/admin/events/evt-1/registrations'],
        denied: ['/api/admin/volunteers', '/api/admin/feedback', '/api/admin/contact-messages', '/api/admin/audit-logs', '/api/admin/users'],
      },
      {
        role: 'COMMUNICATIONS_MANAGER',
        allowed: ['/api/admin/overview', '/api/admin/feedback', '/api/admin/contact-messages'],
        denied: ['/api/admin/volunteers', '/api/admin/events/evt-1/registrations', '/api/admin/audit-logs', '/api/admin/users'],
      },
      {
        role: 'CONTENT_MANAGER',
        allowed: ['/api/admin/overview', '/api/admin/feedback', '/api/admin/contact-messages'],
        denied: ['/api/admin/volunteers', '/api/admin/events/evt-1/registrations', '/api/admin/audit-logs', '/api/admin/users'],
      },
      {
        role: 'COMPLIANCE_OFFICER',
        allowed: ['/api/admin/overview', '/api/admin/audit-logs'],
        denied: ['/api/admin/volunteers', '/api/admin/feedback', '/api/admin/events/evt-1/registrations', '/api/admin/contact-messages', '/api/admin/users'],
      },
      {
        role: 'CAMPAIGN_ADMIN',
        allowed: [
          '/api/admin/overview',
          '/api/admin/volunteers',
          '/api/admin/feedback',
          '/api/admin/events/evt-1/registrations',
          '/api/admin/contact-messages',
          '/api/admin/audit-logs',
        ],
        denied: ['/api/admin/users'],
      },
      {
        role: 'SUPER_ADMIN',
        allowed: [
          '/api/admin/overview',
          '/api/admin/volunteers',
          '/api/admin/feedback',
          '/api/admin/events/evt-1/registrations',
          '/api/admin/contact-messages',
          '/api/admin/audit-logs',
          '/api/admin/users',
        ],
        denied: [],
      },
    ];

    for (const entry of roleMatrix) {
      const { cookieHeader } = await loginAs(baseUrl, entry.role);

      for (const path of entry.allowed) {
        const res = await fetch(`${baseUrl}${path}`, {
          headers: { Cookie: cookieHeader },
        });
        expect(res.status, `${entry.role} should be allowed on ${path}`).toBe(200);
      }

      for (const path of entry.denied) {
        const res = await fetch(`${baseUrl}${path}`, {
          headers: { Cookie: cookieHeader },
        });
        expect(res.status, `${entry.role} must be denied on ${path}`).toBe(403);
      }
    }
  });
});
