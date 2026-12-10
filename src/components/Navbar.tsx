import type { RealtimeConnectionState } from '../types/hello';
import { getConnectionStatusMeta } from './finishTheme';

interface NavbarProps {
  status: RealtimeConnectionState;
}

export function Navbar({ status }: NavbarProps) {
  const statusMeta = getConnectionStatusMeta(status);

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-black/70 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a
          href="#overview"
          className="group flex items-center gap-2.5 text-sm font-medium tracking-tight text-white transition-opacity hover:opacity-90"
        >
          <span
            aria-hidden="true"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-white/[0.06] text-[11px] font-semibold tracking-tighter text-white shadow-inner"
          >
            S1
          </span>
          <span className="font-semibold tracking-tight text-zinc-100">
            Supabasethon One
          </span>
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-7 text-xs font-medium text-zinc-400 md:flex"
        >
          <a href="#overview" className="transition-colors hover:text-white">
            Overview
          </a>
          <a href="#features" className="transition-colors hover:text-white">
            Architecture
          </a>
          <a href="#live-pulse" className="transition-colors hover:text-white">
            Live Pulse
          </a>
          <a href="#diagnostics" className="transition-colors hover:text-white">
            System
          </a>
        </nav>

        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusMeta.pillClasses}`}
          >
            <span className="relative flex h-1.5 w-1.5">
              {statusMeta.pulse && (
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${statusMeta.dotClass}`}
                />
              )}
              <span
                className={`relative inline-flex h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
              />
            </span>
            <span className="hidden sm:inline">{statusMeta.label}</span>
            <span className="sm:hidden">{statusMeta.shortLabel}</span>
          </span>

          <a
            href="#live-pulse"
            className="rounded-full bg-white px-3.5 py-1.5 text-xs font-medium text-black transition-all hover:bg-zinc-200 active:scale-[0.98]"
          >
            Say Hello
          </a>
        </div>
      </div>
    </header>
  );
}
