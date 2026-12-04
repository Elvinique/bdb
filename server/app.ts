import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import type { ZodType, ZodTypeDef } from 'zod';
import {
  SessionManager,
  SupabaseAuthProvider,
  type AuthenticatedRequest,
  type AuthProvider,
} from './auth';
import type { ServerConfig } from './env';
import { HttpFlutterwaveGateway, type FlutterwaveGateway } from './flutterwave';
import { OfficialGeminiChatService, type GeminiChatService } from './gemini';
import {
  generateReference,
  getClientIp,
  sanitizeProviderMetadata,
  SlidingWindowRateLimiter,
} from './security';
import { StoreError, SupabaseCampaignStore, type CampaignStore } from './store';
import type { PaymentStatus } from './types';
import {
  adminArticleSchema,
  adminCandidateUpdateSchema,
  adminComplianceUpdateSchema,
  adminDonationStatusSchema,
  adminFeedbackStatusSchema,
  adminRoleAssignSchema,
  adminVolunteerStatusSchema,
  chatSchema,
  contactSchema,
  donationInitSchema,
  donationVerifySchema,
  eventRsvpSchema,
  feedbackSchema,
  loginSchema,
  newsletterSchema,
  volunteerSchema,
} from './validation';

export interface AppDependencies {
  config: ServerConfig;
  store?: CampaignStore;
  authProvider?: AuthProvider;
  flutterwave?: FlutterwaveGateway;
  gemini?: GeminiChatService;
}

function validateBody<T>(
  schema: ZodType<T, ZodTypeDef, unknown>,
  body: unknown
): { ok: true; data: T; error: undefined } | { ok: false; data: undefined; error: string } {
  const result = schema.safeParse(body);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const msg = firstIssue
      ? `${firstIssue.path.length > 0 ? firstIssue.path.join('.') + ': ' : ''}${firstIssue.message}`
      : 'Invalid request payload.';
    return { ok: false, data: undefined, error: msg };
  }
  return { ok: true, data: result.data, error: undefined };
}

function applyRateLimit(
  limiter: SlidingWindowRateLimiter,
  keyFn: (req: Request) => string,
  errorMessage: string
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = limiter.check(keyFn(req));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: errorMessage,
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
    return next();
  };
}

