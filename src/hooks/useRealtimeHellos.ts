import { useCallback, useEffect, useRef, useState } from 'react';
import {
  REALTIME_SUBSCRIBE_STATES,
  type RealtimePostgresChangesPayload,
} from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  DeviceFinish,
  HelloSignal,
  RealtimeConnectionState,
} from '../types/hello';

const TABLE_NAME = 'hello_signals';
const CHANNEL_NAME = 'public:hello_signals';
const MAX_SIGNALS = 24;
const MAX_SENDER_NAME_LENGTH = 40;
const MAX_MESSAGE_LENGTH = 140;

type HelloSignalRecord = {
  [K in keyof HelloSignal]: HelloSignal[K];
};

export interface SendHelloInput {
  senderName: string;
  message: string;
  deviceFinish: DeviceFinish;
}

export interface UseRealtimeHellosResult {
  signals: HelloSignal[];
  status: RealtimeConnectionState;
  loading: boolean;
  sending: boolean;
  error: string | null;
  lastEventAt: string | null;
  sendHello: (input: SendHelloInput) => Promise<boolean>;
  refresh: () => Promise<void>;
}

function isHelloSignal(value: unknown): value is HelloSignal {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<HelloSignal>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.sender_name === 'string' &&
    typeof candidate.message === 'string' &&
    typeof candidate.device_finish === 'string' &&
    typeof candidate.created_at === 'string'
  );
}

function sortNewestFirst(items: HelloSignal[]): HelloSignal[] {
  return [...items].sort((a, b) => {
    const timeDiff = Date.parse(b.created_at) - Date.parse(a.created_at);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return b.id.localeCompare(a.id);
  });
}

function deduplicateAndLimit(items: HelloSignal[]): HelloSignal[] {
  const seen = new Set<string>();
  const unique: HelloSignal[] = [];

  for (const item of sortNewestFirst(items)) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
      if (unique.length >= MAX_SIGNALS) {
        break;
      }
    }
  }

  return unique;
}

function upsertSignal(list: HelloSignal[], incoming: HelloSignal): HelloSignal[] {
  const filtered = list.filter((item) => item.id !== incoming.id);
  return sortNewestFirst([incoming, ...filtered]).slice(0, MAX_SIGNALS);
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (
    err &&
    typeof err === 'object' &&
    'message' in err &&
    typeof (err as { message: unknown }).message === 'string'
  ) {
    return (err as { message: string }).message;
  }
  return fallback;
}

export function useRealtimeHellos(): UseRealtimeHellosResult {
  const [signals, setSignals] = useState<HelloSignal[]>([]);
  const [status, setStatus] = useState<RealtimeConnectionState>(
    isSupabaseConfigured && supabase ? 'connecting' : 'unconfigured',
  );
  const [loading, setLoading] = useState<boolean>(
    Boolean(isSupabaseConfigured && supabase),
  );
  const [sending, setSending] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);

  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) {
      if (isMountedRef.current) {
        setStatus('unconfigured');
        setLoading(false);
      }
      return;
    }

    if (isMountedRef.current) {
      setLoading(true);
      setError(null);
    }

    try {
      const { data, error: fetchError } = await supabase
        .from(TABLE_NAME)
        .select('id, sender_name, message, device_finish, created_at')
        .order('created_at', { ascending: false })
        .limit(MAX_SIGNALS);

      if (!isMountedRef.current) {
        return;
      }

      if (fetchError) {
        setError(fetchError.message);
        return;
      }

      const validRows = Array.isArray(data) ? data.filter(isHelloSignal) : [];
      setSignals(deduplicateAndLimit(validRows));
    } catch (err) {
      if (isMountedRef.current) {
        setError(getErrorMessage(err, 'Unable to load hello signals.'));
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setStatus('unconfigured');
      setLoading(false);
      return;
    }

    const client = supabase;
    let active = true;

    setStatus('connecting');
    void refresh();

    const channel = client
      .channel(CHANNEL_NAME)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: TABLE_NAME,
        },
        (payload: RealtimePostgresChangesPayload<HelloSignalRecord>) => {
          if (!active || !isMountedRef.current) {
            return;
          }

          const eventTimestamp =
            payload.commit_timestamp || new Date().toISOString();

          if (
            payload.eventType === 'INSERT' ||
            payload.eventType === 'UPDATE'
          ) {
            if (isHelloSignal(payload.new)) {
              const record = payload.new;
              setSignals((prev) => upsertSignal(prev, record));
              setLastEventAt(eventTimestamp);
            }
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as Partial<HelloSignal> | null)?.id;
            if (typeof deletedId === 'string') {
              setSignals((prev) => prev.filter((item) => item.id !== deletedId));
              setLastEventAt(eventTimestamp);
            }
          }
        },
      )
      .subscribe((subscribeStatus, subscribeError) => {
        if (!active || !isMountedRef.current) {
          return;
        }

        if (subscribeStatus === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
          setStatus('connected');
          return;
        }

        if (
          subscribeStatus === REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR ||
          subscribeStatus === REALTIME_SUBSCRIBE_STATES.TIMED_OUT ||
          subscribeStatus === REALTIME_SUBSCRIBE_STATES.CLOSED
        ) {
          setStatus('disconnected');
          if (subscribeError) {
            setError(
              getErrorMessage(
                subscribeError,
                'Realtime connection interrupted.',
              ),
            );
          }
        }
      });

    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, [refresh]);

  const sendHello = useCallback(
    async ({
      senderName,
      message,
      deviceFinish,
    }: SendHelloInput): Promise<boolean> => {
      if (!isSupabaseConfigured || !supabase) {
        if (isMountedRef.current) {
          setError(
            'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect.',
          );
        }
        return false;
      }

      const trimmedSender = senderName.trim();
      const trimmedMessage = message.trim();

      if (
        trimmedSender.length < 1 ||
        trimmedSender.length > MAX_SENDER_NAME_LENGTH
      ) {
        if (isMountedRef.current) {
          setError(
            `Sender name must be between 1 and ${MAX_SENDER_NAME_LENGTH} characters.`,
          );
        }
        return false;
      }

      if (
        trimmedMessage.length < 1 ||
        trimmedMessage.length > MAX_MESSAGE_LENGTH
      ) {
        if (isMountedRef.current) {
          setError(
            `Message must be between 1 and ${MAX_MESSAGE_LENGTH} characters.`,
          );
        }
        return false;
      }

      if (isMountedRef.current) {
        setSending(true);
        setError(null);
      }

      try {
        const { data, error: insertError } = await supabase
          .from(TABLE_NAME)
          .insert({
            sender_name: trimmedSender,
            message: trimmedMessage,
            device_finish: deviceFinish,
          })
          .select('id, sender_name, message, device_finish, created_at')
          .single();

        if (!isMountedRef.current) {
          return !insertError;
        }

        if (insertError) {
          setError(insertError.message);
          return false;
        }

        if (isHelloSignal(data)) {
          setSignals((prev) => upsertSignal(prev, data));
          setLastEventAt(data.created_at);
        }

        return true;
      } catch (err) {
        if (isMountedRef.current) {
          setError(getErrorMessage(err, 'Unable to send hello signal.'));
        }
        return false;
      } finally {
        if (isMountedRef.current) {
          setSending(false);
        }
      }
    },
    [],
  );

  return {
    signals,
    status,
    loading,
    sending,
    error,
    lastEventAt,
    sendHello,
    refresh,
  };
}
