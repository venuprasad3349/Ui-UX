import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

let supabase = null;

export function getSupabaseApiKey() {
  return env.supabaseServiceRoleKey || env.supabasePublishableKey || '';
}

export function isSupabaseConfigured() {
  return Boolean(env.supabaseUrl && getSupabaseApiKey());
}

async function fetchWithRetry(input, init = {}) {
  const maxAttempts = 3;
  let lastErr;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const timeoutSignal = AbortSignal.timeout(20000);
      const signal = init.signal
        ? AbortSignal.any([init.signal, timeoutSignal])
        : timeoutSignal;
      return await fetch(input, { ...init, signal });
    } catch (err) {
      lastErr = err;
      const isAbort = err?.name === 'AbortError' && init.signal?.aborted;
      if (isAbort || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 350));
    }
  }
  throw lastErr;
}

export function getSupabaseClient() {
  const apiKey = getSupabaseApiKey();
  if (!env.supabaseUrl || !apiKey) return null;
  if (!supabase) {
    supabase = createClient(env.supabaseUrl, apiKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      global: {
        fetch: fetchWithRetry,
      },
    });
  }
  return supabase;
}
