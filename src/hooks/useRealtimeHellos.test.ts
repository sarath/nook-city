import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HelloSignal } from '../types/hello';

type PostgresChangeHandler = (payload: {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  commit_timestamp: string;
  new: Partial<HelloSignal>;
  old: Partial<HelloSignal>;
}) => void;

type SubscribeCallback = (status: string, err?: Error) => void;

function createSignal(overrides: Partial<HelloSignal> = {}): HelloSignal {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    sender_name: 'System',
    message: 'Hello, world. Designed for real-time connection.',
    device_finish: 'Natural Titanium',
    created_at: '2026-12-10T18:00:00.000Z',
    ...overrides,
  };
}

describe('useRealtimeHellos', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it('reports unconfigured when Supabase env vars are missing', async () => {
    vi.doMock('../lib/supabase', () => ({
      isSupabaseConfigured: false,
      supabase: null,
      supabaseConfigInfo: {
        isConfigured: false,
        hasUrl: false,
        hasAnonKey: false,
        host: null,
        maskedHost: null,
      },
    }));

    const { useRealtimeHellos } = await import('./useRealtimeHellos');
    const { result } = renderHook(() => useRealtimeHellos());

    expect(result.current.status).toBe('unconfigured');
    expect(result.current.loading).toBe(false);
    expect(result.current.signals).toEqual([]);

    let sent = true;
    await act(async () => {
      sent = await result.current.sendHello({
        senderName: 'Ada',
        message: 'Hello!',
        deviceFinish: 'Natural Titanium',
      });
    });

    expect(sent).toBe(false);
    expect(result.current.error).toMatch(/not configured/i);
  });

  it('fetches initial signals, handles realtime INSERT/UPDATE/DELETE with deduplication, and removes channel on unmount', async () => {
    const initialRows: HelloSignal[] = [
      createSignal({
        id: 'id-2',
        sender_name: 'Cupertino Lab',
        created_at: '2026-12-10T18:01:00.000Z',
      }),
      createSignal({
        id: 'id-1',
        sender_name: 'System',
        created_at: '2026-12-10T18:00:00.000Z',
      }),
    ];

    let changeHandler: PostgresChangeHandler | null = null;
    let subscribeHandler: SubscribeCallback | null = null;

    const mockChannel = {
      on: vi.fn((_type: string, _filter: unknown, cb: PostgresChangeHandler) => {
        changeHandler = cb;
        return mockChannel;
      }),
      subscribe: vi.fn((cb: SubscribeCallback) => {
        subscribeHandler = cb;
        return mockChannel;
      }),
    };

    const mockLimit = vi.fn().mockResolvedValue({ data: initialRows, error: null });
    const mockOrder = vi.fn(() => ({ limit: mockLimit }));
    const mockSelectFetch = vi.fn(() => ({ order: mockOrder }));

    const insertedRow = createSignal({
      id: 'id-3',
      sender_name: 'Jony',
      message: 'Precision aluminum hello.',
      device_finish: 'Space Black',
      created_at: '2026-12-10T18:02:00.000Z',
    });
    const mockSingle = vi.fn().mockResolvedValue({ data: insertedRow, error: null });
    const mockSelectInsert = vi.fn(() => ({ single: mockSingle }));
    const mockInsert = vi.fn(() => ({ select: mockSelectInsert }));

    const mockSupabase = {
      from: vi.fn(() => ({
        select: mockSelectFetch,
        insert: mockInsert,
      })),
      channel: vi.fn(() => mockChannel),
      removeChannel: vi.fn().mockResolvedValue('ok'),
    };

    vi.doMock('../lib/supabase', () => ({
      isSupabaseConfigured: true,
      supabase: mockSupabase,
      supabaseConfigInfo: {
        isConfigured: true,
        hasUrl: true,
        hasAnonKey: true,
        host: 'example.supabase.co',
        maskedHost: 'ex***le.supabase.co',
      },
    }));

    const { useRealtimeHellos } = await import('./useRealtimeHellos');
    const { result, unmount } = renderHook(() => useRealtimeHellos());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(mockOrder).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(mockLimit).toHaveBeenCalledWith(24);
    expect(result.current.signals).toEqual(initialRows);

    act(() => {
      subscribeHandler?.('SUBSCRIBED');
    });
    expect(result.current.status).toBe('connected');

    // Send a new hello and verify optimistic insertion
    let sent = false;
    await act(async () => {
      sent = await result.current.sendHello({
        senderName: '  Jony  ',
        message: '  Precision aluminum hello.  ',
        deviceFinish: 'Space Black',
      });
    });
    expect(sent).toBe(true);
    expect(mockInsert).toHaveBeenCalledWith({
      sender_name: 'Jony',
      message: 'Precision aluminum hello.',
      device_finish: 'Space Black',
    });
    expect(result.current.signals.map((s) => s.id)).toEqual(['id-3', 'id-2', 'id-1']);

    // Simulate duplicate Realtime INSERT for id-3 (must deduplicate)
    act(() => {
      changeHandler?.({
        eventType: 'INSERT',
        commit_timestamp: '2026-12-10T18:02:01.000Z',
        new: insertedRow,
        old: {},
      });
    });
    expect(result.current.signals.map((s) => s.id)).toEqual(['id-3', 'id-2', 'id-1']);
    expect(result.current.lastEventAt).toBe('2026-12-10T18:02:01.000Z');

    // Simulate Realtime UPDATE
    act(() => {
      changeHandler?.({
        eventType: 'UPDATE',
        commit_timestamp: '2026-12-10T18:03:00.000Z',
        new: { ...insertedRow, message: 'Updated hello.' },
        old: { id: 'id-3' },
      });
    });
    expect(result.current.signals[0]?.message).toBe('Updated hello.');

    // Simulate Realtime DELETE
    act(() => {
      changeHandler?.({
        eventType: 'DELETE',
        commit_timestamp: '2026-12-10T18:04:00.000Z',
        new: {},
        old: { id: 'id-2' },
      });
    });
    expect(result.current.signals.map((s) => s.id)).toEqual(['id-3', 'id-1']);

    // Unmount cleans up the channel
    unmount();
    expect(mockSupabase.removeChannel).toHaveBeenCalledWith(mockChannel);
  });
});
