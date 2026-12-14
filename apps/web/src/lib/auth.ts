import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type AuthMode = 'dev' | 'supabase';

export interface DevUser {
  id: string;
  email: string;
  name: string;
}

const DEV_USER_KEY = 'wf.devUser';
export const AUTH_MODE: AuthMode = import.meta.env.VITE_AUTH_MODE === 'supabase' ? 'supabase' : 'dev';

let supabase: SupabaseClient | null = null;
if (AUTH_MODE === 'supabase') {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (url && anon) {
    supabase = createClient(url, anon);
  }
}

export function getSupabase(): SupabaseClient | null {
  return supabase;
}

export function loadDevUser(): DevUser | null {
  try {
    const raw = localStorage.getItem(DEV_USER_KEY);
    return raw ? (JSON.parse(raw) as DevUser) : null;
  } catch {
    return null;
  }
}

export function saveDevUser(user: DevUser): void {
  localStorage.setItem(DEV_USER_KEY, JSON.stringify(user));
}

export function clearDevUser(): void {
  localStorage.removeItem(DEV_USER_KEY);
}

export function makeDevUser(email: string, name: string): DevUser {
  const normalized = email.trim().toLowerCase() || 'demo@dev.local';
  const slug = normalized.replace(/[^a-z0-9]+/g, '_').slice(0, 40);
  return {
    id: `dev_${slug || 'user'}`,
    email: normalized,
    name: name.trim() || normalized.split('@')[0] || '体验用户',
  };
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  if (AUTH_MODE === 'dev') {
    const user = loadDevUser();
    if (!user) return {};
    return {
      'x-dev-user-id': user.id,
      'x-dev-user-email': user.email,
    };
  }
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}
