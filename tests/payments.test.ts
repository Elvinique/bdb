import { afterEach, describe, expect, it } from 'vitest';
import { resolveServerConfig } from '../server/env';
import { startTestServer } from './helpers/mockDeps';

describe('Priority 2 & 5: Flutterwave Payment Verification & Authoritative Fundraising Config', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      await closers.pop()!();
    }
  });

  it('blocks cross-environment Flutterwave keys at configuration startup', () => {
    expect(() =>
      resolveServerConfig({
        NODE_ENV: 'production',
        SESSION_SECRET: 'a'.repeat(32),
        PAYMENT_ENVIRONMENT: 'production',
        FLW_PUBLIC_KEY: 'FLWPUBK_TEST-12345',
        FLW_SECRET_KEY: 'FLWSECK_TEST-12345',
      })
    ).toThrow(/test keys cannot be used/i);

    expect(() =>
      resolveServerConfig({
        NODE_ENV: 'development',
        PAYMENT_ENVIRONMENT: 'test',
        FLW_PUBLIC_KEY: 'FLWPUBK-LIVE12345-X',
        FLW_SECRET_KEY: 'FLWSECK-LIVE12345-X',
      })
    ).toThrow(/Live Flutterwave keys cannot be used/i);
  });

  it('blocks donation initialization when fundraising is disabled', async () => {
    const ctx = await startTestServer({
      config: { testFundraisingEnabled: false, paymentEnvironment: 'test' },
    });
    ctx.store.financeDb.enabled = false;
    closers.push(ctx.close);

    const res = await fetch(`${ctx.baseUrl}/api/donations/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        donorName: 'Adaeze Obi',
        email: 'adaeze@example.com',
        amount: 5000,
        declarationsAccepted: true,
      }),
    });
    expect(res.status).toBe(403);
    expect(ctx.store.donations.length).toBe(0);
  });

  it('completes full server-verified donation flow in test mode without inflating public production totals', async () => {
    const ctx = await startTestServer();
    closers.push(ctx.close);

    // 1. Initialize pending donation
    const initRes = await fetch(`${ctx.baseUrl}/api/donations/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        donorName: 'Bariagara Kpuinen',
        email: 'bari@example.com',
        amount: 25000,
        paymentMethod: 'card',
        declarationsAccepted: true,
      }),
    });
    expect(initRes.status).toBe(201);
    const initBody = (await initRes.json()) as any;
    expect(initBody.reference).toMatch(/^TX-BDB-FLW-/);
    expect(initBody.testMode).toBe(true);
    expect(ctx.store.donations[0].paymentStatus).toBe('processing');
    expect(ctx.store.donations[0].verificationStatus).toBe('unverified');

    // 2. Register authoritative Flutterwave transaction response
    ctx.flutterwave.transactions.set('990011', {
      id: 990011,
      tx_ref: initBody.reference,
      flw_ref: 'FLW-REF-990011',
      amount: 25000,
      currency: 'NGN',
      status: 'successful',
      payment_type: 'card',
    });

    // 3. Server verifies transaction
    const verifyRes = await fetch(`${ctx.baseUrl}/api/donations/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: initBody.reference, transactionId: '990011' }),
    });
    expect(verifyRes.status).toBe(200);
    const verifyBody = (await verifyRes.json()) as any;
    expect(verifyBody.donation.paymentStatus).toBe('successful');
    expect(verifyBody.donation.verificationStatus).toBe('verified');
    expect(verifyBody.donation.environment).toBe('test');

    // 4. Repeated verification is idempotent
    const repeatRes = await fetch(`${ctx.baseUrl}/api/donations/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: initBody.reference, transactionId: '990011' }),
    });
    expect(repeatRes.status).toBe(200);
    expect(((await repeatRes.json()) as any).alreadyVerified).toBe(true);

    // 5. Public transparency totals MUST exclude test-mode donations
    const transRes = await fetch(`${ctx.baseUrl}/api/transparency`);
    const transBody = (await transRes.json()) as any;
    expect(transBody.data.totalContributionsAmount).toBe(0);
    expect(transBody.data.supporterCount).toBe(0);
  });

  it('counts verified production donations in public transparency totals', async () => {
    const ctx = await startTestServer({
      config: {
        paymentEnvironment: 'production',
        liveFundraisingEnabled: true,
        flwPublicKey: 'FLWPUBK-LIVE12345-X',
        flwSecretKey: 'FLWSECK-LIVE12345-X',
      },
    });
    ctx.store.financeDb.enabled = true;
    ctx.store.financeDb.complianceApproved = true;
    closers.push(ctx.close);

    const initRes = await fetch(`${ctx.baseUrl}/api/donations/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        donorName: 'Nwiwu Tombari',
        email: 'tombari@example.com',
        amount: 50000,
        declarationsAccepted: true,
      }),
    });
    const initBody = (await initRes.json()) as any;

    ctx.flutterwave.transactions.set('770022', {
      id: 770022,
      tx_ref: initBody.reference,
      amount: 50000,
      currency: 'NGN',
      status: 'successful',
    });

    const verifyRes = await fetch(`${ctx.baseUrl}/api/donations/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: initBody.reference, transactionId: '770022' }),
    });
    expect(verifyRes.status).toBe(200);

    const transRes = await fetch(`${ctx.baseUrl}/api/transparency`);
    const transBody = (await transRes.json()) as any;
    expect(transBody.data.totalContributionsAmount).toBe(50000);
    expect(transBody.data.supporterCount).toBe(1);
  });

  it('rejects forged callback, failed payment, incorrect amount, incorrect currency, and reused transaction IDs', async () => {
    const ctx = await startTestServer();
    closers.push(ctx.close);

    // Forged reference
    const forgedRes = await fetch(`${ctx.baseUrl}/api/donations/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: 'TX-FORGED-999', transactionId: '12345' }),
    });
    expect(forgedRes.status).toBe(404);

    // Helper to init donation
    const initDonation = async (amount: number, email: string) => {
      const r = await fetch(`${ctx.baseUrl}/api/donations/initialize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          donorName: 'Donor Test',
          email,
          amount,
          declarationsAccepted: true,
        }),
      });
      return ((await r.json()) as any).reference as string;
    };

    // Incorrect amount
    const refAmount = await initDonation(20000, 'a@example.com');
    ctx.flutterwave.transactions.set('TX-BAD-AMT', {
      id: 'TX-BAD-AMT',
      tx_ref: refAmount,
      amount: 500, // underpaid!
      currency: 'NGN',
      status: 'successful',
    });
    const amtRes = await fetch(`${ctx.baseUrl}/api/donations/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: refAmount, transactionId: 'TX-BAD-AMT' }),
    });
    expect(amtRes.status).toBe(422);
    expect(ctx.store.donations.find((d) => d.reference === refAmount)?.verificationStatus).toBe('mismatch');

    // Incorrect currency
    const refCurr = await initDonation(10000, 'b@example.com');
    ctx.flutterwave.transactions.set('TX-BAD-CUR', {
      id: 'TX-BAD-CUR',
      tx_ref: refCurr,
      amount: 10000,
      currency: 'USD',
      status: 'successful',
    });
    const curRes = await fetch(`${ctx.baseUrl}/api/donations/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: refCurr, transactionId: 'TX-BAD-CUR' }),
    });
    expect(curRes.status).toBe(422);

    // Failed payment
    const refFail = await initDonation(10000, 'c@example.com');
    ctx.flutterwave.transactions.set('TX-FAILED', {
      id: 'TX-FAILED',
      tx_ref: refFail,
      amount: 10000,
      currency: 'NGN',
      status: 'failed',
    });
    const failRes = await fetch(`${ctx.baseUrl}/api/donations/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: refFail, transactionId: 'TX-FAILED' }),
    });
    expect(failRes.status).toBe(422);
    expect(ctx.store.donations.find((d) => d.reference === refFail)?.paymentStatus).toBe('failed');

    // Duplicate transaction ID across two different donation references
    const ref1 = await initDonation(10000, 'd@example.com');
    const ref2 = await initDonation(10000, 'e@example.com');
    ctx.flutterwave.transactions.set('TX-REUSE', {
      id: 'TX-REUSE',
      tx_ref: ref1,
      amount: 10000,
      currency: 'NGN',
      status: 'successful',
    });
    expect(
      (
        await fetch(`${ctx.baseUrl}/api/donations/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference: ref1, transactionId: 'TX-REUSE' }),
        })
      ).status
    ).toBe(200);

    const reuseRes = await fetch(`${ctx.baseUrl}/api/donations/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: ref2, transactionId: 'TX-REUSE' }),
    });
    expect(reuseRes.status).toBe(409);
  });

  it('validates Flutterwave webhook signatures, handles duplicate webhooks idempotently, and handles refunds', async () => {
    const ctx = await startTestServer({
      config: {
        paymentEnvironment: 'production',
        liveFundraisingEnabled: true,
        flwPublicKey: 'FLWPUBK-LIVE12345-X',
        flwSecretKey: 'FLWSECK-LIVE12345-X',
      },
    });
    ctx.store.financeDb.enabled = true;
    ctx.store.financeDb.complianceApproved = true;
    closers.push(ctx.close);

    // Invalid webhook signature
    const badSigRes = await fetch(`${ctx.baseUrl}/api/webhooks/flutterwave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'verif-hash': 'wrong-hash' },
      body: JSON.stringify({ event: 'charge.completed', data: { id: 1, tx_ref: 'X' } }),
    });
    expect(badSigRes.status).toBe(401);

    const initRes = await fetch(`${ctx.baseUrl}/api/donations/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        donorName: 'Webhook Donor',
        email: 'wh@example.com',
        amount: 15000,
        declarationsAccepted: true,
      }),
    });
    const ref = ((await initRes.json()) as any).reference as string;

    ctx.flutterwave.transactions.set('555111', {
      id: 555111,
      tx_ref: ref,
      amount: 15000,
      currency: 'NGN',
      status: 'successful',
    });

    // First valid webhook
    const wh1 = await fetch(`${ctx.baseUrl}/api/webhooks/flutterwave`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'verif-hash': ctx.flutterwave.webhookHash,
      },
      body: JSON.stringify({
        event: 'charge.completed',
        data: { id: 555111, tx_ref: ref, status: 'successful', amount: 15000, currency: 'NGN' },
      }),
    });
    expect(wh1.status).toBe(200);
    expect(ctx.store.donations.find((d) => d.reference === ref)?.paymentStatus).toBe('successful');

    // Duplicate webhook
    const whDup = await fetch(`${ctx.baseUrl}/api/webhooks/flutterwave`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'verif-hash': ctx.flutterwave.webhookHash,
      },
      body: JSON.stringify({
        event: 'charge.completed',
        data: { id: 555111, tx_ref: ref, status: 'successful', amount: 15000, currency: 'NGN' },
      }),
    });
    expect(whDup.status).toBe(200);
    expect(((await whDup.json()) as any).duplicate).toBe(true);

    // Refund webhook
    const whRefund = await fetch(`${ctx.baseUrl}/api/webhooks/flutterwave`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'verif-hash': ctx.flutterwave.webhookHash,
      },
      body: JSON.stringify({
        event: 'refund.completed',
        data: { id: 555111, tx_ref: ref, status: 'refunded' },
      }),
    });
    expect(whRefund.status).toBe(200);
    expect(ctx.store.donations.find((d) => d.reference === ref)?.paymentStatus).toBe('refunded');

    const transAfterRefund = await (await fetch(`${ctx.baseUrl}/api/transparency`)).json() as any;
    expect(transAfterRefund.data.totalContributionsAmount).toBe(0);
  });

  it('propagates database failures during payment initialization without returning success', async () => {
    const ctx = await startTestServer();
    closers.push(ctx.close);
    ctx.store.simulateDbFailure = true;

    const res = await fetch(`${ctx.baseUrl}/api/donations/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        donorName: 'Test Donor',
        email: 'fail@example.com',
        amount: 5000,
        declarationsAccepted: true,
      }),
    });
    expect(res.status).toBe(500);
  });
});
