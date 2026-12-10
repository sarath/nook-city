import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseConfigInfo {
  isConfigured: boolean;
  hasUrl: boolean;
  hasAnonKey: boolean;
  host: string | null;
  maskedHost: string | null;
}

const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const rawSupabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const trimmedUrl = rawSupabaseUrl?.trim() ?? '';
const trimmedAnonKey = rawSupabaseAnonKey?.trim() ?? '';

function parseSupabaseUrl(value: string): URL | null {
  if (!value) {
    return null;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function maskHost(url: URL): string {
  const { hostname, port } = url;
  const isLocal =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]';

  if (isLocal) {
    return port ? `${hostname}:${port}` : hostname;
  }

  const parts = hostname.split('.');
  const first = parts[0] ?? '';
  const maskedHostname =
    parts.length > 1 && first.length > 4
      ? `${first.slice(0, 2)}***${first.slice(-2)}.${parts.slice(1).join('.')}`
      : hostname;

  return port ? `${maskedHostname}:${port}` : maskedHostname;
}

const parsedSupabaseUrl = parseSupabaseUrl(trimmedUrl);

export const isSupabaseConfigured = Boolean(parsedSupabaseUrl && trimmedAnonKey);

export const supabaseConfigInfo: SupabaseConfigInfo = {
  isConfigured: isSupabaseConfigured,
  hasUrl: Boolean(parsedSupabaseUrl),
  hasAnonKey: Boolean(trimmedAnonKey),
  host: parsedSupabaseUrl ? parsedSupabaseUrl.host : null,
  maskedHost: parsedSupabaseUrl ? maskHost(parsedSupabaseUrl) : null,
};

/**
 * Shared Supabase client when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are configured.
 */
export const supabase: SupabaseClient | null =
  parsedSupabaseUrl && trimmedAnonKey
    ? createClient(parsedSupabaseUrl.toString(), trimmedAnonKey, {
        realtime: {
          params: {
            eventsPerSecond: 10,
          },
        },
      })
    : null;
