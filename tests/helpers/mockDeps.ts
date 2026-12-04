import crypto from 'crypto';
import type { AddressInfo } from 'net';
import http from 'http';
import type { AuthProvider, AuthTokenResult } from '../../server/auth';
import { createApp } from '../../server/app';
import type { ServerConfig } from '../../server/env';
import type { FlutterwaveGateway, FlutterwaveVerifyResponseData } from '../../server/flutterwave';
import type { GeminiChatService } from '../../server/gemini';
import {
  StoreError,
  type CampaignStore,
  type CreateDonationInput,
  type ProfileWithRoles,
  type UpdateDonationVerificationInput,
} from '../../server/store';
import type {
  AdminRole,
  ArticleDbRecord,
  AuditLogDbRecord,
  AuthoritativeFundraisingConfig,
  ContactMessageDbRecord,
  DonationDbRecord,
  EventDbRecord,
  EventRegistrationDbRecord,
  FeedbackDbRecord,
  PaymentStatus,
  TransparencyTotals,
  VolunteerDbRecord,
} from '../../server/types';

export function createTestConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    port: 0,
    nodeEnv: 'test',
    isProduction: false,
    allowedOrigins: ['http://localhost:3000', 'http://localhost:5173'],
    sessionSecret: 'test-session-secret-with-at-least-32-chars-12345',
    sessionSecretGenerated: false,
    supabaseUrl: 'https://test-project.supabase.co',
    supabaseAnonKey: 'test-anon-key',
    supabaseServiceRoleKey: 'test-service-role-key',
    paymentEnvironment: 'test',
    testFundraisingEnabled: true,
    liveFundraisingEnabled: false,
    paymentProvider: 'flutterwave',
    flwPublicKey: 'FLWPUBK_TEST-123456',
    flwSecretKey: 'FLWSECK_TEST-123456',
    flwWebhookHash: 'test-webhook-secret-hash',
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    appUrl: 'http://localhost:3000',
    ...overrides,
  };
}

export class InMemoryCampaignStore implements CampaignStore {
  public configured = true;
  public simulateDbFailure = false;
  public config: ServerConfig;

  public profiles: ProfileWithRoles[] = [];
  public donations: DonationDbRecord[] = [];
  public volunteers: VolunteerDbRecord[] = [];
  public feedback: FeedbackDbRecord[] = [];
  public events: EventDbRecord[] = [
    {
      id: 'evt-1',
      title: 'Khana Town Hall',
      slug: 'khana-town-hall',
      eventType: 'Town Hall',
      description: 'Community listening session.',
      eventDate: '2026-06-15',
      eventTime: '10:00 AM',
      location: 'Bori Civic Centre',
      lga: 'Khana',
      capacity: 5,
      registeredCount: 2,
      isUpcoming: true,
      status: 'PUBLISHED',
    },
  ];
  public eventRegistrations: EventRegistrationDbRecord[] = [];
  public articles: ArticleDbRecord[] = [];
  public contactMessages: ContactMessageDbRecord[] = [];
  public newsletterEmails = new Set<string>();
  public webhookKeys = new Set<string>();
  public auditLogs: AuditLogDbRecord[] = [];
  public candidateProfile: Record<string, unknown> | null = {
    id: 'cand-1',
    candidate_name: 'Engr. Buradum Baribefe Daniel',
    constituency_name: 'Khana/Gokana Federal Constituency',
    state_name: 'Rivers State',
    party_name: 'New Nigeria Peoples Party (NNPP)',
    campaign_slogan: "Let's Build As One",
  };
  public financeDb = {
    enabled: true,
    complianceApproved: false,
    minAmountNgn: 500,
    maxAmountNgn: 50000000,
    reviewedBy: 'Legal Directorate',
  };

  constructor(config: ServerConfig) {
    this.config = config;
  }

  private assertDb() {
    if (!this.configured) {
      throw new StoreError(503, 'DATABASE_UNCONFIGURED', 'Database not configured.');
    }
    if (this.simulateDbFailure) {
      throw new StoreError(500, 'DATABASE_ERROR', 'Simulated database failure.');
    }
  }

