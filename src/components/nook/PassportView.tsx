import { useEffect, useMemo, useState } from 'react';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import { CITIES } from '../../lib/cities';
import { formatRelativeTime } from '../../lib/nookUtils';
import {
  buildPhotoLog,
  computePassportStamps,
  effectiveWeeklyXp,
  isPhotoBy,
  PASSPORT_STAMP_TOTAL,
  type PassportPhoto,
} from '../../lib/passport';
import { supabaseConfigInfo } from '../../lib/supabase';
import type { CityName, SnapMode } from '../../types/nook';
import { NookIcon } from '../icons/NookIcons';
import { GemPhotoFrame } from './NookPrimitives';

const AVATAR_EMOJIS = ['🧭', '🦊', '🌿', '📷', '🏮', '🐈', '☕', '⚡'] as const;
const CITY_NAMES = Object.keys(CITIES) as CityName[];

type PolaroidFilter = 'mine' | 'city' | 'graduated';
type BookCity = CityName | 'all';

const MODE_LABEL: Record<SnapMode, string> = {
  discovery: 'Discovery',
  angle_match: 'Angle match',
  remix: 'Remix',
};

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
  const [handleError, setHandleError] = useState<string | null>(null);
  const [polaroidFilter, setPolaroidFilter] = useState<PolaroidFilter>('mine');
  const [pickedBookCity, setPickedBookCity] = useState<BookCity | null>(null);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const bookCity: BookCity = pickedBookCity ?? game.city;

  useEffect(() => {
    setHandleDraft(game.scout.handle);
  }, [game.scout.handle]);

  // Every photo in the game (snaps + discovery photos), then mine
  const allPhotos = useMemo(
    () => buildPhotoLog(game.snaps, game.allGems),
    [game.allGems, game.snaps],
  );
  const myPhotos = useMemo(
    () => allPhotos.filter((p) => isPhotoBy(p, game.scout)),
    [allPhotos, game.scout],
  );

  const completedTrailsCount = useMemo(
    () => Object.values(game.trailRuns).filter((r) => r.completed).length,
    [game.trailRuns],
  );

  const stamps = useMemo(() => computePassportStamps(myPhotos, bookCity), [bookCity, myPhotos]);
  const unlockedCount = stamps.filter((s) => s.unlocked).length;

  const bookPhotos = useMemo(
    () => (bookCity === 'all' ? myPhotos : myPhotos.filter((p) => p.gem.city === bookCity)),
    [bookCity, myPhotos],
  );
  const cityPhotos = useMemo(
    () => (bookCity === 'all' ? allPhotos : allPhotos.filter((p) => p.gem.city === bookCity)),
    [allPhotos, bookCity],
  );
  const graduatedPhotos = useMemo(() => {
    // One card per graduated gem (its discovery photo)
    const seen = new Set<string>();
    return cityPhotos.filter((p) => {
      if (p.gem.status !== 'found_out' || seen.has(p.gemId)) return false;
      seen.add(p.gemId);
      return true;
    });
  }, [cityPhotos]);

  const filteredPolaroids = useMemo<PassportPhoto[]>(() => {
    if (polaroidFilter === 'graduated') return graduatedPhotos;
    if (polaroidFilter === 'city') return cityPhotos;
    return bookPhotos;
  }, [bookPhotos, cityPhotos, graduatedPhotos, polaroidFilter]);

  const myPhotoXp = useMemo(() => bookPhotos.reduce((sum, p) => sum + Math.max(0, p.xp), 0), [bookPhotos]);
  const weeklyXp = effectiveWeeklyXp(game.scout);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = handleDraft.trim();
    if (!trimmed || savingProfile) return;
    setSavingProfile(true);
    setHandleError(null);
    try {
      const res = await game.updateScoutProfile({ handle: trimmed });
      if (!res.ok) {
        setHandleError(res.error ?? 'Could not save handle.');
        return;
      }
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleOpenPhoto = (photo: PassportPhoto) => {
    if (photo.gem.city !== game.city) game.setCity(photo.gem.city);
    game.setSelectedGemId(photo.gemId);
    game.setActiveTab('radar');
  };

  const connMeta = CONNECTION_META[game.connectionStatus];
  const cityChannel = `nook:city:${game.city.toLowerCase().replace(/\s+/g, '-')}`;
  const bookLabel = bookCity === 'all' ? 'every city' : bookCity;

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
                    backgroundColor: selected ? 'var(--nook-amber)' : 'var(--nook-surface-alt)',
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
            onChange={(e) => {
              setHandleDraft(e.target.value);
              setHandleError(null);
            }}
            maxLength={24}
            placeholder="@scout_name"
            aria-invalid={handleError ? true : undefined}
            aria-describedby={handleError ? 'scout-handle-error' : undefined}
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
        {handleError && (
          <p id="scout-handle-error" role="alert" className="mt-1.5 text-[11px] font-bold text-[var(--nook-accent)]">
            {handleError}
          </p>
        )}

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
          {completedTrailsCount > 0 && (
            <span className="nook-pill font-mono-tabular inline-flex items-center gap-1.5 bg-[var(--nook-surface-alt)] px-2.5 py-1 text-[11px] font-bold">
              <NookIcon name="trail" size={13} />
              <span>
                {completedTrailsCount} trail{completedTrailsCount === 1 ? '' : 's'} done
              </span>
            </span>
          )}
        </div>

        {/* 4 Key Tabular Stats */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'TOTAL XP', value: game.scout.xp_total.toLocaleString() },
            { label: 'THIS WEEK', value: weeklyXp.toLocaleString() },
            { label: 'ROYALTIES', value: game.scout.detour_royalties.toLocaleString() },
            { label: 'FOG CLEARED', value: `${game.fogClearedPct}%` },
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
            <h3 className="text-sm font-extrabold tracking-tight">Collectible Sticker Book</h3>
            <p className="text-[11px] text-[var(--nook-muted)]">
              Stamps ink from your real snaps in {bookLabel}
            </p>
          </div>
          <span className="nook-pill font-mono-tabular inline-block bg-[var(--nook-amber)] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1C1B18]">
            {unlockedCount}/{PASSPORT_STAMP_TOTAL}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Passport city">
          {([...CITY_NAMES, 'all'] as BookCity[]).map((c) => {
            const active = bookCity === c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={active}
                onClick={() => setPickedBookCity(c === game.city ? null : c)}
                className="nook-pill px-2.5 py-1 text-[11px] font-extrabold"
                style={{
                  backgroundColor: active ? 'var(--nook-ink)' : 'var(--nook-surface-alt)',
                  color: active ? 'var(--nook-bg)' : 'var(--nook-ink)',
                }}
              >
                {c === 'all' ? 'All cities' : c}
              </button>
            );
          })}
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2">
          {stamps.map((stamp) => (
            <div
              key={stamp.id}
              title={
                stamp.unlocked && stamp.unlockedAt
                  ? `${stamp.label} · first inked ${formatRelativeTime(stamp.unlockedAt)}`
                  : stamp.hint
              }
              aria-label={`${stamp.label}: ${stamp.unlocked ? `unlocked, ${stamp.count} snap${stamp.count === 1 ? '' : 's'}` : `locked — ${stamp.hint}`}`}
              className="relative flex flex-col items-center justify-center rounded-xl px-1.5 py-2.5 text-center transition-all"
              style={
                stamp.unlocked
                  ? {
                      backgroundColor:
                        stamp.id === 'no-traps' ? 'var(--nook-trap-bg)' : 'rgba(255, 90, 54, 0.16)',
                      border:
                        stamp.id === 'no-traps'
                          ? '2px dashed var(--nook-border)'
                          : '2px solid var(--nook-border)',
                      boxShadow: '0 2px 0 var(--nook-shadow)',
                      color: stamp.id === 'no-traps' ? 'var(--nook-trap-ink)' : 'var(--nook-ink)',
                    }
                  : {
                      backgroundColor: 'transparent',
                      border: '1.5px dashed var(--nook-muted)',
                      color: 'var(--nook-muted)',
                      opacity: 0.55,
                    }
              }
            >
              {stamp.unlocked && stamp.count > 1 && (
                <span className="font-mono-tabular absolute right-1 top-1 rounded-full border border-[var(--nook-border)] bg-[var(--nook-amber)] px-1 text-[8px] font-extrabold leading-tight text-[#1C1B18]">
                  ×{stamp.count}
                </span>
              )}
              <NookIcon name={stamp.icon} size={22} />
              <span className="mt-1.5 line-clamp-2 text-[10px] font-extrabold leading-tight">
                {stamp.unlocked ? stamp.label : `${stamp.label.split(' ')[0]} ???`}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Polaroid Collection Grid */}
      <section className="nook-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold tracking-tight">Polaroid Collection</h3>
            <p className="text-[11px] text-[var(--nook-muted)]">
              {bookPhotos.length} snap{bookPhotos.length === 1 ? '' : 's'} ·{' '}
              <span className="font-mono-tabular">{myPhotoXp.toLocaleString()} XP</span> earned in{' '}
              {bookLabel} · tap to open on the radar
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {(
            [
              { id: 'mine', label: `My Snaps (${bookPhotos.length})` },
              { id: 'city', label: `All Photos (${cityPhotos.length})` },
              { id: 'graduated', label: `Found Out (${graduatedPhotos.length})` },
            ] as const
          ).map((tab) => {
            const active = polaroidFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPolaroidFilter(tab.id)}
                className="nook-pill px-3 py-1 text-[11px] font-extrabold"
                style={{
                  backgroundColor: active ? 'var(--nook-accent)' : 'var(--nook-surface-alt)',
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
                ? `No snaps logged in ${bookLabel} yet — open the shutter to claim a first discovery.`
                : polaroidFilter === 'graduated'
                  ? `No spots in ${bookLabel} have graduated to Found Out yet.`
                  : `No photos in ${bookLabel} yet.`}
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
            {filteredPolaroids.slice(0, 60).map((photo) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => handleOpenPhoto(photo)}
                className="nook-card flex flex-col p-2 pb-2.5 text-left transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
              >
                <GemPhotoFrame
                  gem={{ ...photo.gem, photo_url: photo.photoUrl, total_xp: photo.xp }}
                  heightClass="h-28"
                />
                <p className="mt-2 line-clamp-1 text-xs font-extrabold leading-snug text-[var(--nook-ink)]">
                  {photo.gem.title}
                </p>
                <div className="mt-1 flex items-center justify-between gap-1 text-[10px] font-bold text-[var(--nook-muted)]">
                  <span className="truncate">
                    {polaroidFilter === 'mine'
                      ? `${MODE_LABEL[photo.mode]} · ${photo.gem.district}`
                      : `${photo.scoutHandle} · ${photo.gem.district}`}
                  </span>
                  <span className="font-mono-tabular shrink-0">
                    {formatRelativeTime(photo.createdAt)}
                  </span>
                </div>
                {photo.vibeTags.length > 0 && (
                  <p className="mt-1 line-clamp-1 text-[9px] font-bold text-[var(--nook-moss)]">
                    {photo.vibeTags.slice(0, 2).join(' · ')}
                  </p>
                )}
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
