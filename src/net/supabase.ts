// Connects to the online pond (Supabase) when it is configured. Everything public here
// (project URL and publishable key) is safe to ship; secrets stay in Supabase.
import type { SupabaseClient } from '@supabase/supabase-js';
import { OnlineBackend } from './backend';

const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim();

export const onlineConfigured = !!(URL_ && KEY && !URL_.includes('YOUR_') && !KEY.includes('YOUR_'));

export type OnlineStatus =
  | { ok: true; backend: OnlineBackend; sb: SupabaseClient }
  | { ok: false; reason: 'not_configured' | 'unreachable' | 'not_set_up' | 'auth_disabled'; detail?: string };

let cached: Promise<OnlineStatus> | null = null;

export function connectOnline(force = false): Promise<OnlineStatus> {
  if (!cached || force) cached = connect();
  return cached;
}

async function connect(): Promise<OnlineStatus> {
  if (!onlineConfigured) return { ok: false, reason: 'not_configured' };
  try {
    const { createClient } = await import('@supabase/supabase-js');
    const sb = createClient(URL_!, KEY!, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'capyfish.auth' } });
    const { data } = await sb.auth.getSession();
    if (!data.session) {
      const { error } = await sb.auth.signInAnonymously();
      if (error) {
        const disabled = /anonymous/i.test(error.message) && /disabled|not enabled/i.test(error.message);
        return { ok: false, reason: disabled ? 'auth_disabled' : 'unreachable', detail: error.message };
      }
    }
    const backend = new OnlineBackend(sb);
    try {
      await backend.start();
    } catch (e) {
      const msg = (e as Error).message ?? '';
      if (/capyfish_start|function|schema cache|PGRST202/i.test(msg)) return { ok: false, reason: 'not_set_up', detail: msg };
      return { ok: false, reason: 'unreachable', detail: msg };
    }
    return { ok: true, backend, sb };
  } catch (e) {
    return { ok: false, reason: 'unreachable', detail: (e as Error).message };
  }
}

export const ONLINE_HELP: Record<Exclude<OnlineStatus, { ok: true }>['reason'], string> = {
  not_configured: 'Online ponds aren’t switched on in this build. Offline Practice works on this device.',
  unreachable: 'Can’t reach the online pond right now. Check your connection, or keep fishing in Offline Practice.',
  not_set_up: 'The online pond is still being built (database not set up yet). Offline Practice works meanwhile.',
  auth_disabled: 'Guest sign-in is switched off on the server. Offline Practice works meanwhile.',
};