  isConfigured(): boolean {
    return this.configured;
  }

  async getProfileWithRolesByAuthUser(authUserId: string, email?: string): Promise<ProfileWithRoles | null> {
    this.assertDb();
    return (
      this.profiles.find(
        (p) => p.authUserId === authUserId || (email && p.email.toLowerCase() === email.toLowerCase())
      ) || null
    );
  }

  async listAdminUsers(): Promise<ProfileWithRoles[]> {
    this.assertDb();
    return [...this.profiles];
  }

  async assignOrRevokeRole(
    profileId: string,
    roleId: AdminRole,
    action: 'assign' | 'revoke'
  ): Promise<void> {
    this.assertDb();
    const prof = this.profiles.find((p) => p.profileId === profileId);
    if (!prof) throw new StoreError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
    if (action === 'assign' && !prof.roles.includes(roleId)) {
      prof.roles.push(roleId);
    } else if (action === 'revoke') {
      prof.roles = prof.roles.filter((r) => r !== roleId);
    }
  }

  async getAuthoritativeFundraisingConfig(): Promise<AuthoritativeFundraisingConfig> {
    const providerConfigured = Boolean(this.config.flwPublicKey && this.config.flwSecretKey);
    const isProd = this.config.paymentEnvironment === 'production';
    const liveFundraisingEnabled =
      isProd &&
      this.config.liveFundraisingEnabled &&
      this.financeDb.enabled &&
      this.financeDb.complianceApproved &&
      providerConfigured;
    const enabled = isProd
      ? liveFundraisingEnabled
      : (this.config.testFundraisingEnabled || this.financeDb.enabled) && providerConfigured && this.configured;

    return {
      office: 'HOUSE_OF_REPRESENTATIVES',
      constituency: 'Khana/Gokana Federal Constituency',
      state: 'Rivers State',
      statutoryAuthority: 'Electoral Act 2022, Section 88(4)',
      expenditureLimitNgn: 100000000,
      individualContributionLimitNgn: 50000000,
      minAmountNgn: this.financeDb.minAmountNgn,
      maxAmountNgn: this.financeDb.maxAmountNgn,
      supportedCurrencies: ['NGN'],
      paymentProvider: 'flutterwave',
      paymentEnvironment: this.config.paymentEnvironment,
      providerConfigured,
      complianceApproved: this.financeDb.complianceApproved,
      dbEnabled: this.financeDb.enabled,
      enabled,
      liveFundraisingEnabled,
      testMode: !isProd,
      publicKey: enabled ? this.config.flwPublicKey : '',
      unavailableReason: enabled ? null : 'Fundraising is disabled by compliance or provider configuration.',
    };
  }

  async updateComplianceConfig(input: {
    enabled?: boolean;
    complianceApproved?: boolean;
    minAmountNgn?: number;
    maxAmountNgn?: number;
    reviewedBy?: string;
  }): Promise<AuthoritativeFundraisingConfig> {
    this.assertDb();
    if (input.enabled !== undefined) this.financeDb.enabled = input.enabled;
    if (input.complianceApproved !== undefined) this.financeDb.complianceApproved = input.complianceApproved;
    if (input.minAmountNgn !== undefined) this.financeDb.minAmountNgn = input.minAmountNgn;
    if (input.maxAmountNgn !== undefined) this.financeDb.maxAmountNgn = input.maxAmountNgn;
    if (input.reviewedBy !== undefined) this.financeDb.reviewedBy = input.reviewedBy;
    return this.getAuthoritativeFundraisingConfig();
  }

  async getPublicTransparencyTotals(): Promise<TransparencyTotals> {
    this.assertDb();
    const verifiedProd = this.donations.filter(
      (d) =>
        d.paymentStatus === 'successful' &&
        d.verificationStatus === 'verified' &&
        d.environment === 'production'
    );
    return {
      totalContributionsAmount: verifiedProd.reduce((sum, d) => sum + d.amount, 0),
      supporterCount: verifiedProd.length,
      eventsCompleted: this.events.filter((e) => e.status === 'COMPLETED').length,
      activeVolunteers: this.volunteers.filter((v) => v.status === 'ACTIVE' || v.status === 'VERIFIED').length,
      excludesTestTransactions: true,
      calculatedAt: new Date().toISOString(),
    };
  }

