import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import { CITIES } from '../../lib/cities';
import {
  buildPhotoLog,
  computeDeepestCut,
  computeNeighborhoodScouts,
  computeTrailblazers,
  computeWeeklyExplorers,
  DEEPEST_CUT_MIN_PHOTOS,
  getNextWeeklyReset,
  TRAILBLAZER_COMPLETION_POINTS,
  TRAILBLAZER_UPVOTE_POINTS,
  type BoardCity,
} from '../../lib/passport';
import type { CityName, LeaderboardTab, Scout } from '../../types/nook';
import { NookIcon } from '../icons/NookIcons';
import { RarityBadge } from './NookPrimitives';

const LEADERBOARD_TABS: ReadonlyArray<{ id: LeaderboardTab; label: string }> = [
  { id: 'weekly', label: 'Weekly' },
  { id: 'trailblazers', label: 'Trailblazers' },
  { id: 'deepest_cut', label: 'Deepest Cut' },
  { id: 'districts', label: 'Districts' },
];

const CITY_NAMES = Object.keys(CITIES) as CityName[];

const highlightStyle = {
  backgroundColor: 'rgba(242, 183, 5, 0.18)',
  borderColor: 'var(--nook-amber)',
};

function formatResetIn(now: number): string {
  const ms = Math.max(0, getNextWeeklyReset(new Date(now)).getTime() - now);
  const hours = Math.floor(ms / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h`;
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  return `${hours}h ${mins}m`;
}

function YouBadge() {
  return (
    <span
      className="font-mono-tabular rounded-full border border-[var(--nook-border)] px-1.5 text-[9px] font-extrabold text-[#1C1B18]"
      style={{ backgroundColor: 'var(--nook-amber)' }}
    >
      YOU
    </span>
  );
}

function BoardRow({
  rank,
  emoji,
  handle,
  isYou,
  sub,
  value,
  valueSub,
  muted,
}: {
  rank: number | null;
  emoji: string;
  handle: string;
  isYou: boolean;
  sub: ReactNode;
  value: ReactNode;
  valueSub?: ReactNode;
  muted?: boolean;
}) {
  return (
    <div
      className="flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-3 py-2.5"
      style={{ ...(isYou ? highlightStyle : {}), ...(muted ? { opacity: 0.6 } : {}) }}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="font-mono-tabular w-6 shrink-0 text-xs font-extrabold text-[var(--nook-muted)]">
          {rank === null ? '–' : `#${rank}`}
        </span>
        <span className="text-lg leading-none">{emoji}</span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-extrabold">{handle}</span>
            {isYou && <YouBadge />}
          </div>
          <p className="font-mono-tabular truncate text-[10px] text-[var(--nook-muted)]">{sub}</p>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-mono-tabular text-xs font-extrabold">{value}</p>
        {valueSub && (
          <p className="font-mono-tabular text-[10px] text-[var(--nook-muted)]">{valueSub}</p>
        )}
      </div>
    </div>
  );
}

function EmptyBoard({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border-2 border-dashed border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-4 py-6 text-center text-xs font-bold text-[var(--nook-muted)]">
      {children}
    </div>
  );
}

