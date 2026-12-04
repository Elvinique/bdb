import { createClient, SupabaseClient } from '@supabase/supabase-js';

interface ImportMetaWithEnv {
  env?: Record<string, string | undefined>;
}

const getEnvVar = (name: string): string => {
  try {
    const meta = import.meta as unknown as ImportMetaWithEnv;
    if (typeof import.meta !== 'undefined' && meta?.env?.[name]) {
      return meta.env[name] || '';
    }
  } catch {
    // Ignore in non-Vite runtimes
  }
  try {
    if (typeof process !== 'undefined' && process?.env?.[name]) {
      return process.env[name] as string;
    }
  } catch {
    // Ignore in non-Node runtimes
  }
  return '';
};

const supabaseUrl = getEnvVar('VITE_SUPABASE_URL');
const supabaseAnonKey = getEnvVar('VITE_SUPABASE_ANON_KEY');

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let clientInstance: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }
  if (!clientInstance) {
    clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return clientInstance;
}