  async getPublicEvents(): Promise<EventDbRecord[]> {
    return this.events.filter((e) => e.status === 'PUBLISHED');
  }

  async getPublicArticles(): Promise<ArticleDbRecord[]> {
    return this.articles.filter((a) => a.status === 'PUBLISHED');
  }

  async getPublicCandidateProfile(): Promise<Record<string, unknown> | null> {
    return this.candidateProfile;
  }

  async updateCandidateProfile(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    this.assertDb();
    this.candidateProfile = { ...(this.candidateProfile || {}), ...input };
    return this.candidateProfile;
  }

  async createVolunteer(input: {
    volunteerCode: string;
    fullName: string;
    email: string;
    phone: string;
    lga: string;
    ward: string;
    community: string;
    areas: string[];
    availability: string;
    skills?: string;
    consentVolunteer: boolean;
    consentUpdates: boolean;
  }): Promise<VolunteerDbRecord> {
    this.assertDb();
    const rec: VolunteerDbRecord = {
      id: crypto.randomUUID(),
      volunteerCode: input.volunteerCode,
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      phone: input.phone,
      lga: input.lga,
      ward: input.ward,
      community: input.community,
      areas: input.areas,
      availability: input.availability,
      skills: input.skills || '',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.volunteers.unshift(rec);
    return rec;
  }

  async listVolunteers(): Promise<VolunteerDbRecord[]> {
    this.assertDb();
    return [...this.volunteers];
  }

  async updateVolunteerStatus(id: string, status: string): Promise<VolunteerDbRecord> {
    this.assertDb();
    const rec = this.volunteers.find((v) => v.id === id);
    if (!rec) throw new StoreError(404, 'VOLUNTEER_NOT_FOUND', 'Volunteer not found.');
    rec.status = status;
    return rec;
  }

  async createFeedback(input: {
    referenceCode: string;
    fullName: string;
    email?: string;
    phone?: string;
    lga: string;
    ward: string;
    community: string;
    topic: string;
    message: string;
  }): Promise<FeedbackDbRecord> {
    this.assertDb();
    const rec: FeedbackDbRecord = {
      id: crypto.randomUUID(),
      referenceCode: input.referenceCode,
      fullName: input.fullName,
      email: input.email ?? null,
      phone: input.phone ?? null,
      lga: input.lga,
      ward: input.ward,
      community: input.community,
      topic: input.topic,
      message: input.message,
      status: 'NEW',
      createdAt: new Date().toISOString(),
    };
    this.feedback.unshift(rec);
    return rec;
  }

  async listFeedback(): Promise<FeedbackDbRecord[]> {
    this.assertDb();
    return [...this.feedback];
  }

  async updateFeedbackStatus(id: string, status: string): Promise<FeedbackDbRecord> {
    this.assertDb();
    const rec = this.feedback.find((f) => f.id === id);
    if (!rec) throw new StoreError(404, 'FEEDBACK_NOT_FOUND', 'Feedback not found.');
    rec.status = status;
    return rec;
  }

  async reserveEventSeats(input: {
    eventId: string;
    passCode: string;
    attendeeName: string;
    email: string;
    phone?: string;
    seats: number;
  }): Promise<{ passCode: string; eventId: string; registeredCount: number; capacity: number }> {
    this.assertDb();
    const evt = this.events.find((e) => e.id === input.eventId);
    if (!evt) throw new StoreError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    if (evt.registeredCount + input.seats > evt.capacity) {
      throw new StoreError(409, 'EVENT_FULL', 'Not enough seats remaining for this event.');
    }
    const normalizedEmail = input.email.toLowerCase();
    if (
      this.eventRegistrations.some(
        (r) => r.eventId === input.eventId && r.email.toLowerCase() === normalizedEmail
      )
    ) {
      throw new StoreError(409, 'DUPLICATE_RSVP', 'This email is already registered for this event.');
    }
    evt.registeredCount += input.seats;
    this.eventRegistrations.push({
      id: crypto.randomUUID(),
      passCode: input.passCode,
      eventId: input.eventId,
      attendeeName: input.attendeeName,
      email: normalizedEmail,
      phone: input.phone ?? null,
      seats: input.seats,
      checkedIn: false,
      createdAt: new Date().toISOString(),
    });
    return {
      passCode: input.passCode,
      eventId: evt.id,
      registeredCount: evt.registeredCount,
      capacity: evt.capacity,
    };
  }

  async listEventRegistrations(eventId: string): Promise<EventRegistrationDbRecord[]> {
    this.assertDb();
    return this.eventRegistrations.filter((r) => r.eventId === eventId);
  }

  async checkInEventRegistration(
    eventId: string,
    registrationId: string,
    checkedIn: boolean
  ): Promise<EventRegistrationDbRecord> {
    this.assertDb();
    const reg = this.eventRegistrations.find(
      (r) => r.eventId === eventId && r.id === registrationId
    );
    if (!reg) throw new StoreError(404, 'REGISTRATION_NOT_FOUND', 'Registration not found.');
    reg.checkedIn = checkedIn;
    return reg;
  }

  async createContactMessage(input: {
    referenceCode: string;
    fullName: string;
    email: string;
    phone?: string;
    message: string;
  }): Promise<ContactMessageDbRecord> {
    this.assertDb();
    const rec: ContactMessageDbRecord = {
      id: crypto.randomUUID(),
      referenceCode: input.referenceCode,
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      phone: input.phone ?? null,
      message: input.message,
      status: 'NEW',
      createdAt: new Date().toISOString(),
    };
    this.contactMessages.unshift(rec);
    return rec;
  }

  async listContactMessages(): Promise<ContactMessageDbRecord[]> {
    this.assertDb();
    return [...this.contactMessages];
  }

  async upsertNewsletterSubscriber(email: string): Promise<{ email: string; alreadySubscribed: boolean }> {
    this.assertDb();
    const normalized = email.toLowerCase().trim();
    const alreadySubscribed = this.newsletterEmails.has(normalized);
    this.newsletterEmails.add(normalized);
    return { email: normalized, alreadySubscribed };
  }

  async createDonation(input: CreateDonationInput): Promise<DonationDbRecord> {
    this.assertDb();
    if (this.donations.some((d) => d.reference === input.reference)) {
      throw new StoreError(409, 'DUPLICATE_RECORD', 'Duplicate donation reference.');
    }
    const now = new Date().toISOString();
    const rec: DonationDbRecord = {
      id: crypto.randomUUID(),
      reference: input.reference,
      donorName: input.donorName,
      email: input.email.toLowerCase(),
      phone: input.phone,
      amount: input.amount,
      currency: input.currency,
      frequency: input.frequency,
      lga: input.lga,
      state: input.state,
      paymentMethod: input.paymentMethod,
      paymentProvider: 'flutterwave',
      paymentStatus: 'pending',
      verificationStatus: 'unverified',
      environment: input.environment,
      flwTransactionId: null,
      flwRef: null,
      status: 'PENDING',
      complianceChecked: false,
      verifiedAt: null,
      refundedAt: null,
      providerMetadata: {},
      idempotencyKey: input.idempotencyKey,
      createdAt: now,
      updatedAt: now,
    };
    this.donations.unshift(rec);
    return rec;
  }

  async findDonationByReference(reference: string): Promise<DonationDbRecord | null> {
    this.assertDb();
    return this.donations.find((d) => d.reference === reference) || null;
  }

  async findDonationByIdempotencyKey(idempotencyKey: string): Promise<DonationDbRecord | null> {
    this.assertDb();
    return this.donations.find((d) => d.idempotencyKey === idempotencyKey) || null;
  }

  async findDonationByFlwTransactionId(flwTransactionId: string): Promise<DonationDbRecord | null> {
    this.assertDb();
    return this.donations.find((d) => d.flwTransactionId === flwTransactionId) || null;
  }

  async updateDonationVerification(
    id: string,
    input: UpdateDonationVerificationInput
  ): Promise<DonationDbRecord> {
    this.assertDb();
    const rec = this.donations.find((d) => d.id === id);
    if (!rec) throw new StoreError(404, 'DONATION_NOT_FOUND', 'Donation not found.');
    rec.paymentStatus = input.paymentStatus;
    rec.verificationStatus = input.verificationStatus;
    rec.status = input.status;
    if (input.flwTransactionId !== undefined) rec.flwTransactionId = input.flwTransactionId;
    if (input.flwRef !== undefined) rec.flwRef = input.flwRef;
    if (input.verifiedAt !== undefined) rec.verifiedAt = input.verifiedAt;
    if (input.refundedAt !== undefined) rec.refundedAt = input.refundedAt;
    if (input.complianceChecked !== undefined) rec.complianceChecked = input.complianceChecked;
    if (input.providerMetadata !== undefined) rec.providerMetadata = input.providerMetadata;
    rec.updatedAt = new Date().toISOString();
    return rec;
  }

  async listDonations(environmentFilter?: 'test' | 'production'): Promise<DonationDbRecord[]> {
    this.assertDb();
    return environmentFilter
      ? this.donations.filter((d) => d.environment === environmentFilter)
      : [...this.donations];
  }

  async updateDonationStatusAdmin(id: string, paymentStatus: PaymentStatus): Promise<DonationDbRecord> {
    return this.updateDonationVerification(id, {
      paymentStatus,
      verificationStatus: paymentStatus === 'successful' ? 'verified' : 'failed',
      status: paymentStatus.toUpperCase(),
    });
  }

  async recordWebhookEventIfNew(input: {
    provider: string;
    eventKey: string;
  }): Promise<{ isNew: boolean }> {
    this.assertDb();
    const k = `${input.provider}:${input.eventKey}`;
    if (this.webhookKeys.has(k)) {
      return { isNew: false };
    }
    this.webhookKeys.add(k);
    return { isNew: true };
  }

  async createArticle(input: {
    id: string;
    title: string;
    slug: string;
    category: string;
    publicationDate: string;
    readTime?: string;
    excerpt: string;
    content: string[];
    imageUrl?: string;
    author: string;
    status: string;
  }): Promise<ArticleDbRecord> {
    this.assertDb();
    const rec: ArticleDbRecord = {
      id: input.id,
      title: input.title,
      slug: input.slug,
      category: input.category,
      publicationDate: input.publicationDate,
      readTime: input.readTime ?? null,
      excerpt: input.excerpt,
      content: input.content,
      imageUrl: input.imageUrl ?? null,
      author: input.author,
      status: input.status,
      createdAt: new Date().toISOString(),
    };
    this.articles.unshift(rec);
    return rec;
  }

  async updateArticle(
    id: string,
    input: Partial<{ title: string; category: string; excerpt: string; content: string[]; status: string }>
  ): Promise<ArticleDbRecord> {
    this.assertDb();
    const art = this.articles.find((a) => a.id === id);
    if (!art) throw new StoreError(404, 'ARTICLE_NOT_FOUND', 'Article not found.');
    Object.assign(art, input);
    return art;
  }

  async appendAuditLog(input: {
    actor: string;
    role: string;
    action: string;
    resource: string;
    resourceId?: string | null;
    details?: string | null;
    status?: string;
  }): Promise<AuditLogDbRecord | null> {
    const rec: AuditLogDbRecord = {
      id: crypto.randomUUID(),
      actor: input.actor,
      role: input.role,
      action: input.action,
      resource: input.resource,
      resourceId: input.resourceId ?? null,
      details: input.details ?? null,
      status: input.status || 'SUCCESS',
      createdAt: new Date().toISOString(),
    };
    this.auditLogs.unshift(rec);
    return rec;
  }

  async listAuditLogs(limit = 100): Promise<AuditLogDbRecord[]> {
    this.assertDb();
    return this.auditLogs.slice(0, limit);
  }
}

export class MockAuthProvider implements AuthProvider {
  public configured = true;
  public users = new Map<string, { authUserId: string; password: string }>();
  public tokens = new Map<string, { authUserId: string; email: string; expired?: boolean }>();

