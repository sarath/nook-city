import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import { computeHotColdMetrics, formatRelativeTime } from '../../lib/nookUtils';
import type { Gem } from '../../types/nook';
import { NookIcon } from '../icons/NookIcons';
import { CategoryChip, GemPhotoFrame, RarityBadge } from './NookPrimitives';

interface GemDetailSheetProps {
  gem: Gem;
  game: UseNookGameResult;
  onClose: () => void;
}

const GRADUATION_TARGET = 10;

export function GemDetailSheet({ gem, game, onClose }: GemDetailSheetProps) {
  const hotCold = computeHotColdMetrics(game.playerCoords, gem);
  const graduationPct = Math.min(100, Math.round((gem.snap_count / GRADUATION_TARGET) * 100));
  const isFoundOut = gem.status === 'found_out' || gem.snap_count >= GRADUATION_TARGET;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleOpenCamera = () => {
    game.setSnapTargetGem(gem);
    game.setActiveTab('camera');
    onClose();
  };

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
          <div className="flex items-center gap-2">
            <CategoryChip category={gem.category} />
            {gem.is_first_discovery && (
              <span className="font-mono-tabular inline-flex items-center gap-1 rounded-full border border-[var(--nook-border)] bg-[var(--nook-moss)] px-2 py-0.5 text-[10px] font-bold text-[var(--nook-accent-ink)]">
                <NookIcon name="first-find" size={11} />
                FIRST FIND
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

        <GemPhotoFrame gem={gem} heightClass="h-44" />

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

        {/* Hot & Cold distance pill */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="nook-pill flex flex-1 items-center justify-between gap-2 bg-[var(--nook-surface-alt)] px-3 py-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--nook-ink)]">
              <NookIcon name="compass" size={15} />
              <span className="font-mono-tabular">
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

        {/* Rarity & XP breakdown + Found Out meter */}
        <div className="mt-3.5 space-y-2.5 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] p-3">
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

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-bold">
              <span className="text-[var(--nook-ink)]">
                {isFoundOut ? 'Found Out · Crowd Graduated' : 'Crowd Graduation Meter'}
              </span>
              <span className="font-mono-tabular text-[var(--nook-muted)]">
                {gem.snap_count} / {GRADUATION_TARGET} snaps
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface)]">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${graduationPct}%`,
                  backgroundColor: isFoundOut ? 'var(--nook-trap-ink)' : 'var(--nook-amber)',
                }}
              />
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[var(--nook-muted)]">
              {isFoundOut
                ? '10 snaps reached — this spot has graduated to Found Out and now awards tourist-trap points.'
                : 'When 10 snaps are reached, this spot graduates to Found Out so scouts keep hunting fresh corners.'}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-4 space-y-2">
          <button
            type="button"
            onClick={() => void game.voteWorthDetour({ gemId: gem.id })}
            className="nook-button font-mono-tabular flex w-full items-center justify-center gap-2 bg-[var(--nook-moss)] px-3 py-2.5 text-xs font-extrabold text-[var(--nook-accent-ink)]"
          >
            <NookIcon name="detour-up" size={16} />
            <span>↑ Worth the detour ({gem.detour_votes})</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleOpenCamera}
              className="nook-button flex items-center justify-center gap-1.5 bg-[var(--nook-accent)] px-3 py-2.5 text-xs font-extrabold text-[var(--nook-accent-ink)]"
            >
              <NookIcon name="shutter" size={15} />
              <span>Angle Match</span>
            </button>
            <button
              type="button"
              onClick={handleOpenCamera}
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
