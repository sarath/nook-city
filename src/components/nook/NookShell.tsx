import { useEffect, useState, type ReactNode } from 'react';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import { CITY_LIST } from '../../lib/cities';
import type { ActiveTab, CityName, NookTheme } from '../../types/nook';
import { NookIcon, type NookIconName } from '../icons/NookIcons';
import { OnboardingSheet } from './OnboardingSheet';

interface NookShellProps {
  game: UseNookGameResult;
  children: ReactNode;
}

const THEME_OPTIONS: ReadonlyArray<{
  id: NookTheme;
  label: string;
  tooltip: string;
}> = [
  { id: 'journal', label: 'Journal', tooltip: 'Field Journal theme' },
  { id: 'afterhours', label: 'Night', tooltip: 'After Hours dark theme' },
  { id: 'zine', label: 'Zine', tooltip: 'Sunbaked Zine theme' },
];

const DOCK_TABS: ReadonlyArray<{
  id: ActiveTab;
  label: string;
  icon: NookIconName;
}> = [
  { id: 'radar', label: 'Radar', icon: 'radar' },
  { id: 'trails', label: 'Trails', icon: 'trail' },
  { id: 'camera', label: 'Shutter', icon: 'shutter' },
  { id: 'passport', label: 'Passport', icon: 'passport' },
  { id: 'board', label: 'Board', icon: 'crown' },
];