  isConfigured(): boolean {
    return this.configured;
  }

  async signInWithPassword(email: string, password: string): Promise<AuthTokenResult | null> {
    const entry = this.users.get(email.toLowerCase());
    if (!entry || entry.password !== password) return null;
    const accessToken = `tok-${crypto.randomUUID()}`;
    const refreshToken = `ref-${crypto.randomUUID()}`;
    this.tokens.set(accessToken, { authUserId: entry.authUserId, email: email.toLowerCase() });
    return {
      authUserId: entry.authUserId,
      email: email.toLowerCase(),
      accessToken,
      refreshToken,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    };
  }

  async verifyAccessToken(accessToken: string): Promise<{ authUserId: string; email: string } | null> {
    const info = this.tokens.get(accessToken);
    if (!info || info.expired) return null;
    return { authUserId: info.authUserId, email: info.email };
  }

  async refreshSession(refreshToken: string): Promise<AuthTokenResult | null> {
    if (!refreshToken.startsWith('ref-')) return null;
    return null;
  }

  async signOut(accessToken: string): Promise<void> {
    this.tokens.delete(accessToken);
  }
}

export class MockFlutterwaveGateway implements FlutterwaveGateway {
  public configured = true;
  public webhookHash = 'test-webhook-secret-hash';
  public transactions = new Map<string, FlutterwaveVerifyResponseData>();
  public simulateApiError = false;

