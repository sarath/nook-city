import { GEM_CATEGORY_META, RARITY_META } from '../../lib/cities';
import type { Gem, GemCategory, RarityTier } from '../../types/nook';
import { categoryToIcon, NookIcon } from '../icons/NookIcons';

interface RarityBadgeProps {
  tier: RarityTier;
  compact?: boolean;
}

export function RarityBadge({ tier, compact = false }: RarityBadgeProps) {
  const meta = RARITY_META[tier];
  return (
    <span
      className="font-mono-tabular inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-tight"
      style={{
        backgroundColor: meta.bg,
        color: meta.fg,
        border: meta.dashed ? '1.5px dashed var(--nook-border)' : '1.5px solid var(--nook-border)',
        boxShadow: meta.dashed ? 'none' : '0 2px 0 var(--nook-shadow)',
      }}
    >
      {compact ? meta.short : meta.label}
    </span>
  );
}

interface GemPhotoFrameProps {
  gem: Pick<Gem, 'title' | 'category' | 'photo_url' | 'rarity_tier' | 'total_xp'>;
  heightClass?: string;
  cropFocusX?: number;
  cropFocusY?: number;
  zoomed?: boolean;
  showBadges?: boolean;
}

export function GemPhotoFrame({
  gem,
  heightClass = 'h-36',
  cropFocusX = 50,
  cropFocusY = 50,
  zoomed = false,
  showBadges = true,
}: GemPhotoFrameProps) {
  const catMeta = GEM_CATEGORY_META[gem.category];

  return (
    <div
      className={`relative w-full overflow-hidden rounded-xl border-2 border-[var(--nook-border)] ${heightClass}`}
      style={{ background: catMeta.gradient }}
    >
      {gem.photo_url ? (
        <img
          src={gem.photo_url}
          alt={gem.title}
          className="h-full w-full object-cover transition-transform duration-300"
          style={
            zoomed
              ? {
                  transform: 'scale(2.15)',
                  transformOrigin: `${cropFocusX}% ${cropFocusY}%`,
                }
              : {
                  objectPosition: `${cropFocusX}% ${cropFocusY}%`,
                }
          }
        />
      ) : (
        <div
          className="relative flex h-full w-full items-center justify-center overflow-hidden"
          style={
            zoomed
              ? {
                  transform: 'scale(1.9)',
                  transformOrigin: `${cropFocusX}% ${cropFocusY}%`,
                }
              : undefined
          }
        >
          <svg
            viewBox="0 0 180 110"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
            aria-hidden="true"
          >
            <path d="M16 110 V42 A36 36 0 0 1 88 42 V110" fill="#1C1B18" />
            <circle cx="132" cy="34" r="14" fill="#FFFDF8" />
            <path d="M108 110 L132 58 L158 110 Z" fill="#1C1B18" />
          </svg>
          <div className="relative flex flex-col items-center gap-1 rounded-2xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface)]/90 px-3.5 py-2 text-[var(--nook-ink)] shadow-[0_2px_0_var(--nook-shadow)]">
            <NookIcon name={categoryToIcon(gem.category)} size={26} />
            <span className="font-mono-tabular text-[9px] font-extrabold tracking-wider">
              {catMeta.badge}
            </span>
          </div>
        </div>
      )}

      {showBadges && (
        <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1.5">
          <RarityBadge tier={gem.rarity_tier} />
          <span className="font-mono-tabular rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-accent)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--nook-accent-ink)] shadow-[0_2px_0_var(--nook-shadow)]">
            +{gem.total_xp} XP
          </span>
        </div>
      )}
    </div>
  );
}

export function CategoryChip({ category }: { category: GemCategory }) {
  const meta = GEM_CATEGORY_META[category];
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-2 py-0.5 text-[10px] font-bold text-[var(--nook-ink)]">
      <NookIcon name={categoryToIcon(category)} size={12} />
      <span>{meta.label}</span>
    </span>
  );
}
