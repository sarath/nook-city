import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HelloSignal } from '../types/hello';

type PostgresChangeHandler = (payload: {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  commit_timestamp: string;
  new: Partial<HelloSignal>;
  old: Partial<HelloSignal>;
}) => void;

type SubscribeCallback = (status: string, err?: Error) => void;

function mockUnconfiguredSupabase() {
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
}

function createSignal(overrides: Partial<HelloSignal> = {}): HelloSignal {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    sender_name: 'Cupertino Lab',
    message: 'Precision engineered for real-time.',
    device_finish: 'Natural Titanium',
    created_at: '2026-12-10T18:00:00.000Z',
    ...overrides,
  };
}

describe('App', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it('renders the Apple-style Hello hero headline and device showcase', async () => {
    mockUnconfiguredSupabase();
    const { default: App } = await import('../App');

    render(<App />);

    const heroHeading = screen.getByRole('heading', {
      name: /hello — supabasethon one/i,
    });
    expect(heroHeading).toBeInTheDocument();
    expect(heroHeading).toHaveTextContent('Hello.');

    expect(
      screen.getByText(/precision engineered for real-time\./i),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('img', { name: /hello cursive welcome animation/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/ready for first signal/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /say hello once\. watch it illuminate every screen in real time\./i,
      ),
    ).toBeInTheDocument();

    const finishGroup = screen.getByRole('group', {
      name: /select device titanium finish/i,
    });
    expect(
      within(finishGroup).getByRole('button', { name: 'Natural Titanium' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('updates the UI state when switching device finishes', async () => {
    mockUnconfiguredSupabase();
    const { default: App } = await import('../App');

    render(<App />);

    const finishGroup = screen.getByRole('group', {
      name: /select device titanium finish/i,
    });
    const naturalButton = within(finishGroup).getByRole('button', {
      name: 'Natural Titanium',
    });
    const cobaltButton = within(finishGroup).getByRole('button', {
      name: 'Deep Cobalt',
    });

    expect(naturalButton).toHaveAttribute('aria-pressed', 'true');
    expect(cobaltButton).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Brushed warm titanium finish')).toBeInTheDocument();

    fireEvent.click(cobaltButton);

    expect(cobaltButton).toHaveAttribute('aria-pressed', 'true');
    expect(naturalButton).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Rich sapphire-tinted blue')).toBeInTheDocument();

    // Composer finish selector stays synchronized with showcase selection
    const composerForm = screen
      .getByRole('heading', { name: /transmit a hello/i })
      .closest('form');
    expect(composerForm).not.toBeNull();

    const composerScope = within(composerForm!);
    expect(
      composerScope.getByRole('button', { name: 'Deep Cobalt' }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Selecting a finish from the composer updates the showcase too
    fireEvent.click(composerScope.getByRole('button', { name: 'Starlight' }));

    expect(
      within(finishGroup).getByRole('button', { name: 'Starlight' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByText('Soft luminous champagne silver'),
    ).toBeInTheDocument();
  });

  it('renders the Live Realtime feed gracefully when Supabase is unconfigured', async () => {
    mockUnconfiguredSupabase();
    const { default: App } = await import('../App');

    render(<App />);

    expect(screen.getAllByText('Not Configured').length).toBeGreaterThanOrEqual(
      1,
    );
    expect(
      screen.getByRole('heading', { name: /awaiting supabase connection/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /configure your supabase environment variables to stream live greetings/i,
      ),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('button', { name: /connect supabase to send/i }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: /sync/i })).toBeDisabled();
    expect(screen.getByText('Awaiting .env keys')).toBeInTheDocument();
  });

  it('renders signals, updates via Realtime, and transmits new hellos when connected', async () => {
    const initialRows: HelloSignal[] = [
      createSignal({
        id: 'signal-2',
        sender_name: 'Ada',
        message: 'Streaming from orbital titanium.',
        device_finish: 'Starlight',
        created_at: '2026-12-10T18:05:00.000Z',
      }),
      createSignal({
        id: 'signal-1',
        sender_name: 'System',
        message: 'Initial handshake online.',
        device_finish: 'Natural Titanium',
        created_at: '2026-12-10T18:00:00.000Z',
      }),
    ];

    let changeHandler: PostgresChangeHandler | null = null;
    let subscribeHandler: SubscribeCallback | null = null;

    const mockChannel = {
      on: vi.fn(
        (_type: string, _filter: unknown, cb: PostgresChangeHandler) => {
          changeHandler = cb;
          return mockChannel;
        },
      ),
      subscribe: vi.fn((cb: SubscribeCallback) => {
        subscribeHandler = cb;
        return mockChannel;
      }),
    };

    const mockLimit = vi
      .fn()
      .mockResolvedValue({ data: initialRows, error: null });
    const mockOrder = vi.fn(() => ({ limit: mockLimit }));
    const mockSelectFetch = vi.fn(() => ({ order: mockOrder }));

    const insertedRow = createSignal({
      id: 'signal-3',
      sender_name: 'Grace',
      message: 'Hello across every connected screen!',
      device_finish: 'Space Black',
      created_at: '2026-12-10T18:06:00.000Z',
    });
    const mockSingle = vi
      .fn()
      .mockResolvedValue({ data: insertedRow, error: null });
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
        host: 'demo.supabase.co',
        maskedHost: 'de***o.supabase.co',
      },
    }));

    const { default: App } = await import('../App');
    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(
        screen.getByText('Streaming from orbital titanium.'),
      ).toBeInTheDocument();
    });

    expect(screen.getByText('Initial handshake online.')).toBeInTheDocument();
    expect(screen.getByText('2 live signals synced')).toBeInTheDocument();
    expect(screen.getByText('de***o.supabase.co')).toBeInTheDocument();

    act(() => {
      subscribeHandler?.('SUBSCRIBED');
    });

    expect(screen.getAllByText('Realtime Live').length).toBeGreaterThanOrEqual(
      1,
    );
    expect(
      screen.getByText('Ada: "Streaming from orbital titanium."'),
    ).toBeInTheDocument();

    // Switch finish to Space Black and transmit a new greeting
    const finishGroup = screen.getByRole('group', {
      name: /select device titanium finish/i,
    });
    fireEvent.click(
      within(finishGroup).getByRole('button', { name: 'Space Black' }),
    );

    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: 'Grace' },
    });
    fireEvent.change(screen.getByLabelText(/message/i), {
      target: { value: 'Hello across every connected screen!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /transmit hello/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Hello across every connected screen!'),
      ).toBeInTheDocument();
    });

    expect(mockInsert).toHaveBeenCalledWith({
      sender_name: 'Grace',
      message: 'Hello across every connected screen!',
      device_finish: 'Space Black',
    });
    expect(
      screen.getByText('Hello wave transmitted to Realtime Postgres.'),
    ).toBeInTheDocument();
    expect(screen.getByText('3 live signals synced')).toBeInTheDocument();

    // Simulate incoming Realtime INSERT from another client
    act(() => {
      changeHandler?.({
        eventType: 'INSERT',
        commit_timestamp: '2026-12-10T18:07:00.000Z',
        new: createSignal({
          id: 'signal-4',
          sender_name: 'Alan',
          message: 'Realtime wave received.',
          device_finish: 'Deep Cobalt',
          created_at: '2026-12-10T18:07:00.000Z',
        }),
        old: {},
      });
    });

    expect(screen.getByText('Realtime wave received.')).toBeInTheDocument();
    expect(screen.getByText('4 live signals synced')).toBeInTheDocument();
    expect(
      screen.getByText('Alan: "Realtime wave received."'),
    ).toBeInTheDocument();

    unmount();
    expect(mockSupabase.removeChannel).toHaveBeenCalledWith(mockChannel);
  });
});
