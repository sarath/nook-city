import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  DEVICE_FINISHES,
  type DeviceFinish,
  type HelloSignal,
  type RealtimeConnectionState,
} from '../types/hello';
import type { SendHelloInput } from '../hooks/useRealtimeHellos';
import {
  FINISH_THEMES,
  formatRelativeTime,
  getConnectionStatusMeta,
} from './finishTheme';

interface RealtimePulseFeedProps {
  signals: HelloSignal[];
  status: RealtimeConnectionState;
  loading: boolean;
  sending: boolean;
  error: string | null;
  lastEventAt: string | null;
  selectedFinish: DeviceFinish;
  onSelectFinish: (finish: DeviceFinish) => void;
  onSendHello: (input: SendHelloInput) => Promise<boolean>;
  onRefresh: () => Promise<void>;
}

const MAX_NAME_LENGTH = 40;
const MAX_MESSAGE_LENGTH = 140;

export function RealtimePulseFeed({
  signals,
  status,
  loading,
  sending,
  error,
  lastEventAt,
  selectedFinish,
  onSelectFinish,
  onSendHello,
  onRefresh,
}: RealtimePulseFeedProps) {
  const [senderName, setSenderName] = useState('');
  const [message, setMessage] = useState('');
  const [localValidationError, setLocalValidationError] = useState<string | null>(
    null,
  );
  const [justSent, setJustSent] = useState(false);
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(
    () => new Set(),
  );

  const knownIdsRef = useRef<Set<string>>(new Set());
  const hasInitializedRef = useRef(false);

  // Track newly arrived signals after initial hydration for subtle arrival animation
  useEffect(() => {
    const currentIds = new Set(signals.map((signal) => signal.id));

    if (!hasInitializedRef.current) {
      if (!loading) {
        knownIdsRef.current = currentIds;
        hasInitializedRef.current = true;
      }
      return;
    }

    const newlyArrived = signals
      .filter((signal) => !knownIdsRef.current.has(signal.id))
      .map((signal) => signal.id);

    knownIdsRef.current = currentIds;

    if (newlyArrived.length === 0) {
      return;
    }

    setHighlightedIds((prev) => {
      const next = new Set(prev);
      for (const id of newlyArrived) {
        next.add(id);
      }
      return next;
    });

    const timer = window.setTimeout(() => {
      setHighlightedIds((prev) => {
        const next = new Set(prev);
        for (const id of newlyArrived) {
          next.delete(id);
        }
        return next;
      });
    }, 2400);

    return () => {
      window.clearTimeout(timer);
    };
  }, [signals, loading]);

  const statusMeta = getConnectionStatusMeta(status);
  const isUnconfigured = status === 'unconfigured';
  const activeError = localValidationError ?? error;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalValidationError(null);
    setJustSent(false);

    const trimmedName = senderName.trim();
    const trimmedMessage = message.trim();

    if (!trimmedName) {
      setLocalValidationError('Please enter your name before transmitting.');
      return;
    }

    if (!trimmedMessage) {
      setLocalValidationError('Please write a short Hello message.');
      return;
    }

    const ok = await onSendHello({
      senderName: trimmedName,
      message: trimmedMessage,
      deviceFinish: selectedFinish,
    });

    if (ok) {
      setMessage('');
      setJustSent(true);
      window.setTimeout(() => {
        setJustSent(false);
      }, 3000);
    }
  }

  return (
    <section
      id="live-pulse"
      className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8"
    >
      {/* Header + Live Connection Pill */}
      <div className="flex flex-col gap-6 border-b border-white/10 pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-400">
            Live Pulse
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-5xl sm:leading-[1.08]">
            Send a wave across every screen.
          </h2>
          <p className="mt-4 text-base text-zinc-400">
            Transmit a greeting to Supabase Postgres. Open a second tab to watch
            it land instantaneously via Realtime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium ${statusMeta.pillClasses}`}
          >
            <span className="relative flex h-2 w-2">
              {statusMeta.pulse && (
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${statusMeta.dotClass}`}
                />
              )}
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${statusMeta.dotClass}`}
              />
            </span>
            <span>{statusMeta.label}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              void onRefresh();
            }}
            disabled={loading || isUnconfigured}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* Composer + Feed Grid */}
      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Composer Card */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleSubmit}
            className="sticky top-20 rounded-3xl border border-white/10 bg-zinc-950/95 p-6 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.8)] sm:p-7"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold tracking-tight text-white">
                Transmit a Hello
              </h3>
              {lastEventAt && (
                <span className="text-[11px] text-zinc-500">
                  Last pulse {formatRelativeTime(lastEventAt)}
                </span>
              )}
            </div>

            <div className="mt-6 space-y-5">
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="hello-sender-name"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Your Name
                  </label>
                  <span className="text-[11px] text-zinc-500">
                    {senderName.length}/{MAX_NAME_LENGTH}
                  </span>
                </div>
                <input
                  id="hello-sender-name"
                  name="senderName"
                  type="text"
                  maxLength={MAX_NAME_LENGTH}
                  value={senderName}
                  onChange={(event) => {
                    setSenderName(event.target.value);
                    if (localValidationError) {
                      setLocalValidationError(null);
                    }
                  }}
                  placeholder="Alex from Cupertino"
                  className="mt-2 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white placeholder:text-zinc-600 focus:border-white/30 focus:outline-none focus:ring-2 focus:ring-white/15"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="hello-message"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Message
                  </label>
                  <span className="text-[11px] text-zinc-500">
                    {message.length}/{MAX_MESSAGE_LENGTH}
                  </span>
                </div>
                <textarea
                  id="hello-message"
                  name="message"
                  rows={3}
                  maxLength={MAX_MESSAGE_LENGTH}
                  value={message}
                  onChange={(event) => {
                    setMessage(event.target.value);
                    if (localValidationError) {
                      setLocalValidationError(null);
                    }
                  }}
                  placeholder="Hello, world. Streaming live from Supabasethon One."
                  className="mt-2 w-full resize-none rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white placeholder:text-zinc-600 focus:border-white/30 focus:outline-none focus:ring-2 focus:ring-white/15"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-zinc-300">
                  Finish
                </span>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {DEVICE_FINISHES.map((finish) => {
                    const isSelected = finish.value === selectedFinish;
                    return (
                      <button
                        key={finish.value}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => onSelectFinish(finish.value)}
                        className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left text-xs font-medium transition-all ${
                          isSelected
                            ? 'border-white/40 bg-white/10 text-white'
                            : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
                          style={{ backgroundColor: finish.swatchHex }}
                        />
                        <span className="truncate">{finish.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{activeError}</span>
                </div>
              )}

              {justSent && !activeError && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>Hello wave transmitted to Realtime Postgres.</span>
                </div>
              )}

              <button
                type="submit"
                disabled={sending || isUnconfigured}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-black transition-all hover:bg-zinc-200 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
              >
                {sending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Transmitting…</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span>
                      {isUnconfigured ? 'Connect Supabase to Send' : 'Transmit Hello'}
                    </span>
                  </>
                )}
              </button>

              {isUnconfigured && (
                <p className="text-center text-[11px] leading-relaxed text-zinc-500">
                  Add <code className="text-zinc-300">VITE_SUPABASE_URL</code>{' '}
                  and{' '}
                  <code className="text-zinc-300">VITE_SUPABASE_ANON_KEY</code>{' '}
                  in <code className="text-zinc-300">.env</code> to activate live
                  transmission.
                </p>
              )}
            </div>
          </form>
        </div>

        {/* Responsive Bento Feed */}
        <div className="lg:col-span-7">
          {loading && signals.length === 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <div
                  key={index}
                  className="h-40 animate-pulse rounded-3xl border border-white/10 bg-white/[0.03] p-5"
                >
                  <div className="h-4 w-24 rounded-full bg-white/10" />
                  <div className="mt-4 h-3 w-full rounded bg-white/10" />
                  <div className="mt-2 h-3 w-2/3 rounded bg-white/10" />
                </div>
              ))}
            </div>
          ) : signals.length === 0 ? (
            <div className="flex min-h-[320px] flex-col items-center justify-center rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-zinc-300">
                <Sparkles className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-medium tracking-tight text-white">
                {isUnconfigured
                  ? 'Awaiting Supabase connection'
                  : 'No Hello signals yet'}
              </h3>
              <p className="mt-2 max-w-sm text-sm text-zinc-400">
                {isUnconfigured
                  ? 'Configure your Supabase environment variables to stream live greetings from public.hello_signals.'
                  : 'Be the first to transmit a wave. Your signal will appear here and on the device display immediately.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {signals.map((signal, index) => {
                const finishTheme =
                  FINISH_THEMES[signal.device_finish] ??
                  FINISH_THEMES['Natural Titanium'];
                const isNew = highlightedIds.has(signal.id);
                const isLatest = index === 0;

                return (
                  <article
                    key={signal.id}
                    className={`group relative overflow-hidden rounded-3xl border p-5 transition-all duration-500 ${
                      isLatest ? 'sm:col-span-2' : ''
                    } ${
                      isNew
                        ? 'animate-signal-arrive border-white/35 bg-white/[0.07]'
                        : 'border-white/10 bg-zinc-950/90 hover:border-white/20 hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/25"
                          style={{ backgroundColor: finishTheme.dotColor }}
                        />
                        <span className="truncate text-sm font-semibold tracking-tight text-white">
                          {signal.sender_name}
                        </span>
                        {isLatest && (
                          <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                            Latest
                          </span>
                        )}
                      </div>

                      <time
                        dateTime={signal.created_at}
                        className="shrink-0 text-[11px] text-zinc-500"
                      >
                        {formatRelativeTime(signal.created_at)}
                      </time>
                    </div>

                    <p
                      className={`mt-3 leading-relaxed tracking-tight text-zinc-200 ${
                        isLatest ? 'text-base sm:text-lg' : 'text-sm'
                      }`}
                    >
                      {signal.message}
                    </p>

                    <div className="mt-4 flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${finishTheme.badgeClasses}`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: finishTheme.dotColor }}
                        />
                        {signal.device_finish}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