export function createApp(deps: AppDependencies) {
  const { config } = deps;
  const store = deps.store ?? new SupabaseCampaignStore(config);
  const authProvider = deps.authProvider ?? new SupabaseAuthProvider(config);
  const flutterwave =
    deps.flutterwave ??
    new HttpFlutterwaveGateway({
      publicKey: config.flwPublicKey,
      secretKey: config.flwSecretKey,
      webhookHash: config.flwWebhookHash,
    });
  const gemini =
    deps.gemini ?? new OfficialGeminiChatService(config.geminiApiKey, config.geminiModel);

  const sessionManager = new SessionManager(config, authProvider, store);

  const globalApiLimiter = new SlidingWindowRateLimiter(120, 60_000);
  const loginLimiter = new SlidingWindowRateLimiter(10, 15 * 60_000);
  const formLimiter = new SlidingWindowRateLimiter(20, 10 * 60_000);
  const chatLimiter = new SlidingWindowRateLimiter(15, 60_000);

  const app = express();
  app.disable('x-powered-by');
  if (config.isProduction) {
    app.set('trust proxy', 1);
  }

  // Security Headers
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://checkout.flutterwave.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: [
            "'self'",
            'https://api.flutterwave.com',
            'https://checkout.flutterwave.com',
            ...(config.supabaseUrl ? [config.supabaseUrl] : []),
          ],
          frameSrc: ["'self'", 'https://checkout.flutterwave.com', 'https://*.flutterwave.com'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  // Strict CORS Allowlist
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          // Same-origin, curl, or server-to-server webhook request
          return callback(null, true);
        }
        if (config.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new StoreError(403, 'CORS_ORIGIN_DENIED', 'Origin not allowed by CORS policy.'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key'],
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));

  // Global rate limit for /api except verified webhook endpoint
  app.use('/api', (req, res, next) => {
    if (req.path === '/webhooks/flutterwave') {
      return next();
    }
    return applyRateLimit(
      globalApiLimiter,
      (r) => getClientIp(r),
      'Too many requests. Please slow down and try again shortly.'
    )(req, res, next);
  });

  // ---------------------------------------------------------------------------
  // HEALTH & PUBLIC CONFIGURATION
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      environment: config.nodeEnv,
      paymentEnvironment: config.paymentEnvironment,
      databaseConfigured: store.isConfigured(),
      authConfigured: authProvider.isConfigured(),
      aiConfigured: gemini.isConfigured(),
    });
  });

  app.get('/api/fundraising/config', async (_req, res, next) => {
    try {
      const cfg = await store.getAuthoritativeFundraisingConfig();
      res.json({
        success: true,
        config: cfg,
      });
    } catch (err) {
      next(err);
    }
  });

  // Backwards-compatible alias for existing clients
  app.get('/api/compliance/config', async (_req, res, next) => {
    try {
      const cfg = await store.getAuthoritativeFundraisingConfig();
      res.json(cfg);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/payments/config', async (_req, res, next) => {
    try {
      const cfg = await store.getAuthoritativeFundraisingConfig();
      res.json({
        provider: cfg.paymentProvider,
        environment: cfg.paymentEnvironment,
        testMode: cfg.testMode,
        enabled: cfg.enabled,
        publicKey: cfg.publicKey,
        currency: 'NGN',
        status: cfg.providerConfigured ? 'CONFIGURED' : 'UNCONFIGURED',
        unavailableReason: cfg.unavailableReason,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/transparency', async (_req, res, next) => {
    try {
      const totals = await store.getPublicTransparencyTotals();
      res.json({ success: true, data: totals });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/public/bootstrap', async (_req, res, next) => {
    try {
      const [fundraisingConfig, transparency, events, articles, candidateProfile] = await Promise.all([
        store.getAuthoritativeFundraisingConfig(),
        store.getPublicTransparencyTotals(),
        store.getPublicEvents(),
        store.getPublicArticles(),
        store.getPublicCandidateProfile(),
      ]);
      res.json({
        success: true,
        databaseConfigured: store.isConfigured(),
        fundraisingConfig,
        transparency,
        events,
        articles,
        candidateProfile,
      });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // AUTHENTICATION & SESSION MANAGEMENT (PRIORITY 1)
  // ---------------------------------------------------------------------------
  app.get('/api/auth/session', async (req, res) => {
    try {
      const resolved = await sessionManager.resolveRequestSession(req);
      if (!resolved) {
        return res.json({ authenticated: false, user: null });
      }
      return res.json({
        authenticated: true,
        user: {
          email: resolved.user.email,
          fullName: resolved.user.fullName,
          roles: resolved.user.roles,
        },
      });
    } catch {
      return res.json({ authenticated: false, user: null });
    }
  });

  app.post(
    '/api/auth/login',
    applyRateLimit(
      loginLimiter,
      (req) => `${getClientIp(req)}:${String(req.body?.email || '').toLowerCase()}`,
      'Too many login attempts. Please wait 15 minutes before trying again.'
    ),
    async (req, res, next) => {
      try {
        if (!authProvider.isConfigured() || !store.isConfigured()) {
          return res.status(503).json({
            success: false,
            error: 'Administrator authentication is not configured. Configure Supabase Auth and database credentials.',
          });
        }

        const parsed = validateBody(loginSchema, req.body);
        if (!parsed.ok) {
          return res.status(400).json({ success: false, error: parsed.error });
        }

        const tokens = await authProvider.signInWithPassword(parsed.data.email, parsed.data.password);
        if (!tokens) {
          await store.appendAuditLog({
            actor: parsed.data.email,
            role: 'ANONYMOUS',
            action: 'ADMIN_LOGIN_FAILED',
            resource: 'STAFF_PORTAL',
            details: 'Invalid email or password.',
            status: 'FLAGGED',
          });
          return res.status(401).json({
            success: false,
            error: 'Invalid email or password.',
          });
        }

        const profile = await store.getProfileWithRolesByAuthUser(tokens.authUserId, tokens.email);
        if (!profile || !profile.isActive || profile.roles.length === 0) {
          await authProvider.signOut(tokens.accessToken);
          await store.appendAuditLog({
            actor: tokens.email,
            role: 'USER',
            action: 'ADMIN_LOGIN_UNAUTHORIZED',
            resource: 'STAFF_PORTAL',
            details: 'Authenticated account does not hold an active administrative role.',
            status: 'FLAGGED',
          });
          return res.status(403).json({
            success: false,
            error: 'Access denied. This account does not have administrative permissions.',
          });
        }

        const payload = sessionManager.buildSessionPayload(tokens, profile.profileId, profile.fullName);
        sessionManager.setSessionCookies(res, payload);

        await store.appendAuditLog({
          actor: profile.email,
          role: profile.roles[0],
          action: 'ADMIN_LOGIN_SUCCESS',
          resource: 'STAFF_PORTAL',
          resourceId: profile.profileId,
          details: `Authenticated with roles: ${profile.roles.join(', ')}`,
          status: 'SUCCESS',
        });

        return res.json({
          success: true,
          user: {
            email: profile.email,
            fullName: profile.fullName,
            roles: profile.roles,
          },
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.post('/api/auth/refresh', sessionManager.requireCsrf, async (req, res, next) => {
    try {
      const resolved = await sessionManager.resolveRequestSession(req);
      if (!resolved) {
        sessionManager.clearSessionCookies(res);
        return res.status(401).json({ success: false, error: 'Session invalid or expired.' });
      }
      const refreshed = await authProvider.refreshSession(resolved.payload.refreshToken);
      if (!refreshed) {
        sessionManager.revoke(
          resolved.payload.accessToken,
          resolved.payload.jti,
          resolved.payload.expiresAt
        );
        sessionManager.clearSessionCookies(res);
        return res.status(401).json({ success: false, error: 'Unable to refresh session.' });
      }
      sessionManager.revoke(
        resolved.payload.accessToken,
        resolved.payload.jti,
        resolved.payload.expiresAt
      );
      const nextPayload = sessionManager.buildSessionPayload(
        refreshed,
        resolved.user.profileId,
        resolved.user.fullName
      );
      sessionManager.setSessionCookies(res, nextPayload);
      return res.json({
        success: true,
        user: {
          email: resolved.user.email,
          fullName: resolved.user.fullName,
          roles: resolved.user.roles,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/logout', sessionManager.requireCsrf, async (req: AuthenticatedRequest, res) => {
    const resolved = await sessionManager.resolveRequestSession(req).catch(() => null);
    if (resolved) {
      sessionManager.revoke(
        resolved.payload.accessToken,
        resolved.payload.jti,
        resolved.payload.expiresAt
      );
      await authProvider.signOut(resolved.payload.accessToken);
      await store.appendAuditLog({
        actor: resolved.user.email,
        role: resolved.user.roles[0],
        action: 'ADMIN_LOGOUT',
        resource: 'STAFF_PORTAL',
        resourceId: resolved.user.profileId,
        details: 'Administrator signed out and session revoked.',
        status: 'SUCCESS',
      });
    }
    sessionManager.clearSessionCookies(res);
    return res.json({ success: true, message: 'Signed out successfully.' });
  });

  // ---------------------------------------------------------------------------
  // PUBLIC SUBMISSION WORKFLOWS (VALIDATED, RATE-LIMITED, DB-PERSISTED)
  // ---------------------------------------------------------------------------
  app.post(
    '/api/volunteers',
    applyRateLimit(formLimiter, getClientIp, 'Too many volunteer submissions. Please wait before retrying.'),
    async (req, res, next) => {
      try {
        const parsed = validateBody(volunteerSchema, req.body);
        if (!parsed.ok) {
          return res.status(400).json({ success: false, error: parsed.error });
        }

        const volunteerCode = generateReference('VOL');
        const created = await store.createVolunteer({
          volunteerCode,
          fullName: parsed.data.fullName,
          email: parsed.data.email,
          phone: parsed.data.phone,
          lga: parsed.data.lga,
          ward: parsed.data.ward || 'Constituency General',
          community: parsed.data.community || 'Urban Central',
          areas: parsed.data.areas,
          availability: parsed.data.availability,
          skills: parsed.data.skills,
          consentVolunteer: parsed.data.consentVolunteer,
          consentUpdates: parsed.data.consentUpdates,
        });

        await store.appendAuditLog({
          actor: created.fullName,
          role: 'PUBLIC',
          action: 'VOLUNTEER_REGISTERED',
          resource: 'VOLUNTEERS',
          resourceId: created.volunteerCode,
          details: `Registered in ${created.lga} (${created.ward}).`,
        });

        return res.status(201).json({
          success: true,
          id: created.volunteerCode,
          message: `Thank you, ${created.fullName}! Your volunteer profile has been persisted.`,
          data: created,
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.post(
    '/api/community-feedback',
    applyRateLimit(formLimiter, getClientIp, 'Too many feedback submissions. Please wait before retrying.'),
    async (req, res, next) => {
      try {
        const parsed = validateBody(feedbackSchema, req.body);
        if (!parsed.ok) {
          return res.status(400).json({ success: false, error: parsed.error });
        }

        const referenceCode = generateReference('CFB');
        const created = await store.createFeedback({
          referenceCode,
          fullName: parsed.data.fullName,
          email: parsed.data.email,
          phone: parsed.data.phone,
          lga: parsed.data.lga,
          ward: parsed.data.ward || 'Constituency General',
          community: parsed.data.community,
          topic: parsed.data.topic,
          message: parsed.data.message,
        });

        await store.appendAuditLog({
          actor: created.fullName,
          role: 'PUBLIC',
          action: 'COMMUNITY_FEEDBACK_SUBMITTED',
          resource: 'COMMUNITY_FEEDBACK',
          resourceId: created.referenceCode,
          details: `Topic: ${created.topic} in ${created.lga}`,
        });

        return res.status(201).json({
          success: true,
          id: created.referenceCode,
          message: `Community concern on "${created.topic}" logged successfully.`,
          data: created,
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.post(
    '/api/events/rsvp',
    applyRateLimit(formLimiter, getClientIp, 'Too many RSVP attempts. Please wait before retrying.'),
    async (req, res, next) => {
      try {
        const parsed = validateBody(eventRsvpSchema, req.body);
        if (!parsed.ok) {
          return res.status(400).json({ success: false, error: parsed.error });
        }

        const passCode = generateReference('PASS');
        const reservation = await store.reserveEventSeats({
          eventId: parsed.data.eventId,
          passCode,
          attendeeName: parsed.data.name,
          email: parsed.data.email,
          phone: parsed.data.phone,
          seats: parsed.data.seats,
        });

        await store.appendAuditLog({
          actor: parsed.data.name,
          role: 'PUBLIC',
          action: 'EVENT_RSVP_RESERVED',
          resource: 'EVENTS',
          resourceId: parsed.data.eventId,
          details: `${parsed.data.seats} seat(s) reserved (${reservation.passCode}).`,
        });

        return res.status(201).json({
          success: true,
          passCode: reservation.passCode,
          message: `Reservation confirmed for ${parsed.data.seats} attendee(s).`,
          data: reservation,
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.post(
    '/api/contact',
    applyRateLimit(formLimiter, getClientIp, 'Too many contact messages. Please wait before retrying.'),
    async (req, res, next) => {
      try {
        const parsed = validateBody(contactSchema, req.body);
        if (!parsed.ok) {
          return res.status(400).json({ success: false, error: parsed.error });
        }

        const referenceCode = generateReference('MSG');
        const created = await store.createContactMessage({
          referenceCode,
          fullName: parsed.data.name,
          email: parsed.data.email,
          phone: parsed.data.phone,
          message: parsed.data.message,
        });

        await store.appendAuditLog({
          actor: created.fullName,
          role: 'PUBLIC',
          action: 'CONTACT_MESSAGE_RECEIVED',
          resource: 'CONTACT_MESSAGES',
          resourceId: created.referenceCode,
        });

        return res.status(201).json({
          success: true,
          referenceCode: created.referenceCode,
          message: 'Your message has been delivered to the campaign liaison office.',
          data: created,
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.post(
    '/api/newsletter/subscribe',
    applyRateLimit(formLimiter, getClientIp, 'Too many subscription attempts. Please wait before retrying.'),
    async (req, res, next) => {
      try {
        const parsed = validateBody(newsletterSchema, req.body);
        if (!parsed.ok) {
          return res.status(400).json({ success: false, error: parsed.error });
        }
        const result = await store.upsertNewsletterSubscriber(parsed.data.email);
        return res.status(result.alreadySubscribed ? 200 : 201).json({
          success: true,
          alreadySubscribed: result.alreadySubscribed,
          message: result.alreadySubscribed
            ? 'This email address is already subscribed to campaign dispatches.'
            : 'Subscribed successfully to official campaign dispatches.',
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // FLUTTERWAVE DONATIONS — SERVER-CONTROLLED INITIALIZATION, VERIFICATION & WEBHOOK
  // ---------------------------------------------------------------------------
  app.post(
    '/api/donations/initialize',
    applyRateLimit(formLimiter, getClientIp, 'Too many payment initialization requests. Please wait.'),
    async (req, res, next) => {
      try {
        const parsed = validateBody(donationInitSchema, req.body);
        if (!parsed.ok) {
          return res.status(400).json({ success: false, error: parsed.error });
        }

        const authCfg = await store.getAuthoritativeFundraisingConfig();
        if (!authCfg.enabled) {
          return res.status(403).json({
            success: false,
            error:
              authCfg.unavailableReason ||
              'Campaign fundraising is currently disabled pending compliance approval.',
          });
        }

        if (parsed.data.amount < authCfg.minAmountNgn) {
          return res.status(422).json({
            success: false,
            error: `Minimum voluntary contribution is ₦${authCfg.minAmountNgn.toLocaleString()}.`,
          });
        }
        if (parsed.data.amount > authCfg.maxAmountNgn) {
          return res.status(422).json({
            success: false,
            error: `Contribution exceeds individual statutory limit of ₦${authCfg.maxAmountNgn.toLocaleString()} under the Electoral Act 2022.`,
          });
        }

        const headerIdemp =
          typeof req.headers['idempotency-key'] === 'string'
            ? req.headers['idempotency-key'].trim()
            : undefined;
        const idempotencyKey = parsed.data.idempotencyKey || headerIdemp || null;

        if (idempotencyKey) {
          const existing = await store.findDonationByIdempotencyKey(idempotencyKey);
          if (existing) {
            if (
              existing.email.toLowerCase() === parsed.data.email.toLowerCase() &&
              existing.amount === parsed.data.amount &&
              (existing.paymentStatus === 'pending' || existing.paymentStatus === 'processing')
            ) {
              return res.status(200).json({
                success: true,
                idempotentReplay: true,
                reference: existing.reference,
                amount: existing.amount,
                currency: existing.currency,
                environment: existing.environment,
                testMode: existing.environment === 'test',
                publicKey: authCfg.publicKey,
                donorName: existing.donorName,
                email: existing.email,
                paymentMethod: existing.paymentMethod,
              });
            }
            return res.status(409).json({
              success: false,
              error: 'Idempotency key already used for a different or completed transaction.',
            });
          }
        }

        const reference = generateReference('TX-BDB-FLW');
        const created = await store.createDonation({
          reference,
          donorName: parsed.data.donorName,
          email: parsed.data.email,
          phone: parsed.data.phone || null,
          amount: parsed.data.amount,
          currency: 'NGN',
          frequency: parsed.data.frequency,
          lga: parsed.data.lga || null,
          state: parsed.data.state || 'Rivers State',
          paymentMethod: parsed.data.paymentMethod,
          environment: authCfg.paymentEnvironment,
          idempotencyKey,
        });

        const paymentOptionsMap: Record<string, string> = {
          card: 'card',
          transfer: 'banktransfer,card',
          ussd: 'ussd,card',
        };

        const hostedInit = await flutterwave.initializeHostedPayment({
          reference: created.reference,
          amount: created.amount,
          currency: created.currency,
          email: created.email,
          name: created.donorName,
          phone: created.phone || undefined,
          redirectUrl: `${config.appUrl}/?tx_ref=${encodeURIComponent(created.reference)}`,
          paymentOptions: paymentOptionsMap[parsed.data.paymentMethod] || 'card,banktransfer,ussd',
        });

        await store.updateDonationVerification(created.id, {
          paymentStatus: 'processing',
          verificationStatus: 'unverified',
          status: 'PROCESSING',
        });

        await store.appendAuditLog({
          actor: created.donorName,
          role: 'PUBLIC',
          action: 'DONATION_INITIALIZED',
          resource: 'DONATIONS',
          resourceId: created.reference,
          details: `Initialized ₦${created.amount.toLocaleString()} (${created.environment} mode).`,
        });

        return res.status(201).json({
          success: true,
          reference: created.reference,
          amount: created.amount,
          currency: created.currency,
          environment: created.environment,
          testMode: created.environment === 'test',
          publicKey: authCfg.publicKey,
          authorizationUrl: hostedInit.authorizationUrl,
          donorName: created.donorName,
          email: created.email,
          paymentMethod: created.paymentMethod,
          message: 'Donation initialized in pending state. Server verification required upon checkout completion.',
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.post(
    '/api/donations/verify',
    applyRateLimit(formLimiter, getClientIp, 'Too many verification requests. Please wait.'),
    async (req, res, next) => {
      try {
        const parsed = validateBody(donationVerifySchema, req.body);
        if (!parsed.ok) {
          return res.status(400).json({ success: false, error: parsed.error });
        }

        const { reference, transactionId } = parsed.data;
        const donation = await store.findDonationByReference(reference);
        if (!donation) {
          return res.status(404).json({
            success: false,
            error: 'Donation reference was not found.',
          });
        }

        // Duplicate transaction ID guard across different donations
        const existingTxOwner = await store.findDonationByFlwTransactionId(transactionId);
        if (existingTxOwner && existingTxOwner.id !== donation.id) {
          await store.appendAuditLog({
            actor: 'PAYMENT_VERIFIER',
            role: 'SYSTEM',
            action: 'DUPLICATE_TRANSACTION_ID_REJECTED',
            resource: 'DONATIONS',
            resourceId: reference,
            details: `Transaction ID ${transactionId} already linked to ${existingTxOwner.reference}.`,
            status: 'FLAGGED',
          });
          return res.status(409).json({
            success: false,
            error: 'Flutterwave transaction ID has already been claimed by another donation.',
          });
        }

        // Idempotent replay if already verified with the exact same transaction ID
        if (donation.paymentStatus === 'successful' && donation.verificationStatus === 'verified') {
          if (donation.flwTransactionId === transactionId) {
            return res.status(200).json({
              success: true,
              alreadyVerified: true,
              donation: {
                id: donation.id,
                reference: donation.reference,
                donorName: donation.donorName,
                amount: donation.amount,
                currency: donation.currency,
                paymentMethod: donation.paymentMethod,
                paymentStatus: donation.paymentStatus,
                verificationStatus: donation.verificationStatus,
                environment: donation.environment,
                verifiedAt: donation.verifiedAt,
              },
            });
          }
          return res.status(409).json({
            success: false,
            error: 'This donation reference has already been verified with a different transaction ID.',
          });
        }

        if (!flutterwave.isConfigured()) {
          return res.status(503).json({
            success: false,
            error: 'Flutterwave server verification credentials are not configured.',
          });
        }

        const verification = await flutterwave.verifyTransaction(transactionId);
        if (!verification.ok || !verification.data) {
          await store.appendAuditLog({
            actor: 'PAYMENT_VERIFIER',
            role: 'SYSTEM',
            action: 'PAYMENT_VERIFICATION_API_ERROR',
            resource: 'DONATIONS',
            resourceId: reference,
            details: verification.errorMessage || 'Flutterwave API error',
            status: 'FLAGGED',
          });
          return res.status(502).json({
            success: false,
            error: verification.errorMessage || 'Unable to verify transaction with Flutterwave.',
          });
        }

        const tx = verification.data;
        const providerStatus = String(tx.status || '').toLowerCase();

        if (providerStatus !== 'successful') {
          const nextStatus: PaymentStatus =
            providerStatus === 'cancelled' ? 'cancelled' : 'failed';
          await store.updateDonationVerification(donation.id, {
            paymentStatus: nextStatus,
            verificationStatus: 'failed',
            status: nextStatus === 'cancelled' ? 'CANCELLED' : 'FAILED',
            flwTransactionId: String(tx.id),
            flwRef: tx.flw_ref || null,
            providerMetadata: sanitizeProviderMetadata(tx as unknown as Record<string, unknown>),
          });
          await store.appendAuditLog({
            actor: 'PAYMENT_VERIFIER',
            role: 'SYSTEM',
            action: 'DONATION_PAYMENT_NOT_SUCCESSFUL',
            resource: 'DONATIONS',
            resourceId: reference,
            details: `Flutterwave returned status "${tx.status}".`,
            status: 'FLAGGED',
          });
          return res.status(422).json({
            success: false,
            error: `Payment was not successful (provider status: ${tx.status}).`,
          });
        }

        // Strict validation against original donation record
        const txRefMatches = tx.tx_ref === donation.reference;
        const amountMatches = Number(tx.amount) === Number(donation.amount);
        const currencyMatches =
          String(tx.currency || '').toUpperCase() === donation.currency.toUpperCase();

        if (!txRefMatches || !amountMatches || !currencyMatches) {
          await store.updateDonationVerification(donation.id, {
            paymentStatus: 'failed',
            verificationStatus: 'mismatch',
            status: 'REVIEW_REQUIRED',
            flwTransactionId: String(tx.id),
            flwRef: tx.flw_ref || null,
            complianceChecked: false,
            providerMetadata: sanitizeProviderMetadata(tx as unknown as Record<string, unknown>),
          });
          await store.appendAuditLog({
            actor: 'PAYMENT_VERIFIER',
            role: 'SYSTEM',
            action: 'DONATION_VERIFICATION_MISMATCH',
            resource: 'DONATIONS',
            resourceId: reference,
            details: `Mismatch detected: expected (${donation.reference}, ${donation.amount} ${donation.currency}), received (${tx.tx_ref}, ${tx.amount} ${tx.currency}).`,
            status: 'FLAGGED',
          });
          return res.status(422).json({
            success: false,
            error: 'Transaction verification failed due to reference, amount, or currency mismatch.',
          });
        }

        const verifiedAt = new Date().toISOString();
        const updated = await store.updateDonationVerification(donation.id, {
          paymentStatus: 'successful',
          verificationStatus: 'verified',
          status: 'VERIFIED',
          flwTransactionId: String(tx.id),
          flwRef: tx.flw_ref || null,
          verifiedAt,
          complianceChecked: true,
          providerMetadata: sanitizeProviderMetadata(tx as unknown as Record<string, unknown>),
        });

        await store.appendAuditLog({
          actor: updated.donorName,
          role: 'SYSTEM',
          action: 'DONATION_VERIFIED',
          resource: 'DONATIONS',
          resourceId: updated.reference,
          details: `Verified ₦${updated.amount.toLocaleString()} (${updated.environment}) via Flutterwave TX ${updated.flwTransactionId}.`,
          status: 'SUCCESS',
        });

        return res.status(200).json({
          success: true,
          donation: {
            id: updated.id,
            reference: updated.reference,
            donorName: updated.donorName,
            amount: updated.amount,
            currency: updated.currency,
            paymentMethod: updated.paymentMethod,
            paymentStatus: updated.paymentStatus,
            verificationStatus: updated.verificationStatus,
            environment: updated.environment,
            verifiedAt: updated.verifiedAt,
          },
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.post('/api/webhooks/flutterwave', async (req, res, next) => {
    try {
      const verifHash = req.header('verif-hash');
      if (!flutterwave.verifyWebhookSignature(verifHash)) {
        await store.appendAuditLog({
          actor: 'FLUTTERWAVE_WEBHOOK',
          role: 'SYSTEM',
          action: 'WEBHOOK_INVALID_SIGNATURE',
          resource: 'DONATIONS',
          details: 'Rejected Flutterwave webhook with missing or invalid verif-hash.',
          status: 'FLAGGED',
        });
        return res.status(401).json({ success: false, error: 'Invalid webhook signature.' });
      }

      const body = (req.body || {}) as Record<string, any>;
      const eventType = String(body.event || 'unknown');
      const data = (body.data || {}) as Record<string, any>;
      const txRef = typeof data.tx_ref === 'string' ? data.tx_ref : null;
      const flwTxId = data.id !== undefined && data.id !== null ? String(data.id) : null;

      if (!txRef || !flwTxId) {
        return res.status(400).json({ success: false, error: 'Malformed Flutterwave webhook payload.' });
      }

      const eventKey = `${eventType}:${flwTxId}:${String(data.status || '')}`;
      const recorded = await store.recordWebhookEventIfNew({
        provider: 'flutterwave',
        eventKey,
        eventType,
        txRef,
        flwTransactionId: flwTxId,
        processingStatus: 'received',
        payloadSummary: sanitizeProviderMetadata(data),
      });

      if (!recorded.isNew) {
        return res.status(200).json({ received: true, duplicate: true });
      }

      const donation = await store.findDonationByReference(txRef);
      if (!donation) {
        await store.appendAuditLog({
          actor: 'FLUTTERWAVE_WEBHOOK',
          role: 'SYSTEM',
          action: 'WEBHOOK_UNKNOWN_REFERENCE',
          resource: 'DONATIONS',
          resourceId: txRef,
          details: `Received ${eventType} for unknown reference.`,
          status: 'FLAGGED',
        });
        return res.status(200).json({ received: true, ignored: true });
      }

      if (eventType === 'refund.completed') {
        await store.updateDonationVerification(donation.id, {
          paymentStatus: 'refunded',
          verificationStatus: donation.verificationStatus,
          status: 'REFUNDED',
          refundedAt: new Date().toISOString(),
          providerMetadata: sanitizeProviderMetadata(data),
        });
        await store.appendAuditLog({
          actor: 'FLUTTERWAVE_WEBHOOK',
          role: 'SYSTEM',
          action: 'DONATION_REFUNDED',
          resource: 'DONATIONS',
          resourceId: txRef,
          details: `Refund processed for Flutterwave TX ${flwTxId}.`,
          status: 'SUCCESS',
        });
        return res.status(200).json({ received: true, status: 'refunded' });
      }

      // Never trust webhook body alone: independently verify with Flutterwave API
      const verify = await flutterwave.verifyTransaction(flwTxId);
      if (!verify.ok || !verify.data) {
        return res.status(502).json({
          success: false,
          error: 'Failed to independently verify webhook transaction with Flutterwave.',
        });
      }

      const tx = verify.data;
      const providerStatus = String(tx.status || '').toLowerCase();

      if (
        providerStatus === 'successful' &&
        tx.tx_ref === donation.reference &&
        Number(tx.amount) === Number(donation.amount) &&
        String(tx.currency || '').toUpperCase() === donation.currency.toUpperCase()
      ) {
        await store.updateDonationVerification(donation.id, {
          paymentStatus: 'successful',
          verificationStatus: 'verified',
          status: 'VERIFIED',
          flwTransactionId: String(tx.id),
          flwRef: tx.flw_ref || null,
          verifiedAt: donation.verifiedAt || new Date().toISOString(),
          complianceChecked: true,
          providerMetadata: sanitizeProviderMetadata(tx as unknown as Record<string, unknown>),
        });
        await store.appendAuditLog({
          actor: 'FLUTTERWAVE_WEBHOOK',
          role: 'SYSTEM',
          action: 'DONATION_WEBHOOK_VERIFIED',
          resource: 'DONATIONS',
          resourceId: txRef,
          details: `Independently verified ₦${donation.amount.toLocaleString()} via webhook.`,
          status: 'SUCCESS',
        });
      } else {
        const failedStatus: PaymentStatus = providerStatus === 'cancelled' ? 'cancelled' : 'failed';
        await store.updateDonationVerification(donation.id, {
          paymentStatus: failedStatus,
          verificationStatus: providerStatus === 'successful' ? 'mismatch' : 'failed',
          status: providerStatus === 'successful' ? 'REVIEW_REQUIRED' : 'FAILED',
          flwTransactionId: String(tx.id),
          flwRef: tx.flw_ref || null,
          providerMetadata: sanitizeProviderMetadata(tx as unknown as Record<string, unknown>),
        });
        await store.appendAuditLog({
          actor: 'FLUTTERWAVE_WEBHOOK',
          role: 'SYSTEM',
          action: 'DONATION_WEBHOOK_FAILED_OR_MISMATCH',
          resource: 'DONATIONS',
          resourceId: txRef,
          details: `Webhook verification resulted in status "${providerStatus}".`,
          status: 'FLAGGED',
        });
      }

      return res.status(200).json({ received: true });
    } catch (err) {
      return next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // GEMINI AI HELPDESK (SERVER-SIDE ONLY)
  // ---------------------------------------------------------------------------
  app.post(
    '/api/chat',
    applyRateLimit(chatLimiter, getClientIp, 'Too many helpdesk messages. Please wait a minute before sending more.'),
    async (req, res) => {
      const parsed = validateBody(chatSchema, req.body);
      if (!parsed.ok) {
        return res.status(400).json({ success: false, error: parsed.error });
      }

      if (!gemini.isConfigured()) {
        return res.status(503).json({
          success: false,
          code: 'AI_UNCONFIGURED',
          error:
            'Beacon AI assistant is currently offline because the server AI service is not configured. Please review the Vision & Priorities section or use the Contact form.',
        });
      }

      try {
        const turns = parsed.data.messages.map((m) => ({
          role: m.role ?? 'user',
          text: m.text ?? '',
        }));
        const text = await gemini.generateReply(turns);
        return res.json({
          success: true,
          source: 'gemini',
          text,
        });
      } catch {
        return res.status(502).json({
          success: false,
          code: 'AI_UPSTREAM_ERROR',
          error: 'Unable to process your inquiry with the AI assistant right now. Please try again shortly.',
        });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // PROTECTED ADMINISTRATIVE ROUTES (/api/admin/*) — RBAC + AUTH + CSRF
  // ---------------------------------------------------------------------------
  const adminRouter = express.Router();
  adminRouter.use(sessionManager.requireAuth);
  adminRouter.use(sessionManager.requireCsrf);

  adminRouter.get(
    '/overview',
    sessionManager.requirePermission('overview:read'),
    async (_req, res, next) => {
      try {
        const [donations, volunteers, feedback, events, transparency, fundraisingConfig] =
          await Promise.all([
            store.listDonations(),
            store.listVolunteers(),
            store.listFeedback(),
            store.getPublicEvents(),
            store.getPublicTransparencyTotals(),
            store.getAuthoritativeFundraisingConfig(),
          ]);

        res.json({
          success: true,
          counts: {
            totalDonations: donations.length,
            verifiedProductionDonations: donations.filter(
              (d) =>
                d.paymentStatus === 'successful' &&
                d.verificationStatus === 'verified' &&
                d.environment === 'production'
            ).length,
            verifiedTestDonations: donations.filter(
              (d) =>
                d.paymentStatus === 'successful' &&
                d.verificationStatus === 'verified' &&
                d.environment === 'test'
            ).length,
            volunteers: volunteers.length,
            feedback: feedback.length,
            events: events.length,
          },
          transparency,
          fundraisingConfig,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.get(
    '/donations',
    sessionManager.requirePermission('donations:read'),
    async (req, res, next) => {
      try {
        const envParam = req.query.environment;
        const envFilter =
          envParam === 'test' || envParam === 'production' ? envParam : undefined;
        const donations = await store.listDonations(envFilter);
        res.json({ success: true, data: donations });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.patch(
    '/donations/:id/status',
    sessionManager.requirePermission('donations:write'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = validateBody(adminDonationStatusSchema, req.body);
        if (!parsed.ok) return res.status(400).json({ success: false, error: parsed.error });
        const updated = await store.updateDonationStatusAdmin(
          String(req.params.id),
          parsed.data.paymentStatus
        );
        await store.appendAuditLog({
          actor: req.authUser!.email,
          role: req.authUser!.roles[0],
          action: 'DONATION_STATUS_ADMIN_UPDATE',
          resource: 'DONATIONS',
          resourceId: updated.reference,
          details: `Updated paymentStatus to ${updated.paymentStatus}${parsed.data.note ? `: ${parsed.data.note}` : ''}`,
          status: 'SUCCESS',
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.post(
    '/transparency/recalculate',
    sessionManager.requirePermission('donations:write'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const totals = await store.getPublicTransparencyTotals();
        await store.appendAuditLog({
          actor: req.authUser!.email,
          role: req.authUser!.roles[0],
          action: 'TRANSPARENCY_RECALCULATED',
          resource: 'FINANCE_CONFIG',
          details: `Recalculated public totals: ₦${totals.totalContributionsAmount} (${totals.supporterCount} donors).`,
        });
        res.json({ success: true, data: totals });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.get(
    '/volunteers',
    sessionManager.requirePermission('volunteers:read'),
    async (_req, res, next) => {
      try {
        const volunteers = await store.listVolunteers();
        res.json({ success: true, data: volunteers });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.patch(
    '/volunteers/:id/status',
    sessionManager.requirePermission('volunteers:write'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = validateBody(adminVolunteerStatusSchema, req.body);
        if (!parsed.ok) return res.status(400).json({ success: false, error: parsed.error });
        const updated = await store.updateVolunteerStatus(String(req.params.id), parsed.data.status);
        await store.appendAuditLog({
          actor: req.authUser!.email,
          role: req.authUser!.roles[0],
          action: 'VOLUNTEER_STATUS_UPDATED',
          resource: 'VOLUNTEERS',
          resourceId: updated.volunteerCode,
          details: `Status set to ${updated.status}`,
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.get(
    '/feedback',
    sessionManager.requirePermission('feedback:read'),
    async (_req, res, next) => {
      try {
        const items = await store.listFeedback();
        res.json({ success: true, data: items });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.patch(
    '/feedback/:id/status',
    sessionManager.requirePermission('feedback:write'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = validateBody(adminFeedbackStatusSchema, req.body);
        if (!parsed.ok) return res.status(400).json({ success: false, error: parsed.error });
        const updated = await store.updateFeedbackStatus(
          String(req.params.id),
          parsed.data.status,
          parsed.data.internalNotes
        );
        await store.appendAuditLog({
          actor: req.authUser!.email,
          role: req.authUser!.roles[0],
          action: 'FEEDBACK_STATUS_UPDATED',
          resource: 'COMMUNITY_FEEDBACK',
          resourceId: updated.referenceCode,
          details: `Status set to ${updated.status}`,
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.get(
    '/events/:eventId/registrations',
    sessionManager.requirePermission('events:read'),
    async (req, res, next) => {
      try {
        const regs = await store.listEventRegistrations(String(req.params.eventId));
        res.json({ success: true, data: regs });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.patch(
    '/events/:eventId/registrations/:regId',
    sessionManager.requirePermission('events:write'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const checkedIn = Boolean(req.body?.checkedIn);
        const updated = await store.checkInEventRegistration(
          String(req.params.eventId),
          String(req.params.regId),
          checkedIn
        );
        await store.appendAuditLog({
          actor: req.authUser!.email,
          role: req.authUser!.roles[0],
          action: 'EVENT_ATTENDEE_CHECKIN',
          resource: 'EVENT_REGISTRATIONS',
          resourceId: updated.passCode,
          details: `checkedIn=${checkedIn}`,
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.get(
    '/contact-messages',
    sessionManager.requirePermission('contact:read'),
    async (_req, res, next) => {
      try {
        const messages = await store.listContactMessages();
        res.json({ success: true, data: messages });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.post(
    '/articles',
    sessionManager.requirePermission('articles:write'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = validateBody(adminArticleSchema, req.body);
        if (!parsed.ok) return res.status(400).json({ success: false, error: parsed.error });
        const article = await store.createArticle({
          id: generateReference('news').toLowerCase(),
          title: parsed.data.title,
          slug: parsed.data.slug,
          category: parsed.data.category,
          publicationDate: parsed.data.publicationDate,
          readTime: parsed.data.readTime,
          excerpt: parsed.data.excerpt,
          content: parsed.data.content,
          imageUrl: parsed.data.imageUrl,
          author: parsed.data.author,
          status: parsed.data.status,
        });
        await store.appendAuditLog({
          actor: req.authUser!.email,
          role: req.authUser!.roles[0],
          action: 'ARTICLE_CREATED',
          resource: 'ARTICLES',
          resourceId: article.id,
          details: article.title,
        });
        res.status(201).json({ success: true, data: article });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.patch(
    '/articles/:id',
    sessionManager.requirePermission('articles:write'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const partialSchema = adminArticleSchema.partial();
        const parsed = validateBody(partialSchema, req.body);
        if (!parsed.ok) return res.status(400).json({ success: false, error: parsed.error });
        const updated = await store.updateArticle(String(req.params.id), parsed.data);
        await store.appendAuditLog({
          actor: req.authUser!.email,
          role: req.authUser!.roles[0],
          action: 'ARTICLE_UPDATED',
          resource: 'ARTICLES',
          resourceId: updated.id,
          details: updated.title,
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.patch(
    '/candidate-profile',
    sessionManager.requirePermission('candidate:write'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = validateBody(adminCandidateUpdateSchema, req.body);
        if (!parsed.ok) return res.status(400).json({ success: false, error: parsed.error });
        const updated = await store.updateCandidateProfile(parsed.data);
        await store.appendAuditLog({
          actor: req.authUser!.email,
          role: req.authUser!.roles[0],
          action: 'CANDIDATE_PROFILE_UPDATED',
          resource: 'CANDIDATE_PROFILE',
          details: 'Updated public campaign settings.',
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.get(
    '/compliance',
    sessionManager.requirePermission('compliance:read'),
    async (_req, res, next) => {
      try {
        const cfg = await store.getAuthoritativeFundraisingConfig();
        res.json({ success: true, data: cfg });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.patch(
    '/compliance',
    sessionManager.requirePermission('compliance:write'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = validateBody(adminComplianceUpdateSchema, req.body);
        if (!parsed.ok) return res.status(400).json({ success: false, error: parsed.error });
        const updated = await store.updateComplianceConfig(parsed.data);
        await store.appendAuditLog({
          actor: req.authUser!.email,
          role: req.authUser!.roles[0],
          action: 'COMPLIANCE_CONFIG_UPDATED',
          resource: 'FINANCE_CONFIG',
          details: `enabled=${updated.dbEnabled}, complianceApproved=${updated.complianceApproved}`,
        });
        res.json({ success: true, data: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.get(
    '/audit-logs',
    sessionManager.requirePermission('audit:read'),
    async (req, res, next) => {
      try {
        const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));
        const logs = await store.listAuditLogs(limit);
        res.json({ success: true, data: logs });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.get(
    '/users',
    sessionManager.requirePermission('users:manage'),
    async (_req, res, next) => {
      try {
        const users = await store.listAdminUsers();
        res.json({ success: true, data: users });
      } catch (err) {
        next(err);
      }
    }
  );

  adminRouter.post(
    '/users/roles',
    sessionManager.requirePermission('users:manage'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = validateBody(adminRoleAssignSchema, req.body);
        if (!parsed.ok) return res.status(400).json({ success: false, error: parsed.error });
        await store.assignOrRevokeRole(
          parsed.data.profileId,
          parsed.data.roleId,
          parsed.data.action,
          req.authUser!.profileId
        );
        await store.appendAuditLog({
          actor: req.authUser!.email,
          role: req.authUser!.roles[0],
          action: parsed.data.action === 'assign' ? 'ROLE_ASSIGNED' : 'ROLE_REVOKED',
          resource: 'USER_ROLES',
          resourceId: parsed.data.profileId,
          details: `${parsed.data.action} role ${parsed.data.roleId}`,
        });
        res.json({ success: true });
      } catch (err) {
        next(err);
      }
    }
  );

  app.use('/api/admin', adminRouter);

  // Unknown /api/* routes always return JSON 404 (never fall through to SPA HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
      error: 'API endpoint not found.',
    });
  });

  // Central error handler (never expose internal stack traces or raw DB error details)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof StoreError) {
      return res.status(err.statusCode).json({
        success: false,
        code: err.code,
        error: err.message,
      });
    }

    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({
        success: false,
        error: 'Malformed JSON request body.',
      });
    }

    console.error('Unhandled API error:', err instanceof Error ? err.message : 'Unknown error');
    return res.status(500).json({
      success: false,
      error: 'An unexpected server error occurred. Please try again later.',
    });
  });

  return app;
}
