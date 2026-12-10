import { useMemo, useState } from 'react';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import { CITIES } from '../../lib/cities';
import type { Gem, LeaderboardTab, RarityTier, Scout } from '../../types/nook';
import { NookIcon } from '../icons/NookIcons';
import { RarityBadge } from './NookPrimitives';

const LEADERBOARD_TABS: ReadonlyArray<{ id: LeaderboardTab; label: string }> = [
  { id: 'weekly', label: 'Weekly' },
  { id: 'trailblazers', label: 'Trailblazers' },
  { id: 'deepest_cut', label: 'Deepest Cut' },
  { id: 'districts', label: 'Districts' },
];

const RARITY_RANK: Record<RarityTier, number> = {
  uncharted: 4,
  hidden_gem: 3,
  local_pick: 2,
  tourist_trap: 1,
};

function isCurrentScout(
  candidate: Pick<Scout, 'id' | 'handle'>,
  current: Scout,
): boolean {
  return candidate.id === current.id || candidate.handle === current.handle;
}

export function LeaderboardView({ game }: { game: UseNookGameResult }) {
  const [tab, setTab] = useState<LeaderboardTab>('weekly');

  const mergedScouts = useMemo<Scout[]>(() => {
    const map = new Map<string, Scout>();
    for (const s of game.scouts) {
      map.set(s.id, s);
    }
    const existingByHandle = Array.from(map.values()).find((s) =>
      isCurrentScout(s, game.scout),
    );
    if (existingByHandle) {
      map.delete(existingByHandle.id);
    }
    map.set(game.scout.id, game.scout);
    return Array.from(map.values());
  }, [game.scout, game.scouts]);

  const weeklyRows = useMemo(
    () =>
      [...mergedScouts].sort(
        (a, b) => b.xp_weekly - a.xp_weekly || b.xp_total - a.xp_total,
      ),
    [mergedScouts],
  );

  const trailblazerRows = useMemo(
    () =>
      [...mergedScouts]
        .map((scout) => ({
          scout,
          score: scout.detour_royalties + scout.crossed_paths_count * 25,
        }))
        .sort((a, b) => b.score - a.score || b.scout.xp_total - a.scout.xp_total),
    [mergedScouts],
  );

  const deepestCutRows = useMemo(() => {
    const byHandle = new Map<
      string,
      { count: number; totalXp: number; totalMult: number }
    >();
    for (const gem of game.allGems) {
      const entry = byHandle.get(gem.scout_handle) ?? {
        count: 0,
        totalXp: 0,
        totalMult: 0,
      };
      entry.count += 1;
      entry.totalXp += gem.total_xp;
      entry.totalMult += gem.multiplier;
      byHandle.set(gem.scout_handle, entry);
    }

    return Array.from(byHandle.entries())
      .map(([handle, stats]) => {
        const scoutMeta = mergedScouts.find((s) => s.handle === handle);
        return {
          handle,
          avatarEmoji: scoutMeta?.avatar_emoji ?? '🧭',
          scoutId: scoutMeta?.id ?? handle,
          city: scoutMeta?.city ?? null,
          count: stats.count,
          avgXp: Math.round(stats.totalXp / stats.count),
          avgMultiplier: Number((stats.totalMult / stats.count).toFixed(2)),
        };
      })
      .sort(
        (a, b) =>
          b.avgXp - a.avgXp ||
          b.avgMultiplier - a.avgMultiplier ||
          b.count - a.count,
      );
  }, [game.allGems, mergedScouts]);

  const districtRows = useMemo(() => {
    const districts = CITIES[game.city].districts;
    return districts.map((district) => {
      const districtGems = game.gems.filter((g) => g.district === district);
      const handleScores = new Map<
        string,
        { xp: number; count: number; bestGemXp: number }
      >();
      let topGem: Gem | null = null;

      for (const gem of districtGems) {
        const cur = handleScores.get(gem.scout_handle) ?? {
          xp: 0,
          count: 0,
          bestGemXp: 0,
        };
        cur.xp += gem.total_xp;
        cur.count += 1;
        cur.bestGemXp = Math.max(cur.bestGemXp, gem.total_xp);
        handleScores.set(gem.scout_handle, cur);

        if (
          !topGem ||
          RARITY_RANK[gem.rarity_tier] > RARITY_RANK[topGem.rarity_tier] ||
          (RARITY_RANK[gem.rarity_tier] === RARITY_RANK[topGem.rarity_tier] &&
            gem.total_xp > topGem.total_xp)
        ) {
          topGem = gem;
        }
      }

      const sortedHandles = Array.from(handleScores.entries()).sort(
        (a, b) =>
          b[1].xp - a[1].xp ||
          b[1].count - a[1].count ||
          b[1].bestGemXp - a[1].bestGemXp,
      );
      const topScoutHandle = sortedHandles[0]?.[0] ?? null;

      return {
        district,
        gemCount: districtGems.length,
        topScoutHandle,
        topGem,
      };
    });
  }, [game.city, game.gems]);

  const highlightStyle = {
    backgroundColor: 'rgba(242, 183, 5, 0.18)',
    borderColor: 'var(--nook-amber)',
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <section className="nook-card p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)]">
              <NookIcon name="crown" size={20} />
            </span>
            <div>
              <h2 className="text-base font-extrabold tracking-tight">
                City Leaderboards
              </h2>
              <p className="text-xs text-[var(--nook-muted)]">
                Trip-friendly splits — tourists can win #1
              </p>
            </div>
          </div>
          <span className="nook-pill bg-[var(--nook-surface-alt)] px-2.5 py-0.5 text-[10px] font-extrabold">
            {game.city}
          </span>
        </div>

        {/* 4 Split Tabs */}
        <div className="mt-3.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {LEADERBOARD_TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className="nook-pill px-3 py-1.5 text-xs font-extrabold"
                style={{
                  backgroundColor: active
                    ? 'var(--nook-accent)'
                    : 'var(--nook-surface-alt)',
                  color: active ? 'var(--nook-accent-ink)' : 'var(--nook-ink)',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Split Content */}
      {tab === 'weekly' && (
        <section className="nook-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold tracking-tight">
              This Week&apos;s Explorers
            </h3>
            <span className="nook-pill bg-[var(--nook-surface-alt)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--nook-muted)]">
              Resets Monday
            </span>
          </div>

          <div className="mt-3 space-y-2">
            {weeklyRows.map((scout, index) => {
              const isYou = isCurrentScout(scout, game.scout);
              return (
                <div
                  key={scout.id}
                  className="flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-3 py-2.5"
                  style={isYou ? highlightStyle : undefined}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="font-mono-tabular w-6 shrink-0 text-xs font-extrabold text-[var(--nook-muted)]">
                      #{index + 1}
                    </span>
                    <span className="text-lg leading-none">{scout.avatar_emoji}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-extrabold">
                          {scout.handle}
                        </span>
                        {isYou && (
                          <span
                            className="font-mono-tabular rounded-full border border-[var(--nook-border)] px-1.5 py-0.2 text-[9px] font-extrabold text-[#1C1B18]"
                            style={{ backgroundColor: 'var(--nook-amber)' }}
                          >
                            YOU
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[10px] text-[var(--nook-muted)]">
                        {scout.city}
                        {scout.status_flare ? ` · ${scout.status_flare}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono-tabular text-xs font-extrabold">
                      {scout.xp_weekly.toLocaleString()} XP
                    </p>
                    <p className="font-mono-tabular text-[10px] text-[var(--nook-muted)]">
                      {scout.xp_total.toLocaleString()} total
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'trailblazers' && (
        <section className="nook-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold tracking-tight">
              Top Trailblazers
            </h3>
            <span className="font-mono-tabular text-[10px] font-bold text-[var(--nook-muted)]">
              Royalties + Crossed Paths × 25
            </span>
          </div>

          <div className="mt-3 space-y-2">
            {trailblazerRows.map(({ scout, score }, index) => {
              const isYou = isCurrentScout(scout, game.scout);
              return (
                <div
                  key={scout.id}
                  className="flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-3 py-2.5"
                  style={isYou ? highlightStyle : undefined}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="font-mono-tabular w-6 shrink-0 text-xs font-extrabold text-[var(--nook-muted)]">
                      #{index + 1}
                    </span>
                    <span className="text-lg leading-none">{scout.avatar_emoji}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-extrabold">
                          {scout.handle}
                        </span>
                        {isYou && (
                          <span
                            className="font-mono-tabular rounded-full border border-[var(--nook-border)] px-1.5 py-0.2 text-[9px] font-extrabold text-[#1C1B18]"
                            style={{ backgroundColor: 'var(--nook-amber)' }}
                          >
                            YOU
                          </span>
                        )}
                      </div>
                      <p className="font-mono-tabular truncate text-[10px] text-[var(--nook-muted)]">
                        {scout.detour_royalties} royalties · {scout.crossed_paths_count} crossed
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono-tabular text-xs font-extrabold text-[var(--nook-moss)]">
                      {score.toLocaleString()} PTS
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'deepest_cut' && (
        <section className="nook-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold tracking-tight">Deepest Cut</h3>
            <span className="text-[10px] font-bold text-[var(--nook-muted)]">
              Quality over spam
            </span>
          </div>

          <div className="mt-3 space-y-2">
            {deepestCutRows.map((row, index) => {
              const isYou =
                row.scoutId === game.scout.id || row.handle === game.scout.handle;
              return (
                <div
                  key={row.handle}
                  className="flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-3 py-2.5"
                  style={isYou ? highlightStyle : undefined}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="font-mono-tabular w-6 shrink-0 text-xs font-extrabold text-[var(--nook-muted)]">
                      #{index + 1}
                    </span>
                    <span className="text-lg leading-none">{row.avatarEmoji}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-extrabold">
                          {row.handle}
                        </span>
                        {isYou && (
                          <span
                            className="font-mono-tabular rounded-full border border-[var(--nook-border)] px-1.5 py-0.2 text-[9px] font-extrabold text-[#1C1B18]"
                            style={{ backgroundColor: 'var(--nook-amber)' }}
                          >
                            YOU
                          </span>
                        )}
                      </div>
                      <p className="font-mono-tabular truncate text-[10px] text-[var(--nook-muted)]">
                        avg {row.avgMultiplier}x · {row.count} gem
                        {row.count === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono-tabular text-xs font-extrabold">
                      {row.avgXp} avg XP
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'districts' && (
        <section className="nook-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold tracking-tight">
              Neighborhood Scouts
            </h3>
            <span className="text-[10px] font-bold text-[var(--nook-muted)]">
              {game.city} districts
            </span>
          </div>

          <div className="mt-3 space-y-2">
            {districtRows.map((row) => {
              const isYou = row.topScoutHandle === game.scout.handle;
              return (
                <div
                  key={row.district}
                  className="rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-3 py-2.5"
                  style={isYou ? highlightStyle : undefined}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-extrabold">
                        {row.district}
                      </span>
                      {isYou && (
                        <span
                          className="font-mono-tabular rounded-full border border-[var(--nook-border)] px-1.5 py-0.2 text-[9px] font-extrabold text-[#1C1B18]"
                          style={{ backgroundColor: 'var(--nook-amber)' }}
                        >
                          YOU
                        </span>
                      )}
                    </div>
                    <span className="font-mono-tabular shrink-0 text-[11px] font-bold text-[var(--nook-muted)]">
                      {row.gemCount} gem{row.gemCount === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--nook-muted)]">
                      Top scout:{' '}
                      <span className="text-[var(--nook-ink)]">
                        {row.topScoutHandle ?? 'Unclaimed'}
                      </span>
                    </span>
                    {row.topGem ? (
                      <div className="flex items-center gap-1.5">
                        <RarityBadge tier={row.topGem.rarity_tier} compact />
                        <span className="max-w-[140px] truncate text-[11px] font-bold">
                          {row.topGem.title}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[10px] italic text-[var(--nook-muted)]">
                        No discoveries yet
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