export function NookShell({ game, children }: NookShellProps) {
  const [guideOpen, setGuideOpen] = useState(false);

  const isConnected = game.connectionStatus === 'connected';
  const isDemo = game.connectionStatus === 'unconfigured';
  // Me (unless ghosted) + everyone on this city's Presence channel.
  const liveCount = game.explorers.length + (game.scout.ghost_mode ? 0 : 1);
  const toast = game.crossedPathsToast;
  const wave = game.incomingWave;
  const [waveBackSent, setWaveBackSent] = useState<string | null>(null);

  // Toasts dismiss themselves.
  const { dismissCrossedPathsToast, dismissIncomingWave } = game;
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(dismissCrossedPathsToast, 9000);
    return () => window.clearTimeout(timer);
  }, [toast, dismissCrossedPathsToast]);
  useEffect(() => {
    if (!wave) return;
    setWaveBackSent(null);
    const timer = window.setTimeout(dismissIncomingWave, 9000);
    return () => window.clearTimeout(timer);
  }, [wave, dismissIncomingWave]);

  // The other scout on a Crossed Paths event (for the 1-tap wave back).
  const toastOther = toast
    ? toast.scout_a_id === game.scout.id
      ? { scoutId: toast.scout_b_id, handle: toast.scout_b_handle }
      : { scoutId: toast.scout_a_id, handle: toast.scout_a_handle }
    : null;
  const ambientToastTarget =
    toastOther && !toastOther.scoutId
      ? game.explorers.find((e) => e.handle === toastOther.handle) ?? null
      : null;
  const toastWaveTarget = toastOther
    ? { scoutId: toastOther.scoutId ?? ambientToastTarget?.scoutId ?? null, handle: toastOther.handle }
    : null;

  const sendWave = (target: { scoutId: string | null; handle: string }, emoji: string, key: string) => {
    void game.sendEmojiWave(target, emoji).then((ok) => {
      setWaveBackSent(ok ? `${key}:${emoji}` : `${key}:failed`);
    });
  };

  const handleCloseGuide = () => {
    setGuideOpen(false);
    if (game.showOnboarding) {
      game.dismissOnboarding();
    }
  };

  return (
    <div className="bg-[var(--nook-bg)] text-[var(--nook-ink)] min-h-screen flex flex-col items-center">
      <div className="w-full max-w-[460px] min-h-screen flex flex-col bg-[var(--nook-bg)] md:border-x-2 md:border-[var(--nook-border)] relative">
        {/* Sticky Top Telemetry Bar */}
        <header className="sticky top-0 z-30 border-b-2 border-[var(--nook-border)] bg-[var(--nook-bg)]/95 px-3 py-2.5 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-2">
            {/* Brand Lockup + City Selector */}
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex items-center gap-1.5 shrink-0">
                <NookIcon name="nook-pin" size={20} />
                <span className="text-lg font-black tracking-tight text-[var(--nook-ink)]">
                  nook
                </span>
              </div>

              <select
                aria-label="Select city"
                value={game.city}
                onChange={(e) => game.setCity(e.target.value as CityName)}
                className="nook-pill h-7 max-w-[138px] cursor-pointer truncate bg-[var(--nook-surface)] px-2.5 text-xs font-extrabold text-[var(--nook-ink)] outline-none focus:ring-2 focus:ring-[var(--nook-accent)]"
              >
                {CITY_LIST.map((cityName) => (
                  <option key={cityName} value={cityName}>
                    {cityName}
                  </option>
                ))}
              </select>
            </div>

            {/* Live Scout Pill */}
            <div
              className="nook-pill font-mono-tabular flex shrink-0 items-center gap-1.5 bg-[var(--nook-surface)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--nook-ink)]"
              title={`Realtime status: ${game.connectionStatus}`}
            >
              <span
                className="h-2 w-2 rounded-full border border-[var(--nook-border)]"
                style={{
                  backgroundColor: isConnected ? 'var(--nook-moss)' : 'var(--nook-amber)',
                }}
              />
              <span>{isDemo ? `${liveCount} demo` : `${liveCount} live`}</span>
            </div>
          </div>

          {/* Compact Control Row */}
          <div className="mt-2 flex items-center justify-between gap-1.5">
            {/* Theme Switcher Pills */}
            <div
              className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-surface-alt)] p-0.5"
              role="group"
              aria-label="Theme switcher"
            >
              {THEME_OPTIONS.map((option) => {
                const active = game.theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    title={option.tooltip}
                    aria-pressed={active}
                    onClick={() => game.setTheme(option.id)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold transition-colors ${
                      active
                        ? 'bg-[var(--nook-ink)] text-[var(--nook-surface)]'
                        : 'text-[var(--nook-muted)] hover:text-[var(--nook-ink)]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              {/* Ghost Mode Toggle */}
              <button
                type="button"
                aria-pressed={game.scout.ghost_mode}
                title={
                  game.scout.ghost_mode
                    ? 'Ghost Mode ON — hidden from live radar'
                    : 'Ghost Mode OFF — visible (fuzzed) on radar'
                }
                onClick={() =>
                  void game.updateScoutProfile({ ghostMode: !game.scout.ghost_mode })
                }
                className={`nook-pill inline-flex items-center gap-1 px-2 py-1 text-[10px] font-extrabold ${
                  game.scout.ghost_mode
                    ? 'bg-[var(--nook-dusk)] text-white'
                    : 'bg-[var(--nook-surface)] text-[var(--nook-ink)]'
                }`}
              >
                <NookIcon name="ghost" size={16} />
                <span>{game.scout.ghost_mode ? 'Ghost' : 'Scout'}</span>
              </button>

              {/* Field Guide / Poster Button */}
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                title="Open Field Guide & Poster"
                aria-label="Open Field Guide"
                className="nook-pill inline-flex items-center gap-1 bg-[var(--nook-amber)] px-2.5 py-1 text-[10px] font-extrabold text-[#1C1B18]"
              >
                <NookIcon name="compass" size={14} />
                <span>Guide</span>
              </button>
            </div>
          </div>
        </header>

        {/* Crossed Paths Toast */}
        {(toast || wave) && (
          <div className="pointer-events-none sticky top-[86px] z-30 space-y-2 px-3 pt-2">
            {toast && (
              <div
                role="status"
                className="nook-card pointer-events-auto bg-[var(--nook-surface)] px-3 py-2.5 ring-2 ring-[var(--nook-accent)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-amber)] text-[var(--nook-ink)]">
                      <NookIcon name="crossed" size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="font-mono-tabular text-[10px] font-black tracking-wider text-[var(--nook-accent)]">
                        {`✦ CROSSED PATHS +${toast.bonus_xp || 50} XP`}
                      </p>
                      <p className="truncate text-xs font-extrabold text-[var(--nook-ink)]">
                        {`${toast.scout_a_handle} × ${toast.scout_b_handle}${toast.gem_id ? ' · same gem' : ''}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={game.dismissCrossedPathsToast}
                    aria-label="Dismiss crossed paths toast"
                    className="nook-pill flex h-6 w-6 shrink-0 items-center justify-center bg-[var(--nook-surface-alt)] text-xs font-black text-[var(--nook-ink)]"
                  >
                    ×
                  </button>
                </div>
                {toastWaveTarget?.scoutId && !game.scout.ghost_mode && (
                  <div className="mt-2 flex items-center gap-1.5">
                    {waveBackSent?.startsWith(`cp:${toast.id}:`) ? (
                      <span className="text-[11px] font-bold text-[var(--nook-muted)]">
                        {waveBackSent.endsWith(':failed')
                          ? 'Wave didn’t go through'
                          : `${waveBackSent.split(':').pop()} sent to ${toastWaveTarget.handle}`}
                      </span>
                    ) : (
                      <>
                        <span className="text-[11px] font-bold text-[var(--nook-muted)]">
                          High-five:
                        </span>
                        {['🙌', '👋', '☕', '⚡'].map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            aria-label={`Wave ${emoji} to ${toastWaveTarget.handle}`}
                            onClick={() => sendWave(toastWaveTarget, emoji, `cp:${toast.id}`)}
                            className="nook-pill flex h-7 w-7 items-center justify-center bg-[var(--nook-surface-alt)] text-sm hover:bg-[var(--nook-amber)]"
                          >
                            {emoji}
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {wave && (
              <div
                role="status"
                className="nook-card pointer-events-auto flex items-center justify-between gap-2 bg-[var(--nook-surface)] px-3 py-2.5 ring-2 ring-[var(--nook-amber)]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-amber)] text-base">
                    {wave.emoji}
                  </span>
                  <div className="min-w-0">
                    <p className="font-mono-tabular text-[10px] font-black tracking-wider text-[var(--nook-muted)]">
                      WAVE
                    </p>
                    <p className="truncate text-xs font-extrabold text-[var(--nook-ink)]">
                      {`${wave.fromAvatar} ${wave.fromHandle} waved ${wave.emoji}`}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {!game.scout.ghost_mode &&
                    (waveBackSent?.startsWith(`w:${wave.id}:`) ? (
                      <span className="text-[11px] font-bold text-[var(--nook-muted)]">
                        {waveBackSent.endsWith(':failed') ? 'Failed' : 'Sent!'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          sendWave(
                            { scoutId: wave.fromScoutId, handle: wave.fromHandle },
                            '👋',
                            `w:${wave.id}`,
                          )
                        }
                        className="nook-pill bg-[var(--nook-accent)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--nook-accent-ink)]"
                      >
                        👋 Wave back
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={game.dismissIncomingWave}
                    aria-label="Dismiss wave"
                    className="nook-pill flex h-6 w-6 items-center justify-center bg-[var(--nook-surface-alt)] text-xs font-black text-[var(--nook-ink)]"
                  >
                    ×
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Error Alert Banner */}
        {game.error && (
          <div className="px-3 pt-2">
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-amber)]/25 px-3 py-2 text-xs font-bold text-[var(--nook-ink)] shadow-[0_2px_0_var(--nook-shadow)]"
            >
              <span className="min-w-0 flex-1 break-words">{game.error}</span>
              <button
                type="button"
                onClick={game.clearError}
                aria-label="Dismiss error"
                className="nook-pill flex h-6 w-6 shrink-0 items-center justify-center bg-[var(--nook-surface)] text-xs font-black text-[var(--nook-ink)]"
              >
                ×
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Main Content */}
        <main className="flex-1 px-3 pb-28 pt-3">{children}</main>

        {/* Sticky Bottom Tactile Dock */}
        <nav
          aria-label="Primary navigation"
          className="pointer-events-none sticky bottom-3 z-30 mt-auto px-3 pb-2"
        >
          <div className="nook-card pointer-events-auto flex items-center justify-between gap-1 rounded-full px-2 py-1.5">
            {DOCK_TABS.map((tab) => {
              const active = game.activeTab === tab.id;

              if (tab.id === 'camera') {
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-label="Open Camera Shutter"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => game.setActiveTab('camera')}
                    className={`-mt-6 flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-full border-2 border-[var(--nook-border)] bg-[var(--nook-accent)] text-[var(--nook-accent-ink)] shadow-[0_4px_0_var(--nook-shadow)] transition-transform active:translate-y-0.5 ${
                      active ? 'ring-2 ring-[var(--nook-ink)] ring-offset-2 ring-offset-[var(--nook-surface)]' : ''
                    }`}
                  >
                    <NookIcon
                      name="shutter"
                      size={24}
                      className="[&_circle]:stroke-current"
                    />
                  </button>
                );
              }

              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => game.setActiveTab(tab.id)}
                  className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1.5 py-1.5 text-[10px] font-extrabold transition-colors ${
                    active
                      ? 'bg-[var(--nook-ink)] text-[var(--nook-surface)] shadow-[0_2px_0_var(--nook-shadow)]'
                      : 'text-[var(--nook-muted)] hover:text-[var(--nook-ink)]'
                  }`}
                >
                  <NookIcon name={tab.icon} size={18} />
                  <span className="leading-none">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <OnboardingSheet
          game={game}
          open={game.showOnboarding || guideOpen}
          onClose={handleCloseGuide}
        />
      </div>
    </div>
  );
}
