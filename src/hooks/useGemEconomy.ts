import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { DEMO_GEMS, DEMO_SCOUTS } from '../lib/demoSeed';
import {
  DETOUR_VOTE_ROYALTY_XP,
  GEM_CROWD_WINDOW_MS,
  buildDemoGemSnaps,
  canVoteOnGem,
  countWeeklySnaps,
  isMissingBackendObject,
  mergeGemSnaps,
  parseVoteRpcResult,
  type GemVoteResult,
} from '../lib/gems';
import type { Gem, GemSnap, Scout } from '../types/nook';

const VOTES_STORAGE_PREFIX = 'nook_gem_votes_v1:';

function readStoredVotes(scoutId: string): string[] {
  try {
    const raw = window.localStorage.getItem(`${VOTES_STORAGE_PREFIX}${scoutId}`);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeStoredVotes(scoutId: string, ids: string[]): void {
  try {
    window.localStorage.setItem(`${VOTES_STORAGE_PREFIX}${scoutId}`, JSON.stringify(ids));
  } catch {
    // ignore storage failures
  }
}

export interface UseGemEconomyParams {
  scoutId: string;
  allGems: Gem[];
  setAllGems: Dispatch<SetStateAction<Gem[]>>;
  setScouts: Dispatch<SetStateAction<Scout[]>>;
}

export interface UseGemEconomyResult {
  /** gem_snaps in the rolling 7-day crowd window, newest first. */
  recentGemSnaps: GemSnap[];
  votedGemIds: string[];
  weeklySnapCount: (gemId: string) => number;
  voteGem: (gemId: string) => Promise<GemVoteResult>;
  /** Merge a gem_snaps row that arrived via Realtime (stable identity). */
  ingestGemSnap: (snap: GemSnap) => void;
  /** Record a snap locally (demo mode, or optimistic). */
  recordLocalSnap: (snap: Omit<GemSnap, 'id' | 'created_at'>) => GemSnap;
  huntGemId: string | null;
  setHuntGemId: (gemId: string | null) => void;
}

/**
 * Gems & economy state: crowd window snaps, one-vote-per-scout detour votes,
 * royalty payouts in demo mode, and the hot/cold hunt target.
 */
export function useGemEconomy({
  scoutId,
  allGems,
  setAllGems,
  setScouts,
}: UseGemEconomyParams): UseGemEconomyResult {
  const live = Boolean(isSupabaseConfigured && supabase);

  const [recentGemSnaps, setRecentGemSnaps] = useState<GemSnap[]>(() =>
    live ? [] : buildDemoGemSnaps(DEMO_GEMS, DEMO_SCOUTS),
  );
  const [votedGemIds, setVotedGemIds] = useState<string[]>(() => readStoredVotes(scoutId));
  const [huntGemId, setHuntGemId] = useState<string | null>(null);

  const allGemsRef = useRef(allGems);
  allGemsRef.current = allGems;
  const votedRef = useRef(votedGemIds);
  votedRef.current = votedGemIds;

  // Per-scout vote memory: local cache first, then the server truth.
  useEffect(() => {
    const cached = readStoredVotes(scoutId);
    setVotedGemIds(cached);
    if (!live || !supabase || scoutId.startsWith('local-')) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('gem_detour_votes')
          .select('gem_id')
          .eq('scout_id', scoutId);
        if (cancelled || error || !Array.isArray(data)) return;
        const serverIds = (data as Array<{ gem_id: string }>).map((r) => r.gem_id);
        setVotedGemIds((prev) => {
          const merged = Array.from(new Set([...prev, ...serverIds]));
          writeStoredVotes(scoutId, merged);
          return merged;
        });
      } catch {
        // table not deployed yet: keep local cache
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [live, scoutId]);

  // Load the rolling crowd window of snaps from Supabase.
  useEffect(() => {
    if (!live || !supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const since = new Date(Date.now() - GEM_CROWD_WINDOW_MS).toISOString();
        const { data, error } = await supabase
          .from('gem_snaps')
          .select('*')
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(2000);
        if (cancelled || error || !Array.isArray(data)) return;
        setRecentGemSnaps((prev) => mergeGemSnaps(prev, data as GemSnap[]));
      } catch {
        // keep whatever we have
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [live, scoutId]);

  const ingestGemSnap = useCallback((snap: GemSnap) => {
    if (!snap || !snap.id || !snap.gem_id) return;
    setRecentGemSnaps((prev) => mergeGemSnaps(prev, [snap]));
  }, []);

  const recordLocalSnap = useCallback((snap: Omit<GemSnap, 'id' | 'created_at'>): GemSnap => {
    const full: GemSnap = {
      ...snap,
      id: `local-snap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      created_at: new Date().toISOString(),
    };
    setRecentGemSnaps((prev) => mergeGemSnaps(prev, [full]));
    return full;
  }, []);

  const weeklySnapCount = useCallback(
    (gemId: string) => countWeeklySnaps(recentGemSnaps, gemId),
    [recentGemSnaps],
  );

  const markVoted = useCallback(
    (gemId: string, voted: boolean) => {
      setVotedGemIds((prev) => {
        const next = voted
          ? Array.from(new Set([...prev, gemId]))
          : prev.filter((id) => id !== gemId);
        writeStoredVotes(scoutId, next);
        return next;
      });
    },
    [scoutId],
  );

  const setGemVotes = useCallback(
    (gemId: string, update: (current: number) => number) => {
      setAllGems((prev) =>
        prev.map((g) =>
          g.id === gemId ? { ...g, detour_votes: Math.max(0, update(g.detour_votes)) } : g,
        ),
      );
    },
    [setAllGems],
  );

  const voteGem = useCallback(
    async (gemId: string): Promise<GemVoteResult> => {
      const gem = allGemsRef.current.find((g) => g.id === gemId) ?? null;
      const check = canVoteOnGem(gem, scoutId, votedRef.current);
      if (!check.allowed) {
        return { ok: false, votes: gem?.detour_votes ?? null, reason: check.reason };
      }
      if (live && scoutId.startsWith('local-')) {
        return { ok: false, votes: gem?.detour_votes ?? null, reason: 'syncing' };
      }

      // Optimistic: count the vote and remember it.
      votedRef.current = [...votedRef.current, gemId];
      markVoted(gemId, true);
      setGemVotes(gemId, (v) => v + 1);

      if (!live || !supabase) {
        const creatorId = gem?.scout_id;
        if (creatorId && creatorId !== scoutId) {
          setScouts((prev) =>
            prev.map((s) =>
              s.id === creatorId
                ? {
                    ...s,
                    xp_total: s.xp_total + DETOUR_VOTE_ROYALTY_XP,
                    xp_weekly: s.xp_weekly + DETOUR_VOTE_ROYALTY_XP,
                    detour_royalties: s.detour_royalties + DETOUR_VOTE_ROYALTY_XP,
                  }
                : s,
            ),
          );
        }
        return {
          ok: true,
          votes: (gem?.detour_votes ?? 0) + 1,
          royaltyXp: creatorId ? DETOUR_VOTE_ROYALTY_XP : 0,
        };
      }

      try {
        const { data, error } = await supabase.rpc('vote_gem_detour', {
          p_gem_id: gemId,
          p_scout_id: scoutId,
        });

        if (error) {
          if (isMissingBackendObject(error)) {
            // Migration not deployed yet: legacy counter (client-side dedupe only).
            const legacy = await supabase.rpc('vote_worth_detour', {
              p_gem_id: gemId,
              p_trail_id: null,
            });
            if (typeof legacy.data === 'number') {
              setGemVotes(gemId, () => legacy.data as number);
            }
            return {
              ok: !legacy.error,
              votes: typeof legacy.data === 'number' ? legacy.data : null,
              royaltyXp: DETOUR_VOTE_ROYALTY_XP,
            };
          }
          throw error;
        }

        const parsed = parseVoteRpcResult(data);
        if (parsed && !parsed.ok) {
          if (parsed.reason !== 'already_voted') markVoted(gemId, false);
          if (typeof parsed.votes === 'number') {
            setGemVotes(gemId, () => parsed.votes as number);
          } else {
            setGemVotes(gemId, (v) => v - 1);
          }
          return parsed;
        }
        if (parsed && typeof parsed.votes === 'number') {
          setGemVotes(gemId, () => parsed.votes as number);
        }
        return parsed ?? { ok: true, votes: null };
      } catch {
        markVoted(gemId, false);
        votedRef.current = votedRef.current.filter((id) => id !== gemId);
        setGemVotes(gemId, (v) => v - 1);
        return { ok: false, votes: null, reason: 'error' };
      }
    },
    [live, markVoted, scoutId, setGemVotes, setScouts],
  );

  return useMemo(
    () => ({
      recentGemSnaps,
      votedGemIds,
      weeklySnapCount,
      voteGem,
      ingestGemSnap,
      recordLocalSnap,
      huntGemId,
      setHuntGemId,
    }),
    [
      huntGemId,
      ingestGemSnap,
      recentGemSnaps,
      recordLocalSnap,
      voteGem,
      votedGemIds,
      weeklySnapCount,
    ],
  );
}
