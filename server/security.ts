import crypto from 'crypto';
import type { Request } from 'express';

const SESSION_ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

export interface EncryptedSessionPayload {
  jti: string;
  authUserId: string;
  profileId: string;
  email: string;
  fullName: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix seconds
}

function deriveKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptSessionCookie(payload: EncryptedSessionPayload, secret: string): string {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(SESSION_ALGORITHM, key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSessionCookie(token: string, secret: string): EncryptedSessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const authTag = Buffer.from(tagB64, 'base64url');
    const encrypted = Buffer.from(dataB64, 'base64url');
    if (iv.length !== IV_LENGTH || authTag.length !== 16) return null;

    const key = deriveKey(secret);
    const decipher = crypto.createDecipheriv(SESSION_ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString('utf8')) as EncryptedSessionPayload;
    if (!parsed || typeof parsed.authUserId !== 'string' || typeof parsed.accessToken !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function generateReference(prefix: string): string {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${Date.now()}-${rand}`;
}

export function hashToken(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Strips potentially sensitive payment details before storing provider metadata.
 */
export function sanitizeProviderMetadata(raw: Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const allowedKeys = [
    'id',
    'tx_ref',
    'flw_ref',
    'status',
    'amount',
    'charged_amount',
    'app_fee',
    'merchant_fee',
    'currency',
    'payment_type',
    'processor_response',
    'created_at',
  ] as const;

  const clean: Record<string, unknown> = {};
  for (const key of allowedKeys) {
    if (raw[key] !== undefined) {
      clean[key] = raw[key];
    }
  }
  return clean;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export class SlidingWindowRateLimiter {
  private readonly windows = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private lastCleanup = Date.now();

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(key: string, now = Date.now()): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    if (now - this.lastCleanup > this.windowMs) {
      this.cleanup(now);
    }

    const cutoff = now - this.windowMs;
    const timestamps = (this.windows.get(key) || []).filter((ts) => ts > cutoff);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.windows.set(key, timestamps);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    timestamps.push(now);
    this.windows.set(key, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - timestamps.length),
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.windows.clear();
  }

  private cleanup(now: number): void {
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.windows.entries()) {
      const valid = timestamps.filter((ts) => ts > cutoff);
      if (valid.length === 0) {
        this.windows.delete(key);
      } else {
        this.windows.set(key, valid);
      }
    }
    this.lastCleanup = now;
  }
}
