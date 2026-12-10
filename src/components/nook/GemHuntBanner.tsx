import type { UseNookGameResult } from '../../hooks/useNookGame';
import { arrowRotationDeg, stepToward } from '../../lib/gems';
import { computeHotColdMetrics } from '../../lib/nookUtils';
import { NookIcon } from '../icons/NookIcons';

const STEP_METERS = 40;

/**
 * Persistent Hot & Cold strip for the gem chosen via "Navigate" in the gem
 * detail sheet (game.huntGemId). Mount it once on the Radar screen.
 */
export function GemHuntBanner({ game }: { game: UseNookGameResult }) {
  const gem = game.huntGemId ? game.allGems.find((g) => g.id === game.huntGemId) : undefined;
  if (!gem) return null;

  const hc = computeHotColdMetrics(game.playerCoords, gem);
  const arrived = hc.distanceMeters <= 45;

  return (
    <div
      className="nook-card flex items-center gap-2 px-3 py-2"
      role="status"
      aria-label={`Hot and cold to ${gem.title}`}
    >
      <button
        type="button"
        onClick={() => game.setSelectedGemId(gem.id)}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <span
          aria-hidden="true"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] text-sm transition-transform duration-300"
          style={{ transform: `rotate(${arrowRotationDeg(game.playerCoords, gem)}deg)` }}
        >
          ↑
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-extrabold text-[var(--nook-ink)]">
            {gem.title}
          </span>
          <span className="font-mono-tabular block text-[10px] font-bold text-[var(--nook-muted)]">
            {hc.distanceMeters}m {hc.cardinal} ·{' '}
            <span className="text-[var(--nook-accent)]">{hc.zoneLabel}</span>
          </span>
        </span>
      </button>
      {arrived ? (
        <button
          type="button"
          onClick={() => {
            game.setHuntGemId(null);
            game.launchSnapForGem(gem, 'angle_match');
          }}
          className="nook-pill inline-flex items-center gap-1 bg-[var(--nook-accent)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--nook-accent-ink)]"
        >
          <NookIcon name="shutter" size={13} />
          Snap it
        </button>
      ) : (
        !game.gpsEnabled && (
          <button
            type="button"
            onClick={() => game.movePlayerTo(stepToward(game.playerCoords, gem, STEP_METERS))}
            className="nook-pill font-mono-tabular bg-[var(--nook-surface-alt)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--nook-ink)]"
          >
            Walk →
          </button>
        )
      )}
      <button
        type="button"
        aria-label="Stop navigating"
        onClick={() => game.setHuntGemId(null)}
        className="nook-pill h-7 w-7 bg-[var(--nook-surface-alt)] text-[11px] font-extrabold text-[var(--nook-ink)]"
      >
        ✕
      </button>
    </div>
  );
}
