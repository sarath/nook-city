import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import { computeHotColdMetrics, formatRelativeTime } from '../../lib/nookUtils';
import {
  DETOUR_VOTE_ROYALTY_XP,
  arrowRotationDeg,
  canVoteOnGem,
  computeCrowdMeter,
  gemSnapValue,
  getRecentSnappers,
  resolveGemPhoto,
  stepToward,
  type GemVoteBlockReason,
} from '../../lib/gems';
import type { Gem, SnapMode } from '../../types/nook';
import { NookIcon } from '../icons/NookIcons';
import { CategoryChip, GemPhotoFrame, RarityBadge } from './NookPrimitives';

interface GemDetailSheetProps {
  gem: Gem;
  game: UseNookGameResult;
  onClose: () => void;
}

const HUNT_STEP_METERS = 40;
const ARRIVED_METERS = 45;

const MODE_LABEL: Record<SnapMode, string> = {
  discovery: 'found it',
  angle_match: 'angle match',
  remix: 'remix',
};

function voteBlockedLabel(reason: GemVoteBlockReason | 'error' | undefined): string | null {
  switch (reason) {
    case 'already_voted':
      return 'You already vouched for this spot';
    case 'own_gem':
      return "It's your find — votes from others pay you royalties";
    case 'syncing':
      return 'Still syncing your scout profile — try again in a sec';
    case 'not_found':
      return 'This spot is no longer on the map';
    case 'error':
      return 'Could not record your vote. Try again.';
    default:
      return null;
  }
}

