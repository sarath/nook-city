import { Cpu, Globe, Lock, Radio } from 'lucide-react';

export function FeaturesBento() {
  return (
    <section
      id="features"
      className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8"
    >
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-400">
          Architecture
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-5xl sm:leading-[1.08]">
          Engineered for instantaneous connection.
        </h2>
        <p className="mt-4 text-base leading-relaxed text-zinc-400 sm:text-lg">
          Every tap travels from titanium glass to Postgres and back across
          every open screen in milliseconds.
        </p>
      </div>

      <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-6">
        {/* Tile 1: Realtime Postgres Sync */}
        <article className="group relative overflow-hidden rounded-3xl border border-white/10 bg-zinc-950/90 p-7 transition-colors hover:border-white/20 md:col-span-4 sm:p-9">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl transition-opacity duration-500 group-hover:opacity-100"
          />
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-emerald-400">
              <Radio className="h-5 w-5" />
            </span>
            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
              postgres_changes
            </span>
          </div>

          <h3 className="mt-6 text-2xl font-semibold tracking-tight text-white">
            Realtime Postgres Sync
          </h3>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-zinc-400 sm:text-base">
            Persistent WebSockets powered by Supabase Realtime listen directly
            to <code className="text-zinc-200">public.hello_signals</code>. New
            greetings stream across every open tab and browser without polling
            or page reloads.
          </p>

          <div className="mt-8 grid grid-cols-3 gap-3 border-t border-white/10 pt-5 text-xs">
            <div>
              <p className="text-zinc-500">Protocol</p>
              <p className="mt-1 font-medium text-zinc-200">WSS Channels</p>
            </div>
            <div>
              <p className="text-zinc-500">Replica Identity</p>
              <p className="mt-1 font-medium text-zinc-200">Full Row Sync</p>
            </div>
            <div>
              <p className="text-zinc-500">Events</p>
              <p className="mt-1 font-medium text-zinc-200">INSERT · UPDATE</p>
            </div>
          </div>
        </article>

        {/* Tile 2: Instant Edge & Vercel Delivery */}
        <article className="group relative overflow-hidden rounded-3xl border border-white/10 bg-zinc-950/90 p-7 transition-colors hover:border-white/20 md:col-span-2 sm:p-9">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-12 -right-12 h-44 w-44 rounded-full bg-sky-500/10 blur-3xl"
          />
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-sky-400">
            <Globe className="h-5 w-5" />
          </span>

          <h3 className="mt-6 text-xl font-semibold tracking-tight text-white">
            Instant Edge &amp; Vercel Delivery
          </h3>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            Auto-deploy on every push. Static Vite assets distribute globally on
            Vercel Edge while Supabase handles live database state.
          </p>

          <div className="mt-7 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-medium text-zinc-300">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
            Zero-config Git push pipeline
          </div>
        </article>

        {/* Tile 3: Row-Level Security Built In */}
        <article className="group relative overflow-hidden rounded-3xl border border-white/10 bg-zinc-950/90 p-7 transition-colors hover:border-white/20 md:col-span-2 sm:p-9">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-10 -top-10 h-44 w-44 rounded-full bg-amber-400/10 blur-3xl"
          />
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-amber-300">
            <Lock className="h-5 w-5" />
          </span>

          <h3 className="mt-6 text-xl font-semibold tracking-tight text-white">
            Row-Level Security Built In
          </h3>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            Postgres RLS policies and schema constraints validate sender names,
            message lengths, and device finishes right inside the database.
          </p>

          <div className="mt-7 flex flex-wrap gap-2 text-[11px] text-zinc-300">
            <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1">
              RLS Enabled
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1">
              Checked Finishes
            </span>
          </div>
        </article>

        {/* Tile 4: Precision Titanium Experience */}
        <article className="group relative overflow-hidden rounded-3xl border border-white/10 bg-zinc-950/90 p-7 transition-colors hover:border-white/20 md:col-span-4 sm:p-9">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 right-6 h-56 w-56 rounded-full bg-white/[0.06] blur-3xl"
          />
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-zinc-200">
              <Cpu className="h-5 w-5" />
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-zinc-300">
              React 19 · Tailwind v4
            </span>
          </div>

          <h3 className="mt-6 text-2xl font-semibold tracking-tight text-white">
            Four Finishes. One Unified Pulse.
          </h3>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-zinc-400 sm:text-base">
            Selecting Natural Titanium, Space Black, Starlight, or Deep Cobalt
            re-sculpts the ambient lighting, metallic chassis, and outgoing
            signal metadata in lockstep.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            {[
              { name: 'Natural Titanium', hex: '#B6B1A8' },
              { name: 'Space Black', hex: '#1D1D1F' },
              { name: 'Starlight', hex: '#F0EAE1' },
              { name: 'Deep Cobalt', hex: '#1E3A5F' },
            ].map((item) => (
              <span
                key={item.name}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-300"
              >
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full border border-white/25"
                  style={{ backgroundColor: item.hex }}
                />
                {item.name}
              </span>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
}
