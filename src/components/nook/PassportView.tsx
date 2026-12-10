import { useEffect, useMemo, useState } from 'react';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import { formatRelativeTime } from '../../lib/nookUtils';
import { supabaseConfigInfo } from '../../lib/supabase';
import type { Gem } from '../../types/nook';
import { NookIcon, type NookIconName } from '../icons/NookIcons';
import { GemPhotoFrame } from './NookPrimitives';

const AVATAR_EMOJIS = ['🧭', '🦊', '🌿', '📷', '🏮', '🐈', '☕', '⚡'] as const;

type PolaroidFilter = 'all' | 'mine' | 'graduated';

interface StampDef {
  id: string;
  label: string;
  icon: NookIconName;
  unlocked: boolean;
  hint: string;
}

const CONNECTION_META: Record<
  UseNookGameResult['connectionStatus'],
  { label: string; dotColor: string }
> = {
  connected: { label: 'Live', dotColor: 'var(--nook-moss)' },
  connecting: { label: 'Connecting', dotColor: 'var(--nook-amber)' },
  disconnected: { label: 'Reconnecting', dotColor: 'var(--nook-accent)' },
  unconfigured: { label: 'Demo Mode', dotColor: 'var(--nook-muted)' },
};

export function PassportView({ game }: { game: UseNookGameResult }) {
  const [handleDraft, setHandleDraft] = useState(game.scout.handle);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [polaroidFilter, setPolaroidFilter] = useState<PolaroidFilter>('all');
  const [telemetryOpen, setTelemetryOpen] = useState(false);

  useEffect(() => {
    setHandleDraft(game.scout.handle);
  }, [game.scout.handle]);

  const myAllGems = useMemo(
    () =>
      game.allGems.filter(
        (g) => g.scout_id === game.scout.id || g.scout_handle === game.scout.handle,
      ),
    [game.allGems, game.scout.handle, game.scout.id],
  );

  const completedTrailsCount = useMemo(
    () => Object.values(game.trailRuns).filter((r) => r.completed).length,
    [game.trailRuns],
  );

  const stamps = useMemo<StampDef[]>(() => {
    const categories = new Set(myAllGems.map((g) => g.category));
    return [
      {
        id: 'first-find',
        label: 'First Find',
        icon: 'first-find',
        unlocked: myAllGems.length > 0,
        hint: 'Snap any hidden gem',
      },
      {
        id: 'espresso',
        label: 'Espresso Scout',
        icon: 'espresso',
        unlocked: categories.has('espresso'),
        hint: 'Find an espresso nook',
      },
      {
        id: 'street-cat',
        label: 'Street Cat',
        icon: 'street-cat',
        unlocked: categories.has('street-cat'),
        hint: 'Spot a street cat',
      },
      {
        id: 'alley',
        label: 'Alley Runner',
        icon: 'alley',
        unlocked: categories.has('alley'),
        hint: 'Discover a secret alley',
      },
      {
        id: 'mural',
        label: 'Mural Hunter',
        icon: 'mural',
        unlocked: categories.has('mural'),
        hint: 'Capture a street mural',
      },
      {
        id: 'courtyard',
        label: 'Courtyard Key',
        icon: 'courtyard',
        unlocked: categories.has('courtyard'),
        hint: 'Find a hidden courtyard',
      },
      {
        id: 'bookshop',
        label: 'Bookworm',
        icon: 'bookshop',
        unlocked: categories.has('bookshop'),
        hint: 'Log an indie bookshop',
      },
      {
        id: 'rooftop',
        label: 'Skyline',
        icon: 'rooftop',
        unlocked: categories.has('rooftop'),
        hint: 'Snap a quiet overlook',
      },
      {
        id: 'noodles',
        label: 'Night Noodles',
        icon: 'noodles',
        unlocked: categories.has('noodles'),
        hint: 'Find late-night broth',
      },
      {
        id: 'crossed-paths',
        label: 'Crossed Paths',
        icon: 'crossed',
        unlocked: game.scout.crossed_paths_count > 0,
        hint: 'Cross paths with a scout',
      },
      {
        id: 'fog-breaker',
        label: 'Fog Breaker',
        icon: 'fog-clear',
        unlocked: game.fogClearedPct >= 25,
        hint: 'Clear 25% of city fog',
      },
      {
        id: 'no-traps',
        label: 'No Tourist Traps',
        icon: 'no-traps',
        unlocked: game.scout.xp_total >= 200,
        hint: 'Earn 200+ total XP',
      },
    ];
  }, [game.fogClearedPct, game.scout.crossed_paths_count, game.scout.xp_total, myAllGems]);

  const unlockedCount = useMemo(
    () => stamps.filter((s) => s.unlocked).length,
    [stamps],
  );

  const cityMySnaps = useMemo(
    () =>
      game.gems.filter(
        (g) => g.scout_id === game.scout.id || g.scout_handle === game.scout.handle,
      ),
    [game.gems, game.scout.handle, game.scout.id],
  );

  const cityGraduated = useMemo(
    () => game.gems.filter((g) => g.status === 'found_out'),
    [game.gems],
  );

  const filteredPolaroids = useMemo<Gem[]>(() => {
    if (polaroidFilter === 'mine') return cityMySnaps;
    if (polaroidFilter === 'graduated') return cityGraduated;
    return game.gems;
  }, [cityGraduated, cityMySnaps, game.gems, polaroidFilter]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = handleDraft.trim();
    if (!trimmed || savingProfile) return;
    setSavingProfile(true);
    try {
      await game.updateScoutProfile({ handle: trimmed });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleOpenGem = (gem: Gem) => {
    game.setSelectedGemId(gem.id);
    game.setActiveTab('radar');
  };

  const connMeta = CONNECTION_META[game.connectionStatus];
  const cityChannel = `nook:city:${game.city.toLowerCase().replace(/\s+/g, '-')}`;

  return (
    <div className="space-y-4 pb-6">
      {/* Scout Passport Card */}
      <section className="nook-card p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)]">
              <NookIcon name="passport" size={18} />
            </span>
            <div>
              <p className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[var(--nook-muted)]">
                Scout Passport
              </p>
              <h2 className="text-base font-extrabold leading-tight">
                {game.scout.avatar_emoji} {game.scout.handle}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {game.scout.ghost_mode && (
              <span className="nook-pill inline-flex items-center gap-1 bg-[var(--nook-surface-alt)] px-2 py-0.5 text-[10px] font-bold">
                <NookIcon name="ghost" size={12} />
                Ghost
              </span>
            )}
            <span className="nook-pill bg-[var(--nook-surface-alt)] px-2.5 py-0.5 text-[10px] font-extrabold">
              {game.city}
            </span>
          </div>
        </div>

        {/* Avatar Emoji Picker */}
        <div className="mt-3.5">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--nook-muted)]">
            Scout Stamp Avatar
          </p>
          <div className="grid grid-cols-8 gap-1.5">
            {AVATAR_EMOJIS.map((emoji) => {
              const selected = game.scout.avatar_emoji === emoji;
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => void game.updateScoutProfile({ avatarEmoji: emoji })}
                  aria-label={`Select avatar ${emoji}`}
                  aria-pressed={selected}
                  className="nook-pill flex h-9 items-center justify-center text-base transition-transform"
                  style={{
                    backgroundColor: selected
                      ? 'var(--nook-amber)'
                      : 'var(--nook-surface-alt)',
                    transform: selected ? 'translateY(-1px)' : undefined,
                  }}
                >
                  {emoji}
                </button>
              );
            })}
          </div>
        </div>

        {/* Inline Handle Editor */}
        <form onSubmit={handleSaveProfile} className="mt-3 flex items-center gap-2">
          <label htmlFor="scout-handle-input" className="sr-only">
            Scout handle
          </label>
          <input
            id="scout-handle-input"
            type="text"
            value={handleDraft}
            onChange={(e) => setHandleDraft(e.target.value)}
            maxLength={24}
            placeholder="@scout_name"
            className="font-mono-tabular min-w-0 flex-1 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-3 py-1.5 text-sm font-bold text-[var(--nook-ink)] outline-none focus:border-[var(--nook-accent)]"
          />
          <button
            type="submit"
            disabled={savingProfile || !handleDraft.trim()}
            className="nook-button shrink-0 px-3.5 py-1.5 text-xs font-extrabold disabled:opacity-50"
            style={{
              backgroundColor: savedNotice ? 'var(--nook-moss)' : 'var(--nook-accent)',
              color: 'var(--nook-accent-ink)',
            }}
          >
            {savingProfile ? 'Saving...' : savedNotice ? 'Saved!' : 'Save'}
          </button>
        </form>

        {/* Status Flare + Crossed Paths */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="nook-pill inline-flex items-center gap-1.5 bg-[var(--nook-surface-alt)] px-2.5 py-1 text-[11px] font-bold">
            <NookIcon name="flare" size={13} />
            <span>{game.scout.status_flare ?? 'No status flare set'}</span>
          </span>
          <span className="nook-pill font-mono-tabular inline-flex items-center gap-1.5 bg-[var(--nook-surface-alt)] px-2.5 py-1 text-[11px] font-bold">
            <NookIcon name="crossed" size={13} />
            <span>{game.scout.crossed_paths_count} Crossed Paths</span>
          </span>
        </div>

        {/* 4 Key Tabular Stats */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'TOTAL XP', value: game.scout.xp_total.toLocaleString() },
            { label: 'WEEKLY XP', value: game.scout.xp_weekly.toLocaleString() },
            { label: 'ROYALTIES', value: game.scout.detour_royalties.toLocaleString() },
            { label: 'FOG CLEARED %', value: `${game.fogClearedPct}%` },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-2.5 py-2"
            >
              <p className="text-[9px] font-extrabold uppercase tracking-wider text-[var(--nook-muted)]">
                {stat.label}
              </p>
              <p className="font-mono-tabular mt-0.5 text-base font-extrabold text-[var(--nook-ink)]">
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Collectible Sticker Book (12 Stamps) */}
      <section className="nook-card p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold tracking-tight">
              Collectible Sticker Book
            </h3>
            <p className="text-[11px] text-[var(--nook-muted)]">
              Snap hidden categories &amp; clear fog to ink all 12 stamps
            </p>
          </div>
          <div className="text-right">
            <span className="nook-pill font-mono-tabular inline-block bg-[var(--nook-amber)] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1C1B18]">
              {unlockedCount}/12
            </span>
            {completedTrailsCount > 0 && (
              <p className="font-mono-tabular mt-1 text-[10px] font-bold text-[var(--nook-muted)]">
                {completedTrailsCount} trail{completedTrailsCount === 1 ? '' : 's'} done
              </p>
            )}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2">
          {stamps.map((stamp) => (
            <div
              key={stamp.id}
              title={stamp.hint}
              className="flex flex-col items-center justify-center rounded-xl px-1.5 py-2.5 text-center transition-all"
              style={
                stamp.unlocked
                  ? {
                      backgroundColor: 'rgba(255, 90, 54, 0.16)',
                      border: '2px solid var(--nook-border)',
                      boxShadow: '0 2px 0 var(--nook-shadow)',
                      color: 'var(--nook-ink)',
                    }
                  : {
                      backgroundColor: 'transparent',
                      border: '1.5px dashed var(--nook-muted)',
                      color: 'var(--nook-muted)',
                      opacity: 0.55,
                    }
              }
            >
              <NookIcon name={stamp.icon} size={22} />
              <span className="mt-1.5 line-clamp-2 text-[10px] font-extrabold leading-tight">
                {stamp.label}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Polaroid Collection Grid */}
      <section className="nook-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold tracking-tight">
              Polaroid Collection
            </h3>
            <p className="text-[11px] text-[var(--nook-muted)]">
              Tap any card to locate it on the {game.city} radar
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `All City (${game.gems.length})` },
              { id: 'mine', label: `My Snaps (${cityMySnaps.length})` },
              {
                id: 'graduated',
                label: `Graduated (Found Out) (${cityGraduated.length})`,
              },
            ] as const
          ).map((tab) => {
            const active = polaroidFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPolaroidFilter(tab.id)}
                className="nook-pill px-3 py-1 text-[11px] font-extrabold"
                style={{
                  backgroundColor: active
                    ? 'var(--nook-accent)'
                    : 'var(--nook-surface-alt)',
                  color: active ? 'var(--nook-accent-ink)' : 'var(--nook-ink)',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {filteredPolaroids.length === 0 ? (
          <div className="mt-3 rounded-xl border-2 border-dashed border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-4 py-6 text-center">
            <p className="text-xs font-bold text-[var(--nook-muted)]">
              {polaroidFilter === 'mine'
                ? `No snaps logged in ${game.city} yet — open the shutter to claim a first discovery.`
                : polaroidFilter === 'graduated'
                  ? `No spots in ${game.city} have graduated to Found Out yet.`
                  : `No gems found in ${game.city} yet.`}
            </p>
            {polaroidFilter === 'mine' && (
              <button
                type="button"
                onClick={() => game.setActiveTab('camera')}
                className="nook-button mt-3 inline-flex items-center gap-1.5 bg-[var(--nook-accent)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--nook-accent-ink)]"
              >
                <NookIcon name="shutter" size={14} />
                Open Shutter
              </button>
            )}
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-3">
            {filteredPolaroids.map((gem) => (
              <button
                key={gem.id}
                type="button"
                onClick={() => handleOpenGem(gem)}
                className="nook-card flex flex-col p-2 pb-2.5 text-left transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
              >
                <GemPhotoFrame gem={gem} heightClass="h-28" />
                <p className="mt-2 line-clamp-1 text-xs font-extrabold leading-snug text-[var(--nook-ink)]">
                  {gem.title}
                </p>
                <div className="mt-1 flex items-center justify-between gap-1 text-[10px] font-bold text-[var(--nook-muted)]">
                  <span className="truncate">{gem.district}</span>
                  <span className="font-mono-tabular inline-flex shrink-0 items-center gap-0.5 text-[var(--nook-moss)]">
                    <NookIcon name="detour-up" size={11} />
                    {gem.detour_votes}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Collapsible Live Wiring & Telemetry Drawer */}
      <section className="nook-card overflow-hidden">
        <button
          type="button"
          onClick={() => setTelemetryOpen((prev) => !prev)}
          aria-expanded={telemetryOpen}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
        >
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full border border-[var(--nook-border)]"
              style={{ backgroundColor: connMeta.dotColor }}
            />
            <span className="text-xs font-extrabold tracking-tight">
              Live Wiring &amp; Telemetry
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-2 py-0.5 text-[10px] font-bold">
              {connMeta.label}
            </span>
            <span className="font-mono-tabular text-xs font-extrabold text-[var(--nook-muted)]">
              {telemetryOpen ? '▲' : '▼'}
            </span>
          </div>
        </button>

        {telemetryOpen && (
          <div className="border-t-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-4 py-3 text-xs">
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--nook-border)] bg-[var(--nook-surface)] px-3 py-2">
                <dt className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--nook-muted)]">
                  Connection State
                </dt>
                <dd className="font-mono-tabular mt-0.5 font-bold">
                  {game.connectionStatus}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--nook-border)] bg-[var(--nook-surface)] px-3 py-2">
                <dt className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--nook-muted)]">
                  Supabase Host
                </dt>
                <dd className="font-mono-tabular mt-0.5 truncate font-bold">
                  {supabaseConfigInfo.maskedHost ?? 'unconfigured (local demo)'}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--nook-border)] bg-[var(--nook-surface)] px-3 py-2">
                <dt className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--nook-muted)]">
                  Last Realtime Event
                </dt>
                <dd className="font-mono-tabular mt-0.5 font-bold">
                  {game.lastEventAt ? formatRelativeTime(game.lastEventAt) : 'None yet'}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--nook-border)] bg-[var(--nook-surface)] px-3 py-2">
                <dt className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--nook-muted)]">
                  Active City Channel
                </dt>
                <dd className="font-mono-tabular mt-0.5 truncate font-bold">
                  {cityChannel}
                </dd>
              </div>
            </dl>

            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="font-mono-tabular text-[10px] text-[var(--nook-muted)]">
                {game.allGems.length} gems · {game.scouts.length} scouts loaded
              </span>
              <button
                type="button"
                onClick={() => void game.refresh()}
                disabled={game.loading}
                className="nook-button bg-[var(--nook-accent)] px-3 py-1.5 text-xs font-extrabold text-[var(--nook-accent-ink)] disabled:opacity-50"
              >
                {game.loading ? 'Syncing...' : 'Sync Now'}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