export function LeaderboardView({ game }: { game: UseNookGameResult }) {
  const [tab, setTab] = useState<LeaderboardTab>('weekly');
  // Boards default to every city (trip-friendly); Districts always uses a concrete city
  const [boardCity, setBoardCity] = useState<BoardCity>('all');
  const districtCity: CityName = boardCity === 'all' ? game.city : boardCity;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const me = game.scout;
  const isMe = (id: string | null | undefined, handle: string) =>
    (id != null && id === me.id) || handle.toLowerCase() === me.handle.toLowerCase();

  // Server list + my live local copy (demo mode / optimistic XP)
  const mergedScouts = useMemo<Scout[]>(() => {
    const others = game.scouts.filter(
      (s) => s.id !== me.id && s.handle.toLowerCase() !== me.handle.toLowerCase(),
    );
    return [...others, me];
  }, [game.scouts, me]);

  const photos = useMemo(() => buildPhotoLog(game.snaps, game.allGems), [game.allGems, game.snaps]);

  const weeklyRows = useMemo(
    () => computeWeeklyExplorers(mergedScouts, boardCity, new Date(now)),
    [boardCity, mergedScouts, now],
  );
  const trailblazerRows = useMemo(
    () => computeTrailblazers(game.allTrailsAllCities, mergedScouts, boardCity),
    [boardCity, game.allTrailsAllCities, mergedScouts],
  );
  const deepestCutRows = useMemo(
    () => computeDeepestCut(photos, mergedScouts, boardCity),
    [boardCity, mergedScouts, photos],
  );
  const districtRows = useMemo(
    () => computeNeighborhoodScouts(CITIES[districtCity].districts, photos, mergedScouts, districtCity),
    [districtCity, mergedScouts, photos],
  );

  const myRank = (() => {
    if (tab === 'weekly') {
      const i = weeklyRows.findIndex((r) => r.scout.id === me.id);
      return i >= 0 ? { rank: i + 1, of: weeklyRows.length } : null;
    }
    if (tab === 'trailblazers') {
      const i = trailblazerRows.findIndex((r) => isMe(r.scoutId, r.handle));
      return i >= 0 ? { rank: i + 1, of: trailblazerRows.length } : null;
    }
    if (tab === 'deepest_cut') {
      const qualified = deepestCutRows.filter((r) => r.qualified);
      const i = qualified.findIndex((r) => isMe(r.scoutId, r.handle));
      return i >= 0 ? { rank: i + 1, of: qualified.length } : null;
    }
    return null;
  })();

  const cityLabel = boardCity === 'all' ? 'All cities' : boardCity;
  const liveDot =
    game.connectionStatus === 'connected'
      ? 'var(--nook-moss)'
      : game.connectionStatus === 'unconfigured'
        ? 'var(--nook-muted)'
        : 'var(--nook-amber)';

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
              <h2 className="text-base font-extrabold tracking-tight">City Leaderboards</h2>
              <p className="text-xs text-[var(--nook-muted)]">
                Trip-friendly splits — tourists can win #1
              </p>
            </div>
          </div>
          <span className="nook-pill inline-flex items-center gap-1.5 bg-[var(--nook-surface-alt)] px-2.5 py-0.5 text-[10px] font-extrabold">
            <span
              className="inline-block h-2 w-2 rounded-full border border-[var(--nook-border)]"
              style={{ backgroundColor: liveDot }}
            />
            {game.connectionStatus === 'unconfigured' ? 'Demo' : 'Live'}
          </span>
        </div>

        {/* City filter */}
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Leaderboard city">
          {(['all', ...CITY_NAMES] as BoardCity[]).map((c) => {
            const active = boardCity === c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={active}
                onClick={() => setBoardCity(c)}
                className="nook-pill px-2.5 py-1 text-[11px] font-extrabold"
                style={{
                  backgroundColor: active ? 'var(--nook-ink)' : 'var(--nook-surface-alt)',
                  color: active ? 'var(--nook-bg)' : 'var(--nook-ink)',
                }}
              >
                {c === 'all' ? 'All cities' : c}
                {c === game.city ? ' ·' : ''}
              </button>
            );
          })}
        </div>

        {/* 4 Split Tabs */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {LEADERBOARD_TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(item.id)}
                className="nook-pill px-3 py-1.5 text-xs font-extrabold"
                style={{
                  backgroundColor: active ? 'var(--nook-accent)' : 'var(--nook-surface-alt)',
                  color: active ? 'var(--nook-accent-ink)' : 'var(--nook-ink)',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {myRank && (
          <p className="font-mono-tabular mt-2.5 text-[11px] font-bold text-[var(--nook-muted)]">
            You&apos;re <span className="text-[var(--nook-ink)]">#{myRank.rank}</span> of{' '}
            {myRank.of} · {cityLabel}
          </p>
        )}
      </section>

      {tab === 'weekly' && (
        <section className="nook-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold tracking-tight">This Week&apos;s Explorers</h3>
            <span
              className="nook-pill font-mono-tabular inline-flex items-center gap-1 bg-[var(--nook-surface-alt)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--nook-muted)]"
              title="Weekly XP resets every Monday 00:00 UTC"
            >
              <span>Resets Monday</span>
              <span aria-hidden="true">·</span>
              <span>{formatResetIn(now)}</span>
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {weeklyRows.length === 0 ? (
              <EmptyBoard>No scouts exploring {cityLabel} this week yet.</EmptyBoard>
            ) : (
              weeklyRows.map(({ scout, weeklyXp }, index) => (
                <BoardRow
                  key={scout.id}
                  rank={index + 1}
                  emoji={scout.avatar_emoji}
                  handle={scout.handle}
                  isYou={scout.id === me.id}
                  sub={`${scout.city}${scout.status_flare ? ` · ${scout.status_flare}` : ''}`}
                  value={`${weeklyXp.toLocaleString()} XP`}
                  valueSub={`${scout.xp_total.toLocaleString()} total`}
                />
              ))
            )}
          </div>
        </section>
      )}

      {tab === 'trailblazers' && (
        <section className="nook-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold tracking-tight">Top Trailblazers</h3>
            <span className="font-mono-tabular text-[10px] font-bold text-[var(--nook-muted)]">
              Runs ×{TRAILBLAZER_COMPLETION_POINTS} + Upvotes ×{TRAILBLAZER_UPVOTE_POINTS}
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {trailblazerRows.length === 0 ? (
              <EmptyBoard>
                No mystery trails authored in {cityLabel} yet — build one from the Trails tab.
              </EmptyBoard>
            ) : (
              trailblazerRows.map((row, index) => (
                <BoardRow
                  key={row.key}
                  rank={index + 1}
                  emoji={row.avatarEmoji}
                  handle={row.handle}
                  isYou={isMe(row.scoutId, row.handle)}
                  sub={`${row.trails} trail${row.trails === 1 ? '' : 's'} · ${row.completions} run${row.completions === 1 ? '' : 's'} · ${row.upvotes} upvote${row.upvotes === 1 ? '' : 's'}`}
                  value={<span className="text-[var(--nook-moss)]">{row.score.toLocaleString()} PTS</span>}
                />
              ))
            )}
          </div>
        </section>
      )}

      {tab === 'deepest_cut' && (
        <section className="nook-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold tracking-tight">Deepest Cut</h3>
            <span className="text-[10px] font-bold text-[var(--nook-muted)]">Quality over spam</span>
          </div>
          <p className="font-mono-tabular mt-1 text-[10px] text-[var(--nook-muted)]">
            Avg off-path multiplier per photo · min {DEEPEST_CUT_MIN_PHOTOS} photos to rank
          </p>
          <div className="mt-3 space-y-2">
            {deepestCutRows.length === 0 ? (
              <EmptyBoard>No photos logged in {cityLabel} yet.</EmptyBoard>
            ) : (
              (() => {
                let rank = 0;
                return deepestCutRows.map((row) => {
                  if (row.qualified) rank += 1;
                  const missing = DEEPEST_CUT_MIN_PHOTOS - row.photos;
                  return (
                    <BoardRow
                      key={row.key}
                      rank={row.qualified ? rank : null}
                      emoji={row.avatarEmoji}
                      handle={row.handle}
                      isYou={isMe(row.scoutId, row.handle)}
                      muted={!row.qualified}
                      sub={
                        row.qualified
                          ? `${row.photos} photo${row.photos === 1 ? '' : 's'}`
                          : `${row.photos} photo · ${missing} more to rank`
                      }
                      value={`${row.avgOffPath.toFixed(1)}x`}
                      valueSub="off-path"
                    />
                  );
                });
              })()
            )}
          </div>
        </section>
      )}

      {tab === 'districts' && (
        <section className="nook-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold tracking-tight">Neighborhood Scouts</h3>
            <span className="text-[10px] font-bold text-[var(--nook-muted)]">
              {districtCity} districts
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {districtRows.map((row) => {
              const isYou = row.topScout ? isMe(row.topScout.scoutId, row.topScout.handle) : false;
              return (
                <div
                  key={row.district}
                  className="rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-3 py-2.5"
                  style={isYou ? highlightStyle : undefined}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-extrabold">{row.district}</span>
                      {isYou && <YouBadge />}
                    </div>
                    <span className="font-mono-tabular shrink-0 text-[11px] font-bold text-[var(--nook-muted)]">
                      {row.gems} gem{row.gems === 1 ? '' : 's'} · {row.photos} photo
                      {row.photos === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--nook-muted)]">
                      Top scout:{' '}
                      <span className="text-[var(--nook-ink)]">
                        {row.topScout
                          ? `${row.topScout.avatarEmoji} ${row.topScout.handle} · ${row.topScout.xp.toLocaleString()} XP`
                          : 'Unclaimed'}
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
