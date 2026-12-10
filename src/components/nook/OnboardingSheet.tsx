import { useEffect, useState } from 'react';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import type { NookTheme } from '../../types/nook';
import { NookIcon } from '../icons/NookIcons';

interface OnboardingSheetProps {
  game: UseNookGameResult;
  open: boolean;
  onClose: () => void;
}

const THEME_PREVIEWS: ReadonlyArray<{
  id: NookTheme;
  label: string;
  swatchBg: string;
  swatchAccent: string;
  swatchInk: string;
}> = [
  {
    id: 'journal',
    label: 'Field Journal',
    swatchBg: '#F7F3E9',
    swatchAccent: '#FF5A36',
    swatchInk: '#1C1B18',
  },
  {
    id: 'afterhours',
    label: 'After Hours',
    swatchBg: '#0E1116',
    swatchAccent: '#FF6B3D',
    swatchInk: '#F4F1EA',
  },
  {
    id: 'zine',
    label: 'Sunbaked Zine',
    swatchBg: '#F2ECE1',
    swatchAccent: '#2653EB',
    swatchInk: '#121629',
  },
];

const RULE_BADGES = [
  {
    label: 'Uncharted Blocks = 3x XP',
    icon: 'first-find' as const,
    bg: 'var(--nook-moss)',
    fg: '#FFFDF8',
  },
  {
    label: 'Tourist Traps = +5 pts',
    icon: 'no-traps' as const,
    bg: 'var(--nook-trap-bg)',
    fg: 'var(--nook-trap-ink)',
  },
  {
    label: 'Trail Royalties = Passive XP',
    icon: 'trail' as const,
    bg: 'var(--nook-amber)',
    fg: '#1C1B18',
  },
];

export function OnboardingSheet({ game, open, onClose }: OnboardingSheetProps) {
  const [handleInput, setHandleInput] = useState(game.scout.handle);

  useEffect(() => {
    if (open) {
      setHandleInput(game.scout.handle);
    }
  }, [open, game.scout.handle]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const commitHandle = () => {
    const trimmed = handleInput.trim();
    if (!trimmed) {
      setHandleInput(game.scout.handle);
      return;
    }
    const normalized = trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
    if (normalized !== game.scout.handle) {
      void game.updateScoutProfile({ handle: normalized });
    }
  };

  const handleStart = () => {
    commitHandle();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Nook Field Guide"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleStart();
        }
      }}
    >
      <div className="nook-card relative max-h-[92vh] w-full max-w-[432px] overflow-y-auto p-4">
        <button
          type="button"
          onClick={handleStart}
          aria-label="Close Field Guide"
          className="nook-pill absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center bg-[var(--nook-surface)] text-base font-extrabold text-[var(--nook-ink)]"
        >
          ×
        </button>

        {/* Risograph Poster Header Card */}
        <div className="overflow-hidden rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] shadow-[0_2px_0_var(--nook-shadow)]">
          <div className="relative h-44 w-full overflow-hidden border-b-2 border-[var(--nook-border)] bg-[var(--nook-map-bg)]">
            <img
              src="/nook-poster.jpg"
              alt="nook risograph field guide artwork"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-3 pb-2.5 pt-8">
              <div className="flex items-center gap-1.5 text-white">
                <NookIcon name="nook-pin" size={18} />
                <span className="text-lg font-black tracking-tight">nook</span>
              </div>
            </div>
          </div>
          <div className="px-3 py-2 text-center">
            <p className="font-mono-tabular text-[11px] font-extrabold tracking-widest text-[var(--nook-ink)]">
              SKIP THE CROWD · FIND THE HIDDEN CITY
            </p>
          </div>
        </div>

        {/* 3 Punchy Tactile Rule Badges */}
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {RULE_BADGES.map((badge) => (
            <div
              key={badge.label}
              className="flex items-center gap-2 rounded-xl border-2 border-[var(--nook-border)] px-2.5 py-2 shadow-[0_2px_0_var(--nook-shadow)] sm:flex-col sm:items-start sm:gap-1"
              style={{ backgroundColor: badge.bg, color: badge.fg }}
            >
              <NookIcon name={badge.icon} size={16} />
              <span className="font-mono-tabular text-[10px] font-extrabold leading-tight">
                {badge.label}
              </span>
            </div>
          ))}
        </div>

        {/* Quick Scout Handle Input */}
        <div className="mt-3.5 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] p-3">
          <label
            htmlFor="nook-onboarding-handle"
            className="font-mono-tabular block text-[10px] font-extrabold uppercase tracking-wider text-[var(--nook-muted)]"
          >
            Scout Handle
          </label>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface)] text-base">
              {game.scout.avatar_emoji}
            </span>
            <input
              id="nook-onboarding-handle"
              type="text"
              value={handleInput}
              maxLength={24}
              onChange={(e) => setHandleInput(e.target.value)}
              onBlur={commitHandle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitHandle();
                }
              }}
              placeholder="@scout_name"
              className="font-mono-tabular h-9 w-full rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface)] px-3 text-sm font-bold text-[var(--nook-ink)] outline-none focus:ring-2 focus:ring-[var(--nook-accent)]"
            />
          </div>
        </div>

        {/* Theme Switcher Preview */}
        <div className="mt-3">
          <span className="font-mono-tabular block text-[10px] font-extrabold uppercase tracking-wider text-[var(--nook-muted)]">
            Field Edition Finish
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {THEME_PREVIEWS.map((option) => {
              const active = game.theme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => game.setTheme(option.id)}
                  className={`nook-button flex flex-col items-start gap-1.5 p-2 text-left transition-colors ${
                    active
                      ? 'bg-[var(--nook-surface-alt)] ring-2 ring-[var(--nook-accent)]'
                      : 'bg-[var(--nook-surface)] opacity-85 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-[var(--nook-border)]"
                      style={{ backgroundColor: option.swatchBg }}
                    />
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-[var(--nook-border)]"
                      style={{ backgroundColor: option.swatchAccent }}
                    />
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-[var(--nook-border)]"
                      style={{ backgroundColor: option.swatchInk }}
                    />
                  </div>
                  <span className="text-[11px] font-extrabold leading-tight text-[var(--nook-ink)]">
                    {option.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Start Exploring CTA */}
        <button
          type="button"
          onClick={handleStart}
          className="nook-button mt-4 flex w-full items-center justify-center gap-2 bg-[var(--nook-accent)] px-4 py-3 text-sm font-black tracking-wide text-[var(--nook-accent-ink)]"
        >
          <NookIcon name="compass" size={18} />
          <span>Start Exploring</span>
        </button>
      </div>
    </div>
  );
}
