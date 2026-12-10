import { useEffect, useState } from 'react';
import { RARITY_META } from '../../lib/cities';
import type { SnapSubmissionOutcome } from '../../hooks/useNookGame';
import { NookIcon } from '../icons/NookIcons';
import { CategoryChip, GemPhotoFrame, RarityBadge } from './NookPrimitives';

/** Matches the 1.5s Polaroid develop curve in the design system. */
const POLAROID_DEVELOP_MS = 1500;

interface PolaroidRevealModalProps {
  outcome: SnapSubmissionOutcome;
  /** Passport stamps unlocked by this snap. */
  newStamps?: string[];
  onClose: () => void;
  onGoPassport: () => void;
}

function formatMultiplier(n: number): string {
  return Number.isInteger(n) ? `${n}` : n.toFixed(1);
}

export function PolaroidRevealModal({
  outcome,
  newStamps = [],
  onClose,
  onGoPassport,
}: PolaroidRevealModalProps) {
  const [developed, setDeveloped] = useState(false);

  useEffect(() => {
    setDeveloped(false);
    const timer = window.setTimeout(() => {
      setDeveloped(true);
    }, POLAROID_DEVELOP_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [outcome.gem.id]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const { gem, analysis, newlyUnlockedTrailStep, trailCompletedBonus } = outcome;
  const rarityMeta = RARITY_META[analysis.rarityTier];
  const isTrap = analysis.rarityTier === 'tourist_trap';
  const hasTrailCelebration =
    typeof newlyUnlockedTrailStep === 'number' ||
    (typeof trailCompletedBonus === 'number' && trailCompletedBonus > 0);
  const grandTotalXp = analysis.totalXp + (trailCompletedBonus ?? 0);
  const blitz = analysis.blitzMultiplier > 1 ? analysis.blitzMultiplier : 1;
  const baseSubtotal = Math.round(analysis.basePoints * analysis.multiplier * blitz);
  // Older analyze-snap deployments return tags without per-tag points.
  const bonusLines =
    analysis.bonusBreakdown && analysis.bonusBreakdown.length > 0
      ? analysis.bonusBreakdown
      : null;
  const similarityPct =
    typeof analysis.similarity === 'number' ? Math.round(analysis.similarity * 100) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/65 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="polaroid-reveal-title"
      onClick={onClose}
    >
      <div
        className="nook-card relative my-auto w-full max-w-md overflow-hidden p-4 sm:p-5"
        style={{ backgroundColor: 'var(--nook-surface)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Developing / Stamped Status Header */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <div
            className="nook-pill inline-flex items-center gap-1.5 px-3 py-1 text-xs font-extrabold tracking-tight transition-colors duration-300"
            style={
              developed
                ? {
                    backgroundColor: 'var(--nook-moss)',
                    color: 'var(--nook-accent-ink)',
                  }
                : {
                    backgroundColor: 'var(--nook-amber)',
                    color: '#1C1B18',
                  }
            }
            aria-live="polite"
          >
            <NookIcon name={developed ? 'passport' : 'shutter'} size={14} />
            <span>
              {developed ? 'Stamped to Passport!' : 'Developing Polaroid...'}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Polaroid reveal"
            className="nook-pill flex h-8 w-8 items-center justify-center bg-[var(--nook-surface-alt)] text-sm font-black text-[var(--nook-ink)] hover:opacity-85"
          >
            ✕
          </button>
        </div>

        {/* Tactile Polaroid Print Frame */}
        <div
          className="rounded-2xl border-2 border-[var(--nook-border)] p-3 pb-4 shadow-[0_3px_0_var(--nook-shadow)]"
          style={{ backgroundColor: 'var(--nook-bg)' }}
        >
          <div className="animate-polaroid-develop">
            <GemPhotoFrame gem={gem} heightClass="h-52" showBadges={developed} />
          </div>

          <div className="mt-3 flex items-start justify-between gap-2 px-0.5">
            <div className="min-w-0">
              <h2
                id="polaroid-reveal-title"
                className="truncate text-base font-extrabold tracking-tight text-[var(--nook-ink)]"
              >
                {gem.title}
              </h2>
              <p className="text-xs font-medium text-[var(--nook-muted)]">
                {gem.district} · {gem.city} · {gem.scout_handle}
              </p>
            </div>
            <CategoryChip category={gem.category} />
          </div>

          {gem.caption && (
            <p className="mt-2 rounded-xl border border-dashed border-[var(--nook-border)]/40 bg-[var(--nook-surface)] px-2.5 py-1.5 text-xs italic text-[var(--nook-muted)]">
              “{gem.caption}”
            </p>
          )}
        </div>

        {developed && newStamps.length > 0 && (
          <div
            className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border-2 border-[var(--nook-border)] px-3 py-2 shadow-[0_2px_0_var(--nook-shadow)]"
            style={{ backgroundColor: 'var(--nook-amber)', color: '#1C1B18' }}
          >
            <NookIcon name="passport" size={16} />
            <span className="text-xs font-extrabold">New stamp{newStamps.length > 1 ? 's' : ''}:</span>
            {newStamps.map((label) => (
              <span
                key={label}
                className="rounded-full border border-[#1C1B18] bg-[#FFFDF8] px-2 py-0.5 text-[10px] font-black"
              >
                {label}
              </span>
            ))}
          </div>
        )}

        {/* Trail Unlock / Completion Celebration */}
        {hasTrailCelebration && (
          <div
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--nook-border)] px-3 py-2 shadow-[0_2px_0_var(--nook-shadow)]"
            style={{
              backgroundColor: 'var(--nook-dusk)',
              color: '#FFFDF8',
            }}
          >
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/40 bg-white/15">
                <NookIcon
                  name={trailCompletedBonus ? 'crown' : 'trail'}
                  size={16}
                />
              </span>
              <div className="leading-tight">
                {typeof newlyUnlockedTrailStep === 'number' && (
                  <p className="text-xs font-extrabold">
                    Trail Clue Unlocked! (Stop #{newlyUnlockedTrailStep})
                  </p>
                )}
                {typeof trailCompletedBonus === 'number' &&
                  trailCompletedBonus > 0 && (
                    <p className="text-xs font-extrabold">
                      Trail Complete Bonus!
                    </p>
                  )}
              </div>
            </div>
            {typeof trailCompletedBonus === 'number' &&
              trailCompletedBonus > 0 && (
                <span className="font-mono-tabular rounded-full border border-white/50 bg-black/25 px-2.5 py-0.5 text-xs font-black">
                  +{trailCompletedBonus} XP
                </span>
              )}
          </div>
        )}

        {/* Itemized XP Breakdown */}
        <div
          className="mt-3 rounded-xl border-2 border-[var(--nook-border)] p-3"
          style={{ backgroundColor: 'var(--nook-surface-alt)' }}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-extrabold tracking-wider text-[var(--nook-muted)] uppercase">
              XP Breakdown
            </span>
            <RarityBadge tier={analysis.rarityTier} compact />
          </div>

          {!developed ? (
            <div className="space-y-1.5" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-3.5 animate-pulse rounded-full bg-[var(--nook-border)]/15"
                  style={{ width: `${88 - i * 18}%` }}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-1.5 text-xs">
              {isTrap ? (
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--nook-muted)]">
                    Tourist Trap stamp (crowded / landmark)
                  </span>
                  <span className="font-mono-tabular font-bold text-[var(--nook-ink)]">
                    flat +{analysis.totalXp} XP
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--nook-muted)]">Base Snap</span>
                    <span className="font-mono-tabular font-bold text-[var(--nook-ink)]">
                      {analysis.basePoints} XP
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--nook-muted)]">
                      Rarity Multiplier ({rarityMeta.short})
                    </span>
                    <span className="font-mono-tabular font-bold text-[var(--nook-ink)]">
                      ×{formatMultiplier(analysis.multiplier)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--nook-muted)]">City Blitz</span>
                    <span
                      className="font-mono-tabular font-bold"
                      style={{
                        color: blitz > 1 ? 'var(--nook-accent)' : 'var(--nook-muted)',
                      }}
                    >
                      {blitz > 1 ? `×${formatMultiplier(blitz)} ACTIVE` : '×1'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between border-t border-dashed border-[var(--nook-border)]/25 pt-1">
                    <span className="font-semibold text-[var(--nook-muted)]">Rarity subtotal</span>
                    <span className="font-mono-tabular font-bold text-[var(--nook-ink)]">
                      {baseSubtotal} XP
                    </span>
                  </div>

                  <div className="pt-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--nook-muted)]">Vibe bonuses</span>
                      <span className="font-mono-tabular font-bold text-[var(--nook-moss)]">
                        +{analysis.bonusPoints} XP
                      </span>
                    </div>

                    {bonusLines ? (
                      <ul className="mt-1.5 space-y-1">
                        {bonusLines.map((line) => (
                          <li
                            key={line.label}
                            className="flex items-center justify-between rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--nook-ink)]"
                          >
                            <span>✦ {line.label}</span>
                            <span className="font-mono-tabular">+{line.points}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      analysis.vibeTags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {analysis.vibeTags.map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--nook-ink)]"
                            >
                              <span>✦</span>
                              <span>{tag}</span>
                            </span>
                          ))}
                        </div>
                      )
                    )}
                  </div>

                  {similarityPct !== null && (
                    <div className="pt-1">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-semibold text-[var(--nook-muted)]">
                          Ghost frame match
                        </span>
                        <span className="font-mono-tabular font-bold text-[var(--nook-ink)]">
                          {similarityPct}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface)]">
                        <div
                          className="h-full"
                          style={{
                            width: `${similarityPct}%`,
                            backgroundColor:
                              similarityPct >= 85 ? 'var(--nook-moss)' : 'var(--nook-accent)',
                          }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="mt-2 flex items-center justify-between border-t-2 border-dashed border-[var(--nook-border)]/35 pt-2">
                <span className="text-sm font-extrabold text-[var(--nook-ink)]">
                  Total Earned
                  {analysis.scoredBy && (
                    <span className="ml-1.5 text-[10px] font-semibold text-[var(--nook-muted)]">
                      {analysis.scoredBy === 'edge' ? 'verified by analyze-snap' : 'scored on-device'}
                    </span>
                  )}
                </span>
                <span
                  className="font-mono-tabular rounded-full border-2 border-[var(--nook-border)] px-3 py-0.5 text-sm font-black shadow-[0_2px_0_var(--nook-shadow)]"
                  style={{
                    backgroundColor: 'var(--nook-accent)',
                    color: 'var(--nook-accent-ink)',
                  }}
                >
                  +{grandTotalXp} XP
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Modal Actions */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="nook-button flex items-center justify-center gap-1.5 bg-[var(--nook-surface-alt)] px-3 py-2.5 text-xs font-extrabold text-[var(--nook-ink)] hover:opacity-90"
          >
            <NookIcon name="compass" size={16} />
            <span>Keep Exploring</span>
          </button>

          <button
            type="button"
            onClick={onGoPassport}
            className="nook-button flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-extrabold hover:opacity-95"
            style={{
              backgroundColor: 'var(--nook-accent)',
              color: 'var(--nook-accent-ink)',
            }}
          >
            <NookIcon name="passport" size={16} />
            <span>View in Passport</span>
          </button>
        </div>
      </div>
    </div>
  );
}