export function GemDetailSheet({ gem, game, onClose }: GemDetailSheetProps) {
  const hotCold = computeHotColdMetrics(game.playerCoords, gem);
  const crowd = computeCrowdMeter(gem, game.recentGemSnaps);
  const snappers = useMemo(
    () => getRecentSnappers(gem, game.recentGemSnaps, 6),
    [gem, game.recentGemSnaps],
  );
  const photoUrl = resolveGemPhoto(gem, game.recentGemSnaps);
  const nextSnapXp = gemSnapValue(gem);
  const voteCheck = canVoteOnGem(gem, game.scout.id, game.votedGemIds);
  const isHunting = game.huntGemId === gem.id;
  const arrived = hotCold.distanceMeters <= ARRIVED_METERS;

  const [voteBusy, setVoteBusy] = useState(false);
  const [voteNote, setVoteNote] = useState<string | null>(null);
  const [votePulse, setVotePulse] = useState(false);

  // Flash when the gem graduates while the sheet is open (pushed via Realtime).
  const prevStatusRef = useRef({ id: gem.id, status: gem.status });
  const [justGraduated, setJustGraduated] = useState(false);
  useEffect(() => {
    const prev = prevStatusRef.current;
    if (prev.id !== gem.id) {
      setJustGraduated(false);
      setVoteNote(null);
    } else if (prev.status !== gem.status && gem.status === 'found_out') {
      setJustGraduated(true);
    }
    prevStatusRef.current = { id: gem.id, status: gem.status };
  }, [gem.id, gem.status]);

  // Pulse the counter when votes change (own or someone else's, via Realtime).
  const prevVotesRef = useRef({ id: gem.id, votes: gem.detour_votes });
  useEffect(() => {
    const prev = prevVotesRef.current;
    prevVotesRef.current = { id: gem.id, votes: gem.detour_votes };
    if (prev.id === gem.id && prev.votes !== gem.detour_votes) {
      setVotePulse(true);
      const t = window.setTimeout(() => setVotePulse(false), 650);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [gem.id, gem.detour_votes]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const scoutByHandle = useMemo(() => {
    const map = new Map<string, { emoji: string; color: string }>();
    for (const s of game.scouts) map.set(s.handle, { emoji: s.avatar_emoji, color: s.accent_color });
    map.set(game.scout.handle, { emoji: game.scout.avatar_emoji, color: game.scout.accent_color });
    return map;
  }, [game.scout, game.scouts]);

  const handleVote = async () => {
    if (!voteCheck.allowed || voteBusy) {
      setVoteNote(voteBlockedLabel(voteCheck.reason));
      return;
    }
    setVoteBusy(true);
    try {
      const res = await game.voteGemDetour(gem.id);
      if (res.ok) {
        setVoteNote(
          gem.scout_id
            ? `+${res.royaltyXp ?? DETOUR_VOTE_ROYALTY_XP} royalty XP sent to ${gem.scout_handle}`
            : 'Vote counted — thanks for vouching!',
        );
      } else {
        setVoteNote(voteBlockedLabel(res.reason));
      }
    } finally {
      setVoteBusy(false);
    }
  };

  const handleLaunch = (mode: SnapMode) => {
    game.launchSnapForGem(gem, mode);
    onClose();
  };

  const handleToggleHunt = () => {
    game.setHuntGemId(isHunting ? null : gem.id);
  };

  const handleStepToward = () => {
    game.movePlayerTo(stepToward(game.playerCoords, gem, HUNT_STEP_METERS));
  };

  const hasVoted = voteCheck.reason === 'already_voted';
  const isOwnGem = voteCheck.reason === 'own_gem';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gem-detail-title"
      onClick={onClose}
    >
      <div
        className="nook-card max-h-[90vh] w-full max-w-md overflow-y-auto rounded-b-none p-4 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryChip category={gem.category} />
            {gem.is_first_discovery && (
              <span className="font-mono-tabular inline-flex items-center gap-1 rounded-full border border-[var(--nook-border)] bg-[var(--nook-moss)] px-2 py-0.5 text-[10px] font-bold text-[var(--nook-accent-ink)]">
                <NookIcon name="first-find" size={11} />
                FIRST FIND
              </span>
            )}
            {crowd.isFoundOut && (
              <span
                className={`font-mono-tabular inline-flex items-center gap-1 rounded-full border border-[var(--nook-border)] bg-[var(--nook-trap-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--nook-trap-ink)] ${
                  justGraduated ? 'animate-pulse' : ''
                }`}
              >
                FOUND OUT
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close spot details"
            className="nook-pill flex h-8 w-8 items-center justify-center bg-[var(--nook-surface-alt)] text-[var(--nook-ink)]"
          >
            <X size={16} />
          </button>
        </div>

        <GemPhotoFrame gem={{ ...gem, photo_url: photoUrl }} heightClass="h-44" />

        {justGraduated && (
          <p
            role="status"
            className="mt-2 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-trap-bg)] px-3 py-1.5 text-xs font-bold text-[var(--nook-trap-ink)]"
          >
            Just graduated! This spot got too popular and is now Found Out.
          </p>
        )}

        <div className="mt-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2
              id="gem-detail-title"
              className="text-lg leading-tight font-extrabold tracking-tight text-[var(--nook-ink)]"
            >
              {gem.title}
            </h2>
            <p className="mt-0.5 text-xs font-semibold text-[var(--nook-muted)]">
              {gem.district} · {gem.city} · spotted by{' '}
              <span className="font-bold text-[var(--nook-ink)]">{gem.scout_handle}</span> ·{' '}
              <span className="font-mono-tabular">{formatRelativeTime(gem.created_at)}</span>
            </p>
          </div>
        </div>

        {/* Hot & Cold distance + navigate */}
        <div className="mt-3 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--nook-ink)]">
              <span
                aria-hidden="true"
                className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface)] text-[13px] transition-transform duration-300"
                style={{ transform: `rotate(${arrowRotationDeg(game.playerCoords, gem)}deg)` }}
              >
                ↑
              </span>
              <span className="font-mono-tabular" data-testid="gem-distance">
                {hotCold.distanceMeters}m {hotCold.cardinal}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-16 overflow-hidden rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface)]">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${hotCold.warmthPct}%`,
                    backgroundColor:
                      hotCold.warmthPct >= 75
                        ? 'var(--nook-accent)'
                        : hotCold.warmthPct >= 45
                          ? 'var(--nook-amber)'
                          : 'var(--nook-moss)',
                  }}
                />
              </div>
              <span className="font-mono-tabular text-[10px] font-extrabold tracking-wider text-[var(--nook-accent)]">
                {hotCold.zoneLabel}
              </span>
            </div>
          </div>

          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={handleToggleHunt}
              aria-pressed={isHunting}
              className={`nook-pill font-mono-tabular inline-flex flex-1 items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-extrabold ${
                isHunting
                  ? 'bg-[var(--nook-accent)] text-[var(--nook-accent-ink)]'
                  : 'bg-[var(--nook-surface)] text-[var(--nook-ink)]'
              }`}
            >
              <NookIcon name="compass" size={13} />
              <span>{isHunting ? 'Stop Hot & Cold' : 'Navigate · Hot & Cold'}</span>
            </button>
            {isHunting && !arrived && !game.gpsEnabled && (
              <button
                type="button"
                onClick={handleStepToward}
                className="nook-pill font-mono-tabular inline-flex items-center justify-center gap-1 bg-[var(--nook-surface)] px-2.5 py-1.5 text-[11px] font-extrabold text-[var(--nook-ink)]"
              >
                Walk {HUNT_STEP_METERS}m →
              </button>
            )}
          </div>
          {isHunting && (
            <p className="mt-1.5 text-[11px] leading-snug text-[var(--nook-muted)]">
              {arrived
                ? "You're here! Line up the Angle Match to claim it."
                : game.gpsEnabled
                  ? 'Follow the arrow — warmth updates as your GPS moves.'
                  : 'Follow the arrow — tap the map or walk to get warmer.'}
            </p>
          )}
        </div>

        {gem.caption && (
          <p className="mt-3 rounded-xl border border-[var(--nook-border)] bg-[var(--nook-surface-alt)]/60 px-3 py-2 text-sm leading-snug text-[var(--nook-ink)]">
            “{gem.caption}”
          </p>
        )}

        {gem.vibe_tags.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {gem.vibe_tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--nook-ink)]"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Stats */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            { label: 'snaps', value: gem.snap_count, testId: 'gem-snap-count' },
            { label: 'this week', value: crowd.weeklySnaps, testId: 'gem-weekly-snaps' },
            { label: 'detour votes', value: gem.detour_votes, testId: 'gem-detour-votes' },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface)] px-2 py-1.5"
            >
              <div
                data-testid={s.testId}
                className={`font-mono-tabular text-base font-extrabold text-[var(--nook-ink)] ${
                  s.testId === 'gem-detour-votes' && votePulse ? 'animate-pulse' : ''
                }`}
              >
                {s.value}
              </div>
              <div className="text-[10px] font-bold tracking-wide text-[var(--nook-muted)] uppercase">
                {s.label}
              </div>
            </div>
          ))}
        </div>

        {/* Rarity & XP breakdown + crowd meter */}
        <div className="mt-3 space-y-2.5 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <RarityBadge tier={gem.rarity_tier} />
            <div className="font-mono-tabular flex items-center gap-1.5 text-xs font-bold text-[var(--nook-ink)]">
              <span>{gem.base_points}</span>
              <span className="text-[var(--nook-muted)]">×{gem.multiplier}</span>
              {gem.bonus_points > 0 && (
                <span className="text-[var(--nook-moss)]">+{gem.bonus_points}</span>
              )}
              <span className="rounded-md bg-[var(--nook-accent)] px-1.5 py-0.5 text-[11px] font-extrabold text-[var(--nook-accent-ink)]">
                {gem.total_xp} XP
              </span>
            </div>
          </div>
          <p className="text-[11px] font-semibold text-[var(--nook-muted)]">
            Next snap here pays{' '}
            <span className="font-mono-tabular font-extrabold text-[var(--nook-ink)]">
              ~{nextSnapXp} XP
            </span>{' '}
            base{crowd.isFoundOut ? ' (Found Out rate)' : ' + style bonuses'}.
          </p>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-bold">
              <span className="text-[var(--nook-ink)]">
                {crowd.isFoundOut ? 'Found Out · Crowd Graduated' : 'Crowd Meter · last 7 days'}
              </span>
              <span className="font-mono-tabular text-[var(--nook-muted)]" data-testid="gem-crowd-count">
                {crowd.weeklySnaps} / {crowd.threshold} snaps
              </span>
            </div>
            <div
              className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface)]"
              role="meter"
              aria-label="Crowd meter"
              aria-valuemin={0}
              aria-valuemax={crowd.threshold}
              aria-valuenow={Math.min(crowd.weeklySnaps, crowd.threshold)}
            >
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${crowd.pct}%`,
                  backgroundColor: crowd.isFoundOut
                    ? 'var(--nook-trap-ink)'
                    : crowd.level === 'crowded'
                      ? 'var(--nook-accent)'
                      : crowd.level === 'buzzing'
                        ? 'var(--nook-amber)'
                        : 'var(--nook-moss)',
                }}
              />
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[var(--nook-muted)]">
              {crowd.isFoundOut
                ? 'This spot got popular, so it graduated to Found Out and now pays tourist-trap points. Go find the next quiet corner!'
                : `${crowd.remaining} more snap${crowd.remaining === 1 ? '' : 's'} this week and it graduates to Found Out — its points drop so scouts keep hunting fresh corners.`}
            </p>
          </div>
        </div>

        {/* Recent snappers */}
        <div className="mt-3">
          <h3 className="font-mono-tabular mb-1.5 text-[11px] font-extrabold tracking-wider text-[var(--nook-muted)] uppercase">
            Recent snappers
          </h3>
          <ul className="space-y-1.5" data-testid="gem-recent-snappers">
            {snappers.map((s) => {
              const meta = scoutByHandle.get(s.handle);
              return (
                <li
                  key={s.handle}
                  className="flex items-center gap-2 rounded-xl border border-[var(--nook-border)] bg-[var(--nook-surface)] px-2 py-1.5"
                >
                  {s.photoUrl ? (
                    <img
                      src={s.photoUrl}
                      alt=""
                      className="h-7 w-7 shrink-0 rounded-lg border border-[var(--nook-border)] object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--nook-border)] text-sm"
                      style={{ backgroundColor: meta?.color ?? 'var(--nook-surface-alt)' }}
                    >
                      {meta?.emoji ?? '🧭'}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-xs font-bold text-[var(--nook-ink)]">
                    {s.handle}
                    {s.handle === game.scout.handle && (
                      <span className="ml-1 text-[var(--nook-muted)]">(you)</span>
                    )}
                  </span>
                  <span className="font-mono-tabular shrink-0 text-[10px] font-bold text-[var(--nook-muted)]">
                    {MODE_LABEL[s.mode]}
                    {s.snaps > 1 ? ` ×${s.snaps}` : ''} · {formatRelativeTime(s.createdAt)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Actions */}
        <div className="mt-4 space-y-2">
          <button
            type="button"
            onClick={() => void handleVote()}
            disabled={voteBusy}
            aria-pressed={hasVoted}
            className={`nook-button font-mono-tabular flex w-full items-center justify-center gap-2 px-3 py-2.5 text-xs font-extrabold disabled:opacity-60 ${
              hasVoted || isOwnGem
                ? 'bg-[var(--nook-surface-alt)] text-[var(--nook-ink)]'
                : 'bg-[var(--nook-moss)] text-[var(--nook-accent-ink)]'
            }`}
          >
            <NookIcon name="detour-up" size={16} />
            <span>
              {hasVoted
                ? `✓ Worth the detour (${gem.detour_votes})`
                : isOwnGem
                  ? `Your find · ${gem.detour_votes} detour votes`
                  : `↑ Worth the detour (${gem.detour_votes})`}
            </span>
          </button>
          {voteNote && (
            <p role="status" className="text-center text-[11px] font-semibold text-[var(--nook-muted)]">
              {voteNote}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleLaunch('angle_match')}
              className="nook-button flex items-center justify-center gap-1.5 bg-[var(--nook-accent)] px-3 py-2.5 text-xs font-extrabold text-[var(--nook-accent-ink)]"
            >
              <NookIcon name="shutter" size={15} />
              <span>Angle Match</span>
            </button>
            <button
              type="button"
              onClick={() => handleLaunch('remix')}
              className="nook-button flex items-center justify-center gap-1.5 bg-[var(--nook-amber)] px-3 py-2.5 text-xs font-extrabold text-[#1C1B18]"
            >
              <NookIcon name="golden-hr" size={15} />
              <span>Remix</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
