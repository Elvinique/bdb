import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';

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

  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY || '').trim();
  const supabaseServiceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (env.VITE_SUPABASE_SERVICE_ROLE_KEY || env.VITE_GEMINI_API_KEY) {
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
  if (!cfg.geminiApiKey) {
    warnings.push('GEMINI_API_KEY is not configured; AI helpdesk will return a controlled unconfigured notice.');
  }
  return warnings;
}
