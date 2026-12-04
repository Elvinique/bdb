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
import { OfficialGeminiChatService, type GeminiChatService } from './gemini';
import { generateReference, getClientIp, SlidingWindowRateLimiter } from './security';
import { StoreError, SupabaseCampaignStore, type CampaignStore } from './store';
import {
  adminArticleSchema,
  adminCandidateUpdateSchema,
  adminFeedbackStatusSchema,
  adminRoleAssignSchema,
  adminVolunteerStatusSchema,
  chatSchema,
  contactSchema,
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

  // Security Headers (no third-party payment script/frame allowances)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: [
            "'self'",
            ...(config.supabaseUrl ? [config.supabaseUrl] : []),
          ],
          frameSrc: ["'self'"],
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
          return callback(null, true);
        }
        if (config.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new StoreError(403, 'CORS_ORIGIN_DENIED', 'Origin not allowed by CORS policy.'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));

  app.use(
    '/api',
    applyRateLimit(
      globalApiLimiter,
      (r) => getClientIp(r),
      'Too many requests. Please slow down and try again shortly.'
    )
  );

  // ---------------------------------------------------------------------------
  // HEALTH & PUBLIC CIVIC DATA
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      environment: config.nodeEnv,
      databaseConfigured: store.isConfigured(),
      authConfigured: authProvider.isConfigured(),
      aiConfigured: gemini.isConfigured(),
    });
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
      const [transparency, events, articles, candidateProfile] = await Promise.all([
        store.getPublicTransparencyTotals(),
        store.getPublicEvents(),
        store.getPublicArticles(),
        store.getPublicCandidateProfile(),
      ]);
      res.json({
        success: true,
        databaseConfigured: store.isConfigured(),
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
  // AUTHENTICATION & SESSION MANAGEMENT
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
        const [volunteers, feedback, events, transparency] = await Promise.all([
          store.listVolunteers(),
          store.listFeedback(),
          store.getPublicEvents(),
          store.getPublicTransparencyTotals(),
        ]);

        res.json({
          success: true,
          counts: {
            volunteers: volunteers.length,
            feedback: feedback.length,
            events: events.length,
          },
          transparency,
        });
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

  // Central error handler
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
