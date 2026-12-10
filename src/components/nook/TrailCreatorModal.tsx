import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, Sparkles, X } from 'lucide-react';
import { CITIES, GEM_CATEGORY_META } from '../../lib/cities';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import type { Gem, TrailDifficulty } from '../../types/nook';
import { NookIcon } from '../icons/NookIcons';
import { CategoryChip, GemPhotoFrame } from './NookPrimitives';

interface TrailCreatorModalProps {
  game: UseNookGameResult;
  onClose: () => void;
}

interface DraftStop {
  gem: Gem;
  clueTitle: string;
  clueHint: string;
  cropFocusX: number;
  cropFocusY: number;
}

const DIFFICULTY_OPTIONS: Array<{
  value: TrailDifficulty;
  label: string;
  subtitle: string;
}> = [
  { value: 'quick', label: 'Quick', subtitle: '15-20 min loop' },
  { value: 'wander', label: 'Wander', subtitle: '30-45 min detour' },
  { value: 'deep_cut', label: 'Deep Cut', subtitle: 'Local-only secrets' },
];

export function TrailCreatorModal({ game, onClose }: TrailCreatorModalProps) {
  const cityConfig = CITIES[game.city];
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [district, setDistrict] = useState<string>(cityConfig.districts[0] ?? '');
  const [difficulty, setDifficulty] = useState<TrailDifficulty>('wander');
  const [draftStops, setDraftStops] = useState<DraftStop[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  const selectedGemIds = useMemo(
    () => new Set(draftStops.map((s) => s.gem.id)),
    [draftStops],
  );

  const completionBonus = 90 + draftStops.length * 40;

  const toggleGemStop = (gem: Gem) => {
    setLocalError(null);
    if (selectedGemIds.has(gem.id)) {
      setDraftStops((prev) => prev.filter((s) => s.gem.id !== gem.id));
      return;
    }
    if (draftStops.length >= 4) {
      setLocalError('A mystery trail can have up to 4 stops.');
      return;
    }
    setDraftStops((prev) => [
      ...prev,
      {
        gem,
        clueTitle: gem.title,
        clueHint: gem.caption || `Spot the ${GEM_CATEGORY_META[gem.category].label.toLowerCase()} tucked in ${gem.district}.`,
        cropFocusX: 50,
        cropFocusY: 50,
      },
    ]);
  };

  const updateStop = (index: number, patch: Partial<DraftStop>) => {
    setDraftStops((prev) =>
      prev.map((stop, i) => (i === index ? { ...stop, ...patch } : stop)),
    );
  };

  const moveStop = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draftStops.length) return;
    setDraftStops((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      if (moved) {
        next.splice(target, 0, moved);
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!title.trim()) {
      setLocalError('Give your mystery trail a punchy title.');
      return;
    }
    if (draftStops.length < 2 || draftStops.length > 4) {
      setLocalError('Pick 2 to 4 gems from the city to build your trail.');
      return;
    }
    const missingHint = draftStops.some((s) => !s.clueHint.trim());
    if (missingHint) {
      setLocalError('Every stop needs a short clue hint for hunters.');
      return;
    }

    const created = await game.createTrail({
      title: title.trim(),
      description:
        description.trim() ||
        `${draftStops.length} hidden stops curated across ${district}.`,
      district,
      difficulty,
      stops: draftStops.map((s) => ({
        gemId: s.gem.id,
        clueTitle: s.clueTitle.trim() || s.gem.title,
        clueHint: s.clueHint.trim(),
        cropFocusX: s.cropFocusX,
        cropFocusY: s.cropFocusY,
        lat: s.gem.lat,
        lng: s.gem.lng,
        photoUrl: s.gem.photo_url,
      })),
    });

    if (created) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trail-creator-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nook-card flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-b-none sm:rounded-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-amber)] text-[#1C1B18] shadow-[0_2px_0_var(--nook-shadow)]">
              <NookIcon name="trail" size={18} />
            </div>
            <div>
              <h2
                id="trail-creator-title"
                className="text-base font-extrabold tracking-tight text-[var(--nook-ink)]"
              >
                Drop a Mystery Trail
              </h2>
              <p className="text-[11px] font-medium text-[var(--nook-muted)]">
                Curate 2–4 hidden stops in {game.city}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close trail creator"
            className="nook-pill flex h-8 w-8 items-center justify-center bg-[var(--nook-surface)] text-[var(--nook-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto">
          <div className="space-y-4 p-4">
            {(localError || game.error) && (
              <div className="rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-accent)]/15 px-3 py-2 text-xs font-bold text-[var(--nook-ink)]">
                {localError ?? game.error}
              </div>
            )}

            {/* Trail Basics */}
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="trail-title"
                  className="mb-1 block text-xs font-extrabold uppercase tracking-wider text-[var(--nook-muted)]"
                >
                  Trail Title
                </label>
                <input
                  id="trail-title"
                  type="text"
                  maxLength={64}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Azulejo Corners & Espresso"
                  className="w-full rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-3 py-2 text-sm font-semibold text-[var(--nook-ink)] placeholder:text-[var(--nook-muted)]/70 focus:outline-none focus:ring-2 focus:ring-[var(--nook-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="trail-description"
                  className="mb-1 block text-xs font-extrabold uppercase tracking-wider text-[var(--nook-muted)]"
                >
                  Teaser / Description
                </label>
                <textarea
                  id="trail-description"
                  rows={2}
                  maxLength={180}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Give explorers the vibe without spoiling the exact corners..."
                  className="w-full resize-none rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-3 py-2 text-sm text-[var(--nook-ink)] placeholder:text-[var(--nook-muted)]/70 focus:outline-none focus:ring-2 focus:ring-[var(--nook-accent)]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="trail-district"
                    className="mb-1 block text-xs font-extrabold uppercase tracking-wider text-[var(--nook-muted)]"
                  >
                    District
                  </label>
                  <select
                    id="trail-district"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-3 py-2 text-sm font-semibold text-[var(--nook-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--nook-accent)]"
                  >
                    {cityConfig.districts.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="mb-1 block text-xs font-extrabold uppercase tracking-wider text-[var(--nook-muted)]">
                    Difficulty
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {DIFFICULTY_OPTIONS.map((opt) => {
                      const active = difficulty === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setDifficulty(opt.value)}
                          title={opt.subtitle}
                          className={`nook-pill px-2 py-1.5 text-center text-[11px] font-extrabold ${
                            active
                              ? 'bg-[var(--nook-accent)] text-[var(--nook-accent-ink)]'
                              : 'bg-[var(--nook-surface-alt)] text-[var(--nook-ink)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Step 1: Pick 2-4 Gems */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--nook-muted)]">
                  1. Pick 2–4 Gems in {game.city}
                </span>
                <span className="font-mono-tabular rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-2 py-0.5 text-[11px] font-bold text-[var(--nook-ink)]">
                  {draftStops.length}/4 stops
                </span>
              </div>

              {game.gems.length < 2 ? (
                <div className="rounded-xl border-2 border-dashed border-[var(--nook-border)] bg-[var(--nook-surface-alt)] p-3 text-xs text-[var(--nook-muted)]">
                  This city needs at least 2 discovered gems before you can string together a trail. Snap a corner in Camera first!
                </div>
              ) : (
                <div className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {game.gems.map((gem) => {
                    const orderIdx = draftStops.findIndex((s) => s.gem.id === gem.id);
                    const isSelected = orderIdx !== -1;
                    return (
                      <button
                        key={gem.id}
                        type="button"
                        onClick={() => toggleGemStop(gem)}
                        className={`flex items-center justify-between gap-2 rounded-xl border-2 p-2.5 text-left transition-colors ${
                          isSelected
                            ? 'border-[var(--nook-border)] bg-[var(--nook-moss)]/15 shadow-[0_2px_0_var(--nook-shadow)]'
                            : 'border-[var(--nook-border)] bg-[var(--nook-surface-alt)] hover:bg-[var(--nook-surface)]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-extrabold text-[var(--nook-ink)]">
                            {gem.title}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <CategoryChip category={gem.category} />
                            <span className="truncate text-[10px] font-semibold text-[var(--nook-muted)]">
                              {gem.district}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`font-mono-tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--nook-border)] text-xs font-extrabold ${
                            isSelected
                              ? 'bg-[var(--nook-moss)] text-[var(--nook-accent-ink)]'
                              : 'bg-[var(--nook-surface)] text-[var(--nook-ink)]'
                          }`}
                        >
                          {isSelected ? `#${orderIdx + 1}` : <Plus className="h-3.5 w-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Step 2: Customize Ordered Stops */}
            {draftStops.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--nook-muted)]">
                    2. Customize Mystery Clues & Crop Focus
                  </span>
                  <span className="font-mono-tabular text-[11px] font-bold text-[var(--nook-moss)]">
                    Completion Bonus: +{completionBonus} XP
                  </span>
                </div>

                {draftStops.map((stop, idx) => (
                  <div
                    key={stop.gem.id}
                    className="rounded-2xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] p-3"
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular inline-flex items-center gap-1 rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-amber)] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1C1B18]">
                          Stop {idx + 1}
                        </span>
                        <span className="truncate text-xs font-bold text-[var(--nook-muted)]">
                          {stop.gem.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveStop(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move stop ${idx + 1} up`}
                          className="rounded-lg border border-[var(--nook-border)] bg-[var(--nook-surface)] p-1 text-[var(--nook-ink)] disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveStop(idx, 1)}
                          disabled={idx === draftStops.length - 1}
                          aria-label={`Move stop ${idx + 1} down`}
                          className="rounded-lg border border-[var(--nook-border)] bg-[var(--nook-surface)] p-1 text-[var(--nook-ink)] disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleGemStop(stop.gem)}
                          aria-label={`Remove stop ${idx + 1}`}
                          className="rounded-lg border border-[var(--nook-border)] bg-[var(--nook-surface)] p-1 text-[var(--nook-accent)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[120px_1fr]">
                      <div>
                        <GemPhotoFrame
                          gem={stop.gem}
                          zoomed
                          cropFocusX={stop.cropFocusX}
                          cropFocusY={stop.cropFocusY}
                          showBadges={false}
                          heightClass="h-24"
                        />
                        <div className="mt-1 text-center font-mono-tabular text-[9px] font-bold uppercase tracking-wider text-[var(--nook-muted)]">
                          Crop ({stop.cropFocusX}%, {stop.cropFocusY}%)
                        </div>
                      </div>

                      <div className="space-y-2">
                        <input
                          type="text"
                          value={stop.clueTitle}
                          onChange={(e) =>
                            updateStop(idx, { clueTitle: e.target.value })
                          }
                          placeholder="Mystery clue title"
                          aria-label={`Stop ${idx + 1} clue title`}
                          className="w-full rounded-lg border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-surface)] px-2.5 py-1.5 text-xs font-bold text-[var(--nook-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--nook-accent)]"
                        />
                        <textarea
                          rows={2}
                          value={stop.clueHint}
                          onChange={(e) =>
                            updateStop(idx, { clueHint: e.target.value })
                          }
                          placeholder="Write a playful street-level hint..."
                          aria-label={`Stop ${idx + 1} clue hint`}
                          className="w-full resize-none rounded-lg border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-surface)] px-2.5 py-1.5 text-xs text-[var(--nook-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--nook-accent)]"
                        />

                        <div className="grid grid-cols-2 gap-2">
                          <label className="block">
                            <span className="font-mono-tabular flex justify-between text-[10px] font-bold text-[var(--nook-muted)]">
                              <span>Crop X</span>
                              <span>{stop.cropFocusX}%</span>
                            </span>
                            <input
                              type="range"
                              min={10}
                              max={90}
                              value={stop.cropFocusX}
                              onChange={(e) =>
                                updateStop(idx, {
                                  cropFocusX: Number(e.target.value),
                                })
                              }
                              className="w-full accent-[var(--nook-accent)]"
                            />
                          </label>
                          <label className="block">
                            <span className="font-mono-tabular flex justify-between text-[10px] font-bold text-[var(--nook-muted)]">
                              <span>Crop Y</span>
                              <span>{stop.cropFocusY}%</span>
                            </span>
                            <input
                              type="range"
                              min={10}
                              max={90}
                              value={stop.cropFocusY}
                              onChange={(e) =>
                                updateStop(idx, {
                                  cropFocusY: Number(e.target.value),
                                })
                              }
                              className="w-full accent-[var(--nook-accent)]"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="flex items-center justify-between gap-3 border-t-2 border-[var(--nook-border)] bg-[var(--nook-surface)] px-4 py-3">
            <button
              type="button"
              onClick={onClose}
              className="nook-pill bg-[var(--nook-surface-alt)] px-4 py-2 text-xs font-extrabold text-[var(--nook-ink)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={game.submitting || draftStops.length < 2}
              className="nook-button inline-flex items-center gap-1.5 bg-[var(--nook-accent)] px-4 py-2 text-xs font-extrabold text-[var(--nook-accent-ink)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {game.submitting ? (
                <>
                  <Sparkles className="h-3.5 w-3.5 animate-spin" />
                  <span>Publishing...</span>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Publish Trail ({draftStops.length} stops)</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
