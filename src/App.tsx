import { useState } from 'react';
import { ArrowDownRight, Sparkles } from 'lucide-react';
import { DeviceShowcase } from './components/DeviceShowcase';
import { FeaturesBento } from './components/FeaturesBento';
import { Navbar } from './components/Navbar';
import { RealtimePulseFeed } from './components/RealtimePulseFeed';
import { WiringStatusPanel } from './components/WiringStatusPanel';
import { useRealtimeHellos } from './hooks/useRealtimeHellos';
import type { DeviceFinish } from './types/hello';

export function App() {
  const [selectedFinish, setSelectedFinish] =
    useState<DeviceFinish>('Natural Titanium');

  const {
    signals,
    status,
    loading,
    sending,
    error,
    lastEventAt,
    sendHello,
    refresh,
  } = useRealtimeHellos();

  const latestSignal = signals[0] ?? null;

  return (
    <div className="min-h-screen bg-black text-zinc-100 selection:bg-white/20 selection:text-white">
      <Navbar status={status} />

      <main>
        {/* Hero Section */}
        <section
          id="overview"
          className="relative overflow-hidden border-b border-white/10 pb-20 pt-14 sm:pb-28 sm:pt-20"
        >
          {/* Subtle top obsidian vignette */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.08),transparent_70%)]"
          />

          <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1 text-xs font-medium text-zinc-300">
                <Sparkles className="h-3.5 w-3.5 text-zinc-300" />
                <span>Introducing Supabasethon One</span>
              </div>

              <h1
                aria-label="Hello — Supabasethon One"
                className="hello-gradient-text mt-6 text-6xl font-semibold tracking-tight sm:text-8xl sm:leading-[0.98]"
              >
                Hello.
              </h1>

              <p className="mx-auto mt-6 max-w-xl text-xl font-medium tracking-tight text-zinc-200 sm:text-2xl">
                Supabasethon One.{' '}
                <span className="text-zinc-400">
                  Precision engineered for real-time.
                </span>
              </p>

              <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-zinc-400 sm:text-base">
                Titanium craft meets instant Postgres WebSockets. Choose your
                finish, transmit a greeting, and watch every connected screen
                light up together.
              </p>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <a
                  href="#live-pulse"
                  className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-black transition-all hover:bg-zinc-200 active:scale-[0.98]"
                >
                  <span>Transmit a Hello</span>
                  <ArrowDownRight className="h-4 w-4" />
                </a>
                <a
                  href="#features"
                  className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.03] px-6 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:border-white/30 hover:bg-white/[0.07]"
                >
                  Explore architecture
                </a>
              </div>
            </div>

            {/* Interactive Device Showcase */}
            <div className="mt-14 sm:mt-16">
              <DeviceShowcase
                selectedFinish={selectedFinish}
                onSelectFinish={setSelectedFinish}
                latestSignal={latestSignal}
                signalCount={signals.length}
                connectionStatus={status}
              />
            </div>
          </div>
        </section>

        {/* Features Bento Grid */}
        <FeaturesBento />

        {/* Live Realtime Composer & Bento Feed */}
        <RealtimePulseFeed
          signals={signals}
          status={status}
          loading={loading}
          sending={sending}
          error={error}
          lastEventAt={lastEventAt}
          selectedFinish={selectedFinish}
          onSelectFinish={setSelectedFinish}
          onSendHello={sendHello}
          onRefresh={refresh}
        />

        {/* Wiring & Deployment Diagnostics */}
        <WiringStatusPanel
          status={status}
          signalCount={signals.length}
          lastEventAt={lastEventAt}
        />
      </main>

      <footer className="border-t border-white/10 bg-black py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-zinc-500 sm:flex-row sm:px-6 lg:px-8">
          <p className="font-medium text-zinc-400">
            Supabasethon One — Hello Reveal
          </p>
          <p>
            Built with React, Tailwind CSS, and Supabase Realtime Postgres.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default App;
