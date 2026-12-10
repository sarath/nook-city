// Supabase I/O for scouts (onboarding/profile) and leaderboard data.
// Every call degrades gracefully when newer migrations are not deployed yet.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GemSnap, Scout } from '../types/nook';

export const SCOUT_ID_KEY = 'nook_scout_id_v1';

export function readStoredScoutId(): string | null {
  try {
    return window.localStorage.getItem(SCOUT_ID_KEY);
  } catch {
    return null;
  }
}

export function storeScoutId(id: string): void {
  try {
    if (!id.startsWith('local-')) window.localStorage.setItem(SCOUT_ID_KEY, id);
  } catch {
    // ignore storage failures
  }
}

function isUniqueViolation(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === '23505' || /duplicate key|unique/i.test(err.message ?? '');
}

/**
 * Loads this device's scout (by persisted id, then by client token) or creates
 * one, retrying with a fresh suffix when the handle collides.
 */
export async function loadOrCreateScout(
  client: SupabaseClient,
  token: string,
  defaults: Omit<Scout, 'id' | 'created_at' | 'updated_at'>,
): Promise<Scout | null> {
  const storedId = readStoredScoutId();
  if (storedId) {
    const { data } = await client
      .from('scouts')
      .select('*')
      .eq('id', storedId)
      .eq('client_token', token)
      .maybeSingle();
    if (data) return data as Scout;
  }

  const { data: byToken } = await client
    .from('scouts')
    .select('*')
    .eq('client_token', token)
    .maybeSingle();
  if (byToken) {
    storeScoutId((byToken as Scout).id);
    return byToken as Scout;
  }

  let handle = defaults.handle;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { data, error } = await client
      .from('scouts')
      .insert({
        client_token: token,
        handle,
        avatar_emoji: defaults.avatar_emoji,
        accent_color: defaults.accent_color,
        city: defaults.city,
        status_flare: defaults.status_flare,
        flare_expires_at: defaults.flare_expires_at,
        xp_total: defaults.xp_total,
        xp_weekly: defaults.xp_weekly,
      })
      .select('*')
      .single();
    if (data) {
      storeScoutId((data as Scout).id);
      return data as Scout;
    }
    if (!isUniqueViolation(error)) return null;
    // client_token collision means another tab created it — just read it back.
    const { data: raced } = await client
      .from('scouts')
      .select('*')
      .eq('client_token', token)
      .maybeSingle();
    if (raced) {
      storeScoutId((raced as Scout).id);
      return raced as Scout;
    }
    handle = `${defaults.handle.slice(0, 18)}_${Math.random().toString(36).slice(2, 6)}`;
  }
  return null;
}

export type ClaimHandleResult = 'ok' | 'taken' | 'invalid' | 'error';

/** Atomically claims a handle via RPC; falls back to a checked UPDATE. */
export async function claimHandle(
  client: SupabaseClient,
  scoutId: string,
  handle: string,
): Promise<{ result: ClaimHandleResult; message?: string }> {
  const { data, error } = await client.rpc('claim_scout_handle', {
    p_scout_id: scoutId,
    p_handle: handle,
  });
  if (!error && (data === 'ok' || data === 'taken' || data === 'invalid')) {
    return { result: data };
  }

  // RPC not deployed yet: pre-check, then update (unique index catches races)
  const { data: clash } = await client
    .from('scouts')
    .select('id')
    .ilike('handle', handle.replace(/[%_\\]/g, (c) => `\\${c}`))
    .neq('id', scoutId)
    .limit(1);
  if (Array.isArray(clash) && clash.length > 0) return { result: 'taken' };

  const { error: updErr } = await client
    .from('scouts')
    .update({ handle, updated_at: new Date().toISOString() })
    .eq('id', scoutId);
  if (updErr) {
    return isUniqueViolation(updErr)
      ? { result: 'taken' }
      : { result: 'error', message: updErr.message };
  }
  return { result: 'ok' };
}

/** Zeroes stale weekly buckets server-side (no-op if migration not deployed). */
export async function resetStaleWeeklyXp(client: SupabaseClient): Promise<void> {
  try {
    await client.rpc('reset_stale_weekly_xp');
  } catch {
    // ignore — client computes effective weekly XP anyway
  }
}

/** Recent snaps for leaderboards plus all of this scout's own snaps for the passport. */
export async function fetchSnapsForPassport(
  client: SupabaseClient,
  scoutId: string | null,
): Promise<GemSnap[]> {
  const [recentRes, mineRes] = await Promise.all([
    client.from('gem_snaps').select('*').order('created_at', { ascending: false }).limit(500),
    scoutId
      ? client.from('gem_snaps').select('*').eq('scout_id', scoutId).order('created_at', { ascending: false }).limit(500)
      : Promise.resolve({ data: [] as GemSnap[] }),
  ]);
  const merged = new Map<string, GemSnap>();
  for (const row of [...((recentRes.data ?? []) as GemSnap[]), ...((mineRes.data ?? []) as GemSnap[])]) {
    merged.set(row.id, row);
  }
  return [...merged.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** Merges an incoming snap, replacing a matching optimistic local row. */
export function mergeIncomingSnap(prev: GemSnap[], incoming: GemSnap): GemSnap[] {
  if (prev.some((s) => s.id === incoming.id)) return prev;
  let replaced = false;
  const next = prev.filter((s) => {
    if (
      !replaced &&
      s.id.startsWith('local-snap-') &&
      s.gem_id === incoming.gem_id &&
      s.scout_id === incoming.scout_id &&
      s.mode === incoming.mode
    ) {
      replaced = true;
      return false;
    }
    return true;
  });
  return [incoming, ...next].slice(0, 1000);
}

