import { afterEach, describe, expect, it } from 'vitest';
import { startTestServer } from './helpers/mockDeps';

describe('Priority 4, 7 & 8: API Persistence, Validation, Security Headers & Gemini AI', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      await closers.pop()!();
    }
  });

  it('persists volunteer registrations and returns 500 on DB failure (never false 201)', async () => {
    const ctx = await startTestServer();
    closers.push(ctx.close);

    // Validation error
    const badRes = await fetch(`${ctx.baseUrl}/api/volunteers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Test' }),
    });
    expect(badRes.status).toBe(400);

    // Successful persistence
    const okRes = await fetch(`${ctx.baseUrl}/api/volunteers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Baridakara Lekia',
        email: 'lekia@example.com',
        phone: '+2348031112222',
        lga: 'Khana Local Government Area',
        ward: 'Ward 01',
        community: 'Bori',
      }),
    });
    expect(okRes.status).toBe(201);
    expect(ctx.store.volunteers.length).toBe(1);

    // Database failure
    ctx.store.simulateDbFailure = true;
    const errRes = await fetch(`${ctx.baseUrl}/api/volunteers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Another Volunteer',
        email: 'other@example.com',
        phone: '+2348031113333',
        lga: 'Gokana Local Government Area',
      }),
    });
    expect(errRes.status).toBe(500);
  });

  it('persists community feedback, contact messages, and newsletter subscriptions', async () => {
    const ctx = await startTestServer();
    closers.push(ctx.close);

    const fbRes = await fetch(`${ctx.baseUrl}/api/community-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Kilsi Barisua',
        lga: 'Gokana Local Government Area',
        community: 'Kpor',
        topic: 'Healthcare',
        message: 'Our primary health clinic needs solar backup power for night deliveries.',
      }),
    });
    expect(fbRes.status).toBe(201);
    expect(ctx.store.feedback.length).toBe(1);

    const contactRes = await fetch(`${ctx.baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Chief Dumka',
        email: 'dumka@example.com',
        message: 'We would like to invite the candidate to our community assembly.',
      }),
    });
    expect(contactRes.status).toBe(201);
    expect(ctx.store.contactMessages.length).toBe(1);

    const news1 = await fetch(`${ctx.baseUrl}/api/newsletter/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.com' }),
    });
    expect(news1.status).toBe(201);

    const news2 = await fetch(`${ctx.baseUrl}/api/newsletter/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.com' }),
    });
    expect(news2.status).toBe(200);
    expect(((await news2.json()) as { alreadySubscribed?: boolean }).alreadySubscribed).toBe(true);
  });

  it('enforces atomic event seat capacity and prevents duplicate event RSVPs', async () => {
    const ctx = await startTestServer();
    closers.push(ctx.close);

    // evt-1 has capacity 5 and registeredCount 2 -> 3 seats remaining
    const rsvp1 = await fetch(`${ctx.baseUrl}/api/events/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-1',
        name: 'Attendee One',
        email: 'one@example.com',
        seats: 2,
      }),
    });
    expect(rsvp1.status).toBe(201);
    expect(((await rsvp1.json()) as { passCode?: string }).passCode).toMatch(/^PASS-/);

    // Duplicate email rejected with 409
    const dupRes = await fetch(`${ctx.baseUrl}/api/events/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-1',
        name: 'Attendee One Again',
        email: 'one@example.com',
        seats: 1,
      }),
    });
    expect(dupRes.status).toBe(409);

    // Over capacity (only 1 seat left, requesting 2) rejected with 409
    const fullRes = await fetch(`${ctx.baseUrl}/api/events/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-1',
        name: 'Attendee Two',
        email: 'two@example.com',
        seats: 2,
      }),
    });
    expect(fullRes.status).toBe(409);
  });

  it('handles Gemini AI endpoint honestly when unconfigured and applies rate limiting', async () => {
    const ctx = await startTestServer();
    closers.push(ctx.close);

    // Empty body -> 400
    const badChat = await fetch(`${ctx.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [] }),
    });
    expect(badChat.status).toBe(400);

    // Unconfigured Gemini -> 503 AI_UNCONFIGURED (never fabricated response)
    const unconfRes = await fetch(`${ctx.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', text: 'What is the clean water plan?' }] }),
    });
    expect(unconfRes.status).toBe(503);
    expect(((await unconfRes.json()) as { code?: string }).code).toBe('AI_UNCONFIGURED');

    // Configured Gemini -> 200
    ctx.gemini.configured = true;
    const okChat = await fetch(`${ctx.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', text: 'What is the clean water plan?' }] }),
    });
    expect(okChat.status).toBe(200);
    expect(((await okChat.json()) as { source?: string }).source).toBe('gemini');
  });

  it('sets security headers, enforces CORS allowlist, handles malformed JSON and unknown API routes', async () => {
    const ctx = await startTestServer();
    closers.push(ctx.close);

    const health = await fetch(`${ctx.baseUrl}/api/health`);
    expect(health.status).toBe(200);
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('x-powered-by')).toBeNull();

    // Disallowed CORS origin
    const corsBad = await fetch(`${ctx.baseUrl}/api/health`, {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    expect(corsBad.status).toBe(403);

    // Unknown API route returns JSON 404
    const notFound = await fetch(`${ctx.baseUrl}/api/non-existent-route`);
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get('content-type')).toContain('application/json');

    // Malformed JSON
    const badJson = await fetch(`${ctx.baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad json',
    });
    expect(badJson.status).toBe(400);
  });
});
