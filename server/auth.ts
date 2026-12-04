import { createClient, SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { ServerConfig } from './env';
import { hasPermission, type Permission } from './rbac';
import {
  decryptSessionCookie,
  encryptSessionCookie,
  generateCsrfToken,
  hashToken,
  timingSafeEqualStr,
  type EncryptedSessionPayload,
} from './security';
import type { CampaignStore } from './store';
import type { AuthSessionUser } from './types';

export const SESSION_COOKIE_NAME = 'bdb_admin_session';
export const CSRF_COOKIE_NAME = 'bdb_csrf_token';

export interface AuthTokenResult {
  authUserId: string;
  email: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface AuthProvider {
  isConfigured(): boolean;
  signInWithPassword(email: string, password: string): Promise<AuthTokenResult | null>;
  verifyAccessToken(accessToken: string): Promise<{ authUserId: string; email: string } | null>;
  refreshSession(refreshToken: string): Promise<AuthTokenResult | null>;
  signOut(accessToken: string): Promise<void>;
}

export class SupabaseAuthProvider implements AuthProvider {
  private readonly anonClient: SupabaseClient | null;
  private readonly serviceClient: SupabaseClient | null;

  constructor(config: ServerConfig) {
    if (config.supabaseUrl && config.supabaseAnonKey) {
      this.anonClient = createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    } else {
      this.anonClient = null;
    }

    if (config.supabaseUrl && config.supabaseServiceRoleKey) {
      this.serviceClient = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    } else {
      this.serviceClient = null;
    }
  }

  isConfigured(): boolean {
    return Boolean(this.anonClient && this.serviceClient);
  }

  async signInWithPassword(email: string, password: string): Promise<AuthTokenResult | null> {
    if (!this.anonClient) return null;
    const { data, error } = await this.anonClient.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error || !data.session || !data.user) {
      return null;
    }
    const expiresAt =
      data.session.expires_at ?? Math.floor(Date.now() / 1000) + (data.session.expires_in || 3600);
    return {
      authUserId: data.user.id,
      email: data.user.email || email,
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt,
    };
  }

  async verifyAccessToken(accessToken: string): Promise<{ authUserId: string; email: string } | null> {
    if (!this.serviceClient) return null;
    const { data, error } = await this.serviceClient.auth.getUser(accessToken);
    if (error || !data.user) {
      return null;
    }
    return {
      authUserId: data.user.id,
      email: data.user.email || '',
    };
  }

  async refreshSession(refreshToken: string): Promise<AuthTokenResult | null> {
    if (!this.anonClient) return null;
    const { data, error } = await this.anonClient.auth.refreshSession({
      refresh_token: refreshToken,
    });
    if (error || !data.session || !data.user) {
      return null;
    }
    const expiresAt =
      data.session.expires_at ?? Math.floor(Date.now() / 1000) + (data.session.expires_in || 3600);
    return {
      authUserId: data.user.id,
      email: data.user.email || '',
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt,
    };
  }

  async signOut(accessToken: string): Promise<void> {
    if (!this.serviceClient) return;
    try {
      await this.serviceClient.auth.admin.signOut(accessToken);
    } catch {
      // Server-side revocation blocklist still invalidates the cookie immediately
    }
  }
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthSessionUser;
  sessionPayload?: EncryptedSessionPayload;
}

export class SessionManager {
  private readonly revokedTokenHashes = new Map<string, number>();
  private readonly config: ServerConfig;
  private readonly authProvider: AuthProvider;
  private readonly store: CampaignStore;

  constructor(config: ServerConfig, authProvider: AuthProvider, store: CampaignStore) {
    this.config = config;
    this.authProvider = authProvider;
    this.store = store;
  }

  revoke(accessToken: string, jti: string, expiresAt: number): void {
    const until = Math.max(expiresAt * 1000, Date.now() + 24 * 60 * 60 * 1000);
    this.revokedTokenHashes.set(hashToken(accessToken), until);
    this.revokedTokenHashes.set(hashToken(jti), until);
    this.cleanupRevoked();
  }

  isRevoked(accessToken: string, jti: string): boolean {
    const now = Date.now();
    const tokenExp = this.revokedTokenHashes.get(hashToken(accessToken));
    const jtiExp = this.revokedTokenHashes.get(hashToken(jti));
    return Boolean((tokenExp && tokenExp > now) || (jtiExp && jtiExp > now));
  }

  private cleanupRevoked(): void {
    const now = Date.now();
    for (const [key, exp] of this.revokedTokenHashes.entries()) {
      if (exp <= now) this.revokedTokenHashes.delete(key);
    }
  }

  setSessionCookies(res: Response, payload: EncryptedSessionPayload): string {
    const encrypted = encryptSessionCookie(payload, this.config.sessionSecret);
    const csrfToken = generateCsrfToken();
    const maxAgeMs = Math.max(60_000, (payload.expiresAt - Math.floor(Date.now() / 1000)) * 1000);

    res.cookie(SESSION_COOKIE_NAME, encrypted, {
      httpOnly: true,
      secure: this.config.isProduction,
      sameSite: 'lax',
      path: '/',
      maxAge: maxAgeMs,
    });

    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false,
      secure: this.config.isProduction,
      sameSite: 'lax',
      path: '/',
      maxAge: maxAgeMs,
    });

    return csrfToken;
  }

  clearSessionCookies(res: Response): void {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: this.config.isProduction,
      sameSite: 'lax',
      path: '/',
    });
    res.clearCookie(CSRF_COOKIE_NAME, {
      httpOnly: false,
      secure: this.config.isProduction,
      sameSite: 'lax',
      path: '/',
    });
  }

  async resolveRequestSession(req: Request): Promise<{
    user: AuthSessionUser;
    payload: EncryptedSessionPayload;
  } | null> {
    const cookieValue = req.cookies?.[SESSION_COOKIE_NAME];
    if (!cookieValue || typeof cookieValue !== 'string') {
      return null;
    }

    const payload = decryptSessionCookie(cookieValue, this.config.sessionSecret);
    if (!payload) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.expiresAt <= nowSec) {
      return null;
    }

    if (this.isRevoked(payload.accessToken, payload.jti)) {
      return null;
    }

    if (!this.authProvider.isConfigured() || !this.store.isConfigured()) {
      return null;
    }

    const verifiedUser = await this.authProvider.verifyAccessToken(payload.accessToken);
    if (!verifiedUser || verifiedUser.authUserId !== payload.authUserId) {
      return null;
    }

    const profile = await this.store.getProfileWithRolesByAuthUser(
      verifiedUser.authUserId,
      verifiedUser.email
    );
    if (!profile || !profile.isActive || profile.roles.length === 0) {
      return null;
    }

    return {
      payload,
      user: {
        authUserId: verifiedUser.authUserId,
        profileId: profile.profileId,
        email: profile.email,
        fullName: profile.fullName,
        roles: profile.roles,
      },
    };
  }

  requireAuth = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const resolved = await this.resolveRequestSession(req);
      if (!resolved) {
        this.clearSessionCookies(res);
        return res.status(401).json({
          success: false,
          error: 'Authentication required. Please sign in with an authorized staff account.',
        });
      }
      req.authUser = resolved.user;
      req.sessionPayload = resolved.payload;
      return next();
    } catch {
      return res.status(401).json({
        success: false,
        error: 'Unable to validate authentication session.',
      });
    }
  };

  requireCsrf = (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next();
    }
    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
    const headerToken = req.headers['x-csrf-token'];
    if (
      typeof cookieToken !== 'string' ||
      typeof headerToken !== 'string' ||
      !cookieToken ||
      !headerToken ||
      !timingSafeEqualStr(cookieToken, headerToken)
    ) {
      return res.status(403).json({
        success: false,
        error: 'Invalid or missing CSRF token.',
      });
    }
    return next();
  };

  requirePermission = (permission: Permission) => {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      if (!req.authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required.' });
      }
      if (!hasPermission(req.authUser.roles, permission)) {
        return res.status(403).json({
          success: false,
          error: `Insufficient permissions for action (${permission}).`,
        });
      }
      return next();
    };
  };

  buildSessionPayload(tokens: AuthTokenResult, profileId: string, fullName: string): EncryptedSessionPayload {
    return {
      jti: crypto.randomUUID(),
      authUserId: tokens.authUserId,
      profileId,
      email: tokens.email,
      fullName,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
    };
  }
}
