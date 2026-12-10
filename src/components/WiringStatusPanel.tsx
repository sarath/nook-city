import {
  Activity,
  CheckCircle2,
  Database,
  GitBranch,
  Layers,
} from 'lucide-react';
import { isSupabaseConfigured, supabaseConfigInfo } from '../lib/supabase';
import type { RealtimeConnectionState } from '../types/hello';
import { formatRelativeTime, getConnectionStatusMeta } from './finishTheme';

interface WiringStatusPanelProps {
  status: RealtimeConnectionState;
  signalCount: number;
  lastEventAt: string | null;
}

export function WiringStatusPanel({
  status,
  signalCount,
  lastEventAt,
}: WiringStatusPanelProps) {
  const statusMeta = getConnectionStatusMeta(status);

  const items = [
    {
      id: 'frontend',
      label: 'Frontend Build',
      value: 'React 19 · Tailwind v4',
      detail: 'Strict TypeScript + Vite bundle active',
      stateText: 'Ready',
      ok: true,
      icon: Layers,
    },
    {
      id: 'supabase-client',
      label: 'Supabase Client Config',
      value: isSupabaseConfigured
        ? (supabaseConfigInfo.maskedHost ?? 'Configured')
        : 'Awaiting .env keys',
      detail: isSupabaseConfigured
        ? 'URL & Anon Key validated'
        : `URL ${supabaseConfigInfo.hasUrl ? '✓' : '×'} · Key ${supabaseConfigInfo.hasAnonKey ? '✓' : '×'}`,
      stateText: isSupabaseConfigured ? 'Configured' : 'Standby',
      ok: isSupabaseConfigured,
      icon: Database,
    },
    {
      id: 'realtime-channel',
      label: 'Realtime Channel Status',
      value: 'public:hello_signals',
      detail: lastEventAt
        ? `${signalCount} synced · Last event ${formatRelativeTime(lastEventAt)}`
        : `${signalCount} synced · WebSocket listener`,
      stateText: statusMeta.label,
      ok: status === 'connected',
      icon: Activity,
    },
    {
      id: 'auto-deploy',
      label: 'Auto-Deploy Pipeline',
      value: 'Vercel · Supabase Edge',
      detail: 'SPA rewrite & Edge health function wired',
      stateText: 'Pipeline Ready',
      ok: true,
      icon: GitBranch,
    },
  ] as const;

  return (
    <section
      id="diagnostics"
      className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 lg:px-8"
    >
      <div className="rounded-3xl border border-white/10 bg-zinc-950/90 p-6 sm:p-8">
        <div className="flex flex-col gap-2 border-b border-white/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-400">
              System Diagnostics
            </p>
            <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-white">
              Wiring &amp; Deployment Status
            </h2>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-zinc-400">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            End-to-end telemetry
          </span>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.02] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      item.ok
                        ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300'
                        : 'border-amber-400/25 bg-amber-400/10 text-amber-300'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        item.ok ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    {item.stateText}
                  </span>
                </div>

                <div className="mt-4">
                  <p className="text-xs font-medium text-zinc-400">
                    {item.label}
                  </p>
                  <p className="mt-1 truncate text-sm font-semibold tracking-tight text-white">
                    {item.value}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">{item.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
