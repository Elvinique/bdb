import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';

export type PaymentEnvironment = 'test' | 'production';

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  allowedOrigins: string[];
  sessionSecret: string;
  sessionSecretGenerated: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  paymentEnvironment: PaymentEnvironment;
  testFundraisingEnabled: boolean;
  liveFundraisingEnabled: boolean;
  paymentProvider: 'flutterwave';
  flwPublicKey: string;
  flwSecretKey: string;
  flwWebhookHash: string;
  geminiApiKey: string;
  geminiModel: string;
  appUrl: string;
}

let cachedFallbackSessionSecret: string | null = null;

function getEphemeralSessionSecret(): string {
  if (!cachedFallbackSessionSecret) {
    cachedFallbackSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return cachedFallbackSessionSecret;
}

export function loadEnvFiles(): void {
  dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
}

export function resolveServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const nodeEnv = env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';

  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid PORT environment variable: "${env.PORT}"`);
  }

  const rawSessionSecret = (env.SESSION_SECRET || '').trim();
  let sessionSecret = rawSessionSecret;
  let sessionSecretGenerated = false;

  if (!sessionSecret || sessionSecret.length < 32) {
    if (isProduction) {
      throw new Error(
        'SESSION_SECRET must be set to at least 32 characters in production.'
      );
    }
    sessionSecret = getEphemeralSessionSecret();
    sessionSecretGenerated = true;
  }

  const paymentEnvironmentRaw = (env.PAYMENT_ENVIRONMENT || 'test').toLowerCase().trim();
  if (paymentEnvironmentRaw !== 'test' && paymentEnvironmentRaw !== 'production') {
    throw new Error(
      `Invalid PAYMENT_ENVIRONMENT "${env.PAYMENT_ENVIRONMENT}". Must be "test" or "production".`
    );
  }
  const paymentEnvironment: PaymentEnvironment = paymentEnvironmentRaw;

  const flwPublicKey = (env.FLW_PUBLIC_KEY || env.PAYMENT_PUBLIC_KEY || '').trim();
  const flwSecretKey = (env.FLW_SECRET_KEY || env.PAYMENT_SECRET_KEY || '').trim();
  const flwWebhookHash = (env.FLW_WEBHOOK_HASH || env.PAYMENT_WEBHOOK_SECRET || '').trim();

  // Prevent accidental cross-environment Flutterwave key usage
  if (paymentEnvironment === 'production') {
    if (flwPublicKey.startsWith('FLWPUBK_TEST-') || flwSecretKey.startsWith('FLWSECK_TEST-')) {
      throw new Error(
        'Security gate violation: Flutterwave test keys cannot be used when PAYMENT_ENVIRONMENT=production.'
      );
    }
  } else {
    if (
      (flwPublicKey && flwPublicKey.startsWith('FLWPUBK-') && !flwPublicKey.startsWith('FLWPUBK_TEST-')) ||
      (flwSecretKey && flwSecretKey.startsWith('FLWSECK-') && !flwSecretKey.startsWith('FLWSECK_TEST-'))
    ) {
      throw new Error(
        'Security gate violation: Live Flutterwave keys cannot be used when PAYMENT_ENVIRONMENT=test.'
      );
    }
  }

  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY || '').trim();
  const supabaseServiceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (env.VITE_SUPABASE_SERVICE_ROLE_KEY || env.VITE_FLW_SECRET_KEY || env.VITE_GEMINI_API_KEY) {
    throw new Error(
      'Security gate violation: Server-only secret prefixed with VITE_ detected in environment.'
    );
  }

  const appUrl = (env.VITE_APP_URL || `http://localhost:${port}`).trim();
  const rawOrigins = (env.ALLOWED_ORIGINS || appUrl)
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (!isProduction) {
    if (!rawOrigins.includes(`http://localhost:${port}`)) {
      rawOrigins.push(`http://localhost:${port}`);
    }
    if (!rawOrigins.includes('http://localhost:5173')) {
      rawOrigins.push('http://localhost:5173');
    }
  }

  return {
    port,
    nodeEnv,
    isProduction,
    allowedOrigins: Array.from(new Set(rawOrigins)),
    sessionSecret,
    sessionSecretGenerated,
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceRoleKey,
    paymentEnvironment,
    testFundraisingEnabled: env.TEST_FUNDRAISING_ENABLED === 'true',
    liveFundraisingEnabled: env.LIVE_FUNDRAISING_ENABLED === 'true',
    paymentProvider: 'flutterwave',
    flwPublicKey,
    flwSecretKey,
    flwWebhookHash,
    geminiApiKey: (env.GEMINI_API_KEY || '').trim(),
    geminiModel: (env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
    appUrl,
  };
}

export function getEnvDiagnostics(cfg: ServerConfig): string[] {
  const warnings: string[] = [];
  if (cfg.sessionSecretGenerated) {
    warnings.push('SESSION_SECRET not set (>=32 chars); using ephemeral secret for non-production runtime.');
  }
  if (!cfg.supabaseUrl || !cfg.supabaseServiceRoleKey) {
    warnings.push('Supabase server credentials (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are not configured.');
  }
  if (!cfg.flwPublicKey || !cfg.flwSecretKey || !cfg.flwWebhookHash) {
    warnings.push('Flutterwave keys (FLW_PUBLIC_KEY, FLW_SECRET_KEY, FLW_WEBHOOK_HASH) are incomplete.');
  }
  if (!cfg.geminiApiKey) {
    warnings.push('GEMINI_API_KEY is not configured; AI helpdesk will return a controlled unconfigured notice.');
  }
  return warnings;
}