  isConfigured(): boolean {
    return this.configured;
  }

  async initializeHostedPayment(): Promise<{ authorizationUrl?: string }> {
    return {};
  }

  async verifyTransaction(transactionId: string): Promise<{
    ok: boolean;
    data?: FlutterwaveVerifyResponseData;
    errorMessage?: string;
  }> {
    if (this.simulateApiError) {
      return { ok: false, errorMessage: 'Simulated Flutterwave API outage.' };
    }
    const tx = this.transactions.get(transactionId);
    if (!tx) {
      return { ok: false, errorMessage: 'Transaction not found on Flutterwave.' };
    }
    return { ok: true, data: tx };
  }

  verifyWebhookSignature(verifHashHeader: string | undefined): boolean {
    return Boolean(verifHashHeader && verifHashHeader === this.webhookHash);
  }
}

export class MockGeminiService implements GeminiChatService {
  public configured = false;
  public replyText = 'Official campaign policy summary from Gemini.';

  isConfigured(): boolean {
    return this.configured;
  }

  async generateReply(): Promise<string> {
    if (!this.configured) throw new Error('GEMINI_UNCONFIGURED');
    return this.replyText;
  }
}

export async function startTestServer(options: {
  config?: Partial<ServerConfig>;
  store?: InMemoryCampaignStore;
  authProvider?: MockAuthProvider;
  flutterwave?: MockFlutterwaveGateway;
  gemini?: MockGeminiService;
} = {}) {
  const config = createTestConfig(options.config);
  const store = options.store ?? new InMemoryCampaignStore(config);
  const authProvider = options.authProvider ?? new MockAuthProvider();
  const flutterwave = options.flutterwave ?? new MockFlutterwaveGateway();
  const gemini = options.gemini ?? new MockGeminiService();

  const app = createApp({ config, store, authProvider, flutterwave, gemini });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    config,
    store,
    authProvider,
    flutterwave,
    gemini,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

export function extractCookies(res: globalThis.Response): Record<string, string> {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const map: Record<string, string> = {};
  for (const header of raw) {
    const [pair] = header.split(';');
    const eqIdx = pair.indexOf('=');
    if (eqIdx > 0) {
      const name = pair.slice(0, eqIdx).trim();
      const val = pair.slice(eqIdx + 1).trim();
      map[name] = val;
    }
  }
  return map;
}
