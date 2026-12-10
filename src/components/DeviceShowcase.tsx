import { useId } from 'react';
import { Radio, Sparkles } from 'lucide-react';
import {
  DEVICE_FINISHES,
  type DeviceFinish,
  type HelloSignal,
  type RealtimeConnectionState,
} from '../types/hello';
import {
  FINISH_THEMES,
  formatRelativeTime,
  getConnectionStatusMeta,
} from './finishTheme';

interface DeviceShowcaseProps {
  selectedFinish: DeviceFinish;
  onSelectFinish: (finish: DeviceFinish) => void;
  latestSignal: HelloSignal | null;
  signalCount: number;
  connectionStatus: RealtimeConnectionState;
}

export function DeviceShowcase({
  selectedFinish,
  onSelectFinish,
  latestSignal,
  signalCount,
  connectionStatus,
}: DeviceShowcaseProps) {
  const gradientId = useId();
  const theme = FINISH_THEMES[selectedFinish];
  const statusMeta = getConnectionStatusMeta(connectionStatus);
  const selectedMeta =
    DEVICE_FINISHES.find((item) => item.value === selectedFinish) ??
    DEVICE_FINISHES[0];

  const dynamicIslandText = latestSignal
    ? `${latestSignal.sender_name}: "${latestSignal.message}"`
    : statusMeta.label;

  return (
    <div className="relative mx-auto flex w-full max-w-4xl flex-col items-center">
      {/* Radial ambient lighting matching selected device finish */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-12 -top-12 bottom-6 -z-10 transition-all duration-700"
        style={{ background: theme.ambientGlow }}
      />

      {/* Precision Titanium Device Silhouette */}
      <div className="relative mx-auto w-full max-w-[340px] sm:max-w-[372px]">
        {/* Left hardware buttons */}
        <div
          aria-hidden="true"
          className={`absolute -left-[3px] top-24 h-7 w-[3px] rounded-l-sm transition-colors duration-500 ${theme.sideButton}`}
        />
        <div
          aria-hidden="true"
          className={`absolute -left-[3px] top-36 h-12 w-[3px] rounded-l-sm transition-colors duration-500 ${theme.sideButton}`}
        />
        <div
          aria-hidden="true"
          className={`absolute -left-[3px] top-52 h-12 w-[3px] rounded-l-sm transition-colors duration-500 ${theme.sideButton}`}
        />
        {/* Right power button */}
        <div
          aria-hidden="true"
          className={`absolute -right-[3px] top-40 h-16 w-[3px] rounded-r-sm transition-colors duration-500 ${theme.sideButton}`}
        />

        {/* Titanium outer chassis */}
        <div
          className="relative rounded-[3.15rem] p-[3.5px] shadow-[0_32px_90px_-20px_rgba(0,0,0,0.95)] transition-all duration-700"
          style={{
            background: theme.frameGradient,
            boxShadow: `0 30px 90px -20px rgba(0, 0, 0, 0.92), 0 0 0 1px ${theme.bezelRing}`,
          }}
        >
          {/* Ultra-thin inner glass bezel */}
          <div className="relative overflow-hidden rounded-[2.95rem] bg-black p-[9px]">
            {/* OLED Display */}
            <div className="relative flex min-h-[540px] flex-col justify-between overflow-hidden rounded-[2.45rem] border border-white/[0.08] bg-[#040406] px-5 pb-6 pt-3.5 sm:min-h-[570px]">
              {/* OLED finish-matched ambient glow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 transition-all duration-700"
                style={{ background: theme.oledGlow }}
              />

              {/* Subtle top specular reflection */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-white/[0.06] to-transparent"
              />

              {/* Dynamic Island Live Status Pill */}
              <div className="relative z-10 flex justify-center">
                <div
                  aria-live="polite"
                  className="flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-black/95 px-3.5 py-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.8)] backdrop-blur-md transition-all duration-300"
                >
                  <span className="relative flex h-2 w-2 shrink-0">
                    {statusMeta.pulse && (
                      <span
                        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${statusMeta.dotClass}`}
                      />
                    )}
                    <span
                      className={`relative inline-flex h-2 w-2 rounded-full ${statusMeta.dotClass}`}
                    />
                  </span>
                  <span className="truncate text-[11px] font-medium tracking-tight text-zinc-200">
                    {dynamicIslandText}
                  </span>
                </div>
              </div>

              {/* Centerpiece OLED Hello Artwork */}
              <div className="relative z-10 my-auto flex flex-col items-center py-6 text-center">
                <div className="animate-oled-float flex flex-col items-center">
                  {/* Cursive geometric "hello" stroke-draw SVG */}
                  <svg
                    key={selectedFinish}
                    viewBox="0 0 360 120"
                    className="h-24 w-64 sm:h-28 sm:w-72"
                    fill="none"
                    role="img"
                    aria-label="Hello cursive welcome animation"
                  >
                    <defs>
                      <linearGradient
                        id={gradientId}
                        x1="0%"
                        y1="0%"
                        x2="100%"
                        y2="100%"
                      >
                        <stop offset="0%" stopColor={theme.strokeStart} />
                        <stop offset="100%" stopColor={theme.strokeEnd} />
                      </linearGradient>
                    </defs>
                    {/* Flowing continuous cursive "hello" stroke */}
                    <path
                      d="M 28 84 C 42 74, 62 34, 62 22 C 62 14, 52 14, 49 26 L 40 84 C 44 63, 56 50, 68 50 C 77 50, 79 59, 76 72 C 74 82, 81 86, 92 80 C 103 74, 118 66, 121 56 C 123 48, 113 46, 106 54 C 98 63, 99 82, 113 83 C 127 84, 146 66, 158 46 C 167 30, 169 17, 162 17 C 154 17, 149 34, 146 62 C 144 79, 151 85, 163 82 C 176 78, 194 56, 204 38 C 211 25, 212 17, 205 17 C 197 17, 192 35, 190 62 C 188 79, 196 85, 209 82 C 221 79, 232 68, 239 58 C 248 47, 265 47, 272 58 C 278 68, 272 84, 257 84 C 244 84, 237 72, 241 59 C 246 47, 264 47, 275 56 C 283 62, 294 60, 304 54"
                      stroke={`url(#${gradientId})`}
                      strokeWidth="5.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="hello-script-path"
                    />
                  </svg>

                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-medium tracking-wide text-zinc-300">
                    <Radio className="h-3 w-3 text-emerald-400" />
                    <span>
                      {signalCount > 0
                        ? `${signalCount} live ${signalCount === 1 ? 'signal' : 'signals'} synced`
                        : 'Ready for first signal'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Latest Greeting Shimmering on OLED Screen */}
              <div className="relative z-10 space-y-3">
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-md transition-all duration-500">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
                      <Sparkles className="h-3 w-3 text-zinc-400" />
                      {latestSignal ? latestSignal.sender_name : 'Supabasethon One'}
                    </span>
                    <span className="text-zinc-500">
                      {latestSignal
                        ? formatRelativeTime(latestSignal.created_at)
                        : 'Standby'}
                    </span>
                  </div>

                  <p className="mt-2 line-clamp-3 text-sm font-medium leading-snug tracking-tight text-white">
                    {latestSignal
                      ? `“${latestSignal.message}”`
                      : '“Say hello once. Watch it illuminate every screen in real time.”'}
                  </p>

                  <div className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-2.5 text-[10px] uppercase tracking-wider text-zinc-400">
                    <span>
                      {latestSignal ? latestSignal.device_finish : selectedFinish}
                    </span>
                    <span className="text-zinc-500">OLED Live Feed</span>
                  </div>
                </div>

                {/* Home indicator bar */}
                <div className="flex justify-center pt-1">
                  <div className="h-1 w-28 rounded-full bg-white/30" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Finish Selector */}
      <div className="mt-8 flex flex-col items-center">
        <div
          role="group"
          aria-label="Select device titanium finish"
          className="flex items-center gap-3.5 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2.5 backdrop-blur-md"
        >
          {DEVICE_FINISHES.map((finish) => {
            const isSelected = finish.value === selectedFinish;
            return (
              <button
                key={finish.value}
                type="button"
                aria-label={finish.label}
                aria-pressed={isSelected}
                onClick={() => onSelectFinish(finish.value)}
                title={`${finish.label} — ${finish.description}`}
                className={`group relative h-7 w-7 rounded-full transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  isSelected
                    ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-black'
                    : 'opacity-75 hover:scale-105 hover:opacity-100'
                }`}
                style={{ backgroundColor: finish.swatchHex }}
              >
                <span className="sr-only">{finish.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 text-center">
          <p className="text-sm font-medium tracking-tight text-white">
            {selectedMeta.label}
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">
            {selectedMeta.description}
          </p>
        </div>
      </div>
    </div>
  );
}
