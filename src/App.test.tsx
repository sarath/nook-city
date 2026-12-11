import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./lib/supabase', () => ({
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

describe('nook App', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem('nook_theme_v1', 'journal');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows onboarding on first load with poster & rules, switches theme to Night, updates handle, and dismisses on Start Exploring', async () => {
    const { default: App } = await import('./App');
    render(<App />);

    // Onboarding dialog visible on first load
    const dialog = screen.getByRole('dialog', { name: 'Nook Field Guide' });
    expect(dialog).toBeInTheDocument();

    // Poster & tagline & 3 rules
    expect(within(dialog).getByAltText('nook risograph field guide artwork')).toBeInTheDocument();
    expect(within(dialog).getByText('SKIP THE CROWD · FIND THE HIDDEN CITY')).toBeInTheDocument();
    expect(within(dialog).getByText('Uncharted Blocks = 3x XP')).toBeInTheDocument();
    expect(within(dialog).getByText('Tourist Traps = +5 pts')).toBeInTheDocument();
    expect(within(dialog).getByText('Trail Royalties = Passive XP')).toBeInTheDocument();

    // Switch theme via Night button -> data-theme="afterhours"
    expect(document.documentElement).toHaveAttribute('data-theme', 'journal');
    fireEvent.click(screen.getByRole('button', { name: 'Night' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'afterhours');
    expect(within(dialog).getByRole('button', { name: 'After Hours' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Edit scout handle
    const handleInput = within(dialog).getByLabelText('Scout Handle');
    fireEvent.change(handleInput, { target: { value: 'nova_scout' } });
    fireEvent.blur(handleInput);

    // Click Start Exploring to dismiss onboarding
    fireEvent.click(within(dialog).getByRole('button', { name: /Start Exploring/i }));

    expect(screen.queryByRole('dialog', { name: 'Nook Field Guide' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem('nook_onboarded_v1')).toBe('1');

    // Verify updated handle persisted in Passport
    fireEvent.click(screen.getByRole('button', { name: 'Passport' }));
    expect(screen.getByText(/🧭 @nova_scout/)).toBeInTheDocument();
  });

  it('starts in New York, navigates across all 5 tabs, and switches city (Lisbon, Kyoto, back to New York) updating gems, trails and blitz', async () => {
    window.localStorage.setItem('nook_onboarded_v1', '1');
    const { default: App } = await import('./App');
    render(<App />);

    expect(screen.getByText('nook')).toBeInTheDocument();
    const citySelect = screen.getByLabelText('Select city');
    // New York (Midtown) is the default city with its own seed
    expect(citySelect).toHaveValue('New York');
    expect(screen.getByLabelText(/New York live radar map/i)).toBeInTheDocument();
    expect(screen.getByText('Greenacre Park Waterfall')).toBeInTheDocument();
    expect(screen.getByText('Pocket Park Blitz')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trails' }));
    expect(screen.getByText('Secret Plazas of Midtown East')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Radar' }));

    fireEvent.change(citySelect, { target: { value: 'Lisbon' } });
    expect(citySelect).toHaveValue('Lisbon');

    // 1. Radar tab active initially with Lisbon gems
    expect(screen.getByText(/FOG CLEARED/i)).toBeInTheDocument();
    expect(screen.getByText('Mossy Lantern Espresso')).toBeInTheDocument();
    expect(screen.queryByText('Greenacre Park Waterfall')).not.toBeInTheDocument();

    // 2. Trails tab
    fireEvent.click(screen.getByRole('button', { name: 'Trails' }));
    expect(screen.getByRole('heading', { name: 'Mystery Trails' })).toBeInTheDocument();
    expect(screen.getByText('Back-Alley Doors & Espresso')).toBeInTheDocument();

    // 3. Open Camera Shutter tab
    fireEvent.click(screen.getByRole('button', { name: 'Open Camera Shutter' }));
    expect(screen.getByText('Arcade Viewfinder')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Snap & Develop Polaroid/i })).toBeInTheDocument();

    // 4. Passport tab
    fireEvent.click(screen.getByRole('button', { name: 'Passport' }));
    expect(screen.getByText('Collectible Sticker Book')).toBeInTheDocument();

    // 5. Board tab
    fireEvent.click(screen.getByRole('button', { name: 'Board' }));
    expect(screen.getByText('City Leaderboards')).toBeInTheDocument();

    // Switch city to Kyoto -> updates trails and radar gems
    fireEvent.change(citySelect, { target: { value: 'Kyoto' } });
    expect(citySelect).toHaveValue('Kyoto');

    fireEvent.click(screen.getByRole('button', { name: 'Trails' }));
    expect(screen.getByText('Lantern Lanes After Dusk')).toBeInTheDocument();
    expect(screen.queryByText('Back-Alley Doors & Espresso')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Radar' }));
    expect(screen.getByLabelText(/Kyoto live radar map/i)).toBeInTheDocument();
    expect(screen.getByText('Cedar Courtyard Matcha')).toBeInTheDocument();
    expect(screen.queryByText('Mossy Lantern Espresso')).not.toBeInTheDocument();
    expect(screen.getByText('After Hours Lantern Hunt')).toBeInTheDocument();

    // ...and back to New York
    fireEvent.change(citySelect, { target: { value: 'New York' } });
    expect(screen.getByLabelText(/New York live radar map/i)).toBeInTheDocument();
    expect(screen.getByText('Greenacre Park Waterfall')).toBeInTheDocument();
    expect(screen.queryByText('Cedar Courtyard Matcha')).not.toBeInTheDocument();
  });

  it('handles Radar exploration: walking N/E drops footprints and clears fog, GemDetailSheet shows the crowd meter, voting counts once, and Angle Match / Remix launch the camera in the right mode', async () => {
    window.localStorage.setItem('nook_onboarded_v1', '1');
    const { default: App } = await import('./App');
    const { container } = render(<App />);
    // New York is the default city; this flow exercises the Lisbon seed
    fireEvent.change(screen.getByLabelText('Select city'), { target: { value: 'Lisbon' } });

    const radarMap = screen.getByRole('application', {
      name: /Lisbon live radar map/i,
    });
    // My Fresh Footprints are dashed accent segments; a single starting point draws none
    const myFootprintSegments = () =>
      radarMap.querySelectorAll('line[stroke="var(--nook-accent)"]');
    expect(myFootprintSegments()).toHaveLength(0);

    const fogPct = () =>
      Number(screen.getByText(/FOG CLEARED \d+%/).textContent?.match(/(\d+)%/)?.[1]);
    const initialFog = fogPct();
    expect(initialFog).toBeGreaterThan(0);

    // Read initial distance to Mossy Lantern Espresso
    const gemButton = screen.getByRole('button', { name: /Mossy Lantern Espresso/i });
    const initialDistanceMatch = gemButton.textContent?.match(/(\d+)m/);
    expect(initialDistanceMatch).not.toBeNull();

    // Walk North and East multiple times to move player & clear more fog
    const walkNorth = screen.getByRole('button', { name: 'Walk North' });
    const walkEast = screen.getByRole('button', { name: 'Walk East' });
    fireEvent.click(walkNorth);
    fireEvent.click(walkEast);
    fireEvent.click(walkEast);

    // Each ~90m step drops a footprint -> 4 points, 3 fading segments on the SVG map
    expect(myFootprintSegments().length).toBeGreaterThanOrEqual(3);
    // Walking into new blocks clears more fog
    expect(fogPct()).toBeGreaterThan(initialFog);

    // Distance to Mossy Lantern Espresso updated after walking East/North
    const updatedGemButton = screen.getByRole('button', { name: /Mossy Lantern Espresso/i });
    const updatedDistanceMatch = updatedGemButton.textContent?.match(/(\d+)m/);
    expect(updatedDistanceMatch?.[1]).not.toBe(initialDistanceMatch?.[1]);

    // Click gem to open GemDetailSheet
    fireEvent.click(updatedGemButton);

    let detailDialog = screen.getByRole('dialog');
    expect(within(detailDialog).getByRole('heading', { name: 'Mossy Lantern Espresso' })).toBeInTheDocument();
    expect(within(detailDialog).getByText('Crowd Meter · last 7 days')).toBeInTheDocument();
    expect(within(detailDialog).getByText('2 / 10 snaps')).toBeInTheDocument();
    expect(within(detailDialog).getByRole('meter', { name: 'Crowd meter' })).toHaveAttribute(
      'aria-valuenow',
      '2',
    );
    expect(within(detailDialog).getByText(/graduates to Found Out/i)).toBeInTheDocument();

    // Worth the detour: one vote per scout (19 -> 20, royalty to the finder)
    const voteBtn = within(detailDialog).getByRole('button', { name: /Worth the detour \(19\)/i });
    fireEvent.click(voteBtn);
    await waitFor(() => {
      expect(
        within(detailDialog).getByRole('button', { name: /✓ Worth the detour \(20\)/i }),
      ).toHaveAttribute('aria-pressed', 'true');
    });
    expect(within(detailDialog).getByTestId('gem-detour-votes')).toHaveTextContent('20');
    expect(within(detailDialog).getByRole('status')).toHaveTextContent(/royalty XP sent to/i);

    // Voting again is refused and the count stays at 20
    fireEvent.click(within(detailDialog).getByRole('button', { name: /Worth the detour \(20\)/i }));
    await waitFor(() => {
      expect(within(detailDialog).getByRole('status')).toHaveTextContent(
        'You already vouched for this spot',
      );
    });
    expect(within(detailDialog).getByTestId('gem-detour-votes')).toHaveTextContent('20');

    // Click Angle Match -> switches to CameraView in matching mode
    fireEvent.click(within(detailDialog).getByRole('button', { name: /Angle Match/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Matching @gem')).toBeInTheDocument();
    expect(screen.getByText('Mossy Lantern Espresso')).toBeInTheDocument();
    expect(screen.getByText('Ghost Guide · Mossy Lantern Espresso')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Angle Match\s*\+90 XP/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(container.querySelector('canvas')).toBeInTheDocument();

    // Back on Radar, Remix on the same gem opens the camera in Remix mode
    fireEvent.click(screen.getByRole('button', { name: 'Radar' }));
    fireEvent.click(screen.getByRole('button', { name: /Mossy Lantern Espresso/i }));
    detailDialog = screen.getByRole('dialog');
    // The vote survived the round trip
    expect(
      within(detailDialog).getByRole('button', { name: /✓ Worth the detour \(20\)/i }),
    ).toBeInTheDocument();
    fireEvent.click(within(detailDialog).getByRole('button', { name: /^Remix$/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Remixing @gem')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Remix\s*\+65 night\/rain/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText(/Same spot, new mood/)).toBeInTheDocument();
  });

  it('submits Snap & Develop Polaroid with graceful canvas fallback, opens PolaroidRevealModal, and View in Passport shows new gem & updated XP', async () => {
    window.localStorage.setItem('nook_onboarded_v1', '1');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const toDataUrlSpy = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL');

    const { default: App } = await import('./App');
    render(<App />);

    // Open Camera Shutter
    fireEvent.click(screen.getByRole('button', { name: 'Open Camera Shutter' }));

    // Enter custom spot title and field note
    const titleInput = screen.getByLabelText('Spot Title');
    fireEvent.change(titleInput, { target: { value: 'Secret Fig Archway' } });
    const noteInput = screen.getByLabelText('Field Note (Optional)');
    fireEvent.change(noteInput, { target: { value: 'Quiet stone bench under figs' } });

    // Submit Snap & Develop Polaroid (gracefully handles jsdom null 2d context)
    fireEvent.click(screen.getByRole('button', { name: /Snap & Develop Polaroid/i }));

    const revealDialog = await screen.findByRole('dialog');
    expect(toDataUrlSpy).toHaveBeenCalled();
    expect(within(revealDialog).getByText('Developing Polaroid...')).toBeInTheDocument();
    expect(within(revealDialog).getByText('Secret Fig Archway')).toBeInTheDocument();
    expect(within(revealDialog).getByText('XP Breakdown')).toBeInTheDocument();

    // Advance developing timer (1450ms) -> Stamped to Passport!
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    expect(within(revealDialog).getByText('Stamped to Passport!')).toBeInTheDocument();
    const totalEarnedRow = within(revealDialog).getByText('Total Earned').parentElement;
    expect(totalEarnedRow).not.toBeNull();
    const totalEarnedMatch = totalEarnedRow?.textContent?.match(/\+(\d+)\s*XP/);
    expect(totalEarnedMatch).not.toBeNull();
    const earnedXp = Number(totalEarnedMatch?.[1]);
    expect(earnedXp).toBeGreaterThan(0);

    // Click View in Passport -> navigates to Passport with new gem & updated Total XP
    fireEvent.click(within(revealDialog).getByRole('button', { name: /View in Passport/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Collectible Sticker Book')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /My Snaps \(1\)/i })).toBeInTheDocument();
    expect(screen.getByText('Secret Fig Archway')).toBeInTheDocument();

    // Initial local scout XP is 120; verify TOTAL XP updated to 120 + earnedXp
    const expectedTotal = (120 + earnedXp).toLocaleString();
    expect(screen.getByText('TOTAL XP').parentElement).toHaveTextContent(expectedTotal);

    // The snap inks its category stamp in the sticker book; the rest stay locked
    const book = screen.getByText('Collectible Sticker Book').closest('section') as HTMLElement;
    const inked = within(book).getAllByLabelText(/: unlocked, 1 snap$/);
    expect(inked.length).toBeGreaterThanOrEqual(1);
    expect(within(book).getAllByLabelText(/: locked — /).length).toBeGreaterThan(0);
  });

  it('runs Mystery Trails & Hot/Cold flow: shows CROPPED CLUE, locked Mystery Stop, warmth meter, and advances by walking to each clue (auto-unlock) to completion', async () => {
    window.localStorage.setItem('nook_onboarded_v1', '1');
    const { default: App } = await import('./App');
    render(<App />);
    // New York is the default city; this flow exercises the Lisbon seed
    fireEvent.change(screen.getByLabelText('Select city'), { target: { value: 'Lisbon' } });

    fireEvent.click(screen.getByRole('button', { name: 'Trails' }));

    // Start first Lisbon trail ("Back-Alley Doors & Espresso", 3 stops)
    const startButtons = screen.getAllByRole('button', { name: /Start Hunt/i });
    fireEvent.click(startButtons[0]);

    const runner = screen.getByRole('region', { name: 'Active Trail Runner' });
    expect(within(runner).getByText('Stop 1 of 3')).toBeInTheDocument();
    expect(within(runner).getByText('CROPPED CLUE')).toBeInTheDocument();
    expect(within(runner).getByText('The Ivy Arch Espresso Counter')).toBeInTheDocument();
    expect(within(runner).getAllByText('??? Mystery Stop').length).toBeGreaterThanOrEqual(2);

    // Hot & Cold meter & distance readout
    const signalWarmthLabel = within(runner).getByText('Signal Warmth');
    expect(signalWarmthLabel).toBeInTheDocument();
    expect(signalWarmthLabel.parentElement).toHaveTextContent(/\d+%/);
    expect(within(runner).getByText(/\d+m (N|NE|E|SE|S|SW|W|NW)/)).toBeInTheDocument();

    // Advance Stop 1 -> Stop 2
    // Walk the simulated scout toward the clue until arrival auto-unlocks the next stop
    for (let i = 0; i < 12 && !within(runner).queryByText('Stop 2 of 3'); i++) {
      fireEvent.click(within(runner).getByRole('button', { name: /Walk closer/i }));
      await act(async () => {});
    }
    await waitFor(() => {
      expect(within(runner).getByText('Stop 2 of 3')).toBeInTheDocument();
    });
    expect(within(runner).getByText('#1 The Ivy Arch Espresso Counter')).toBeInTheDocument();
    expect(within(runner).getByText('The Marmalade Stair Guardian')).toBeInTheDocument();

    // Advance Stop 2 -> Stop 3
    // Walk the simulated scout toward the clue until arrival auto-unlocks the next stop
    for (let i = 0; i < 12 && !within(runner).queryByText('Stop 3 of 3'); i++) {
      fireEvent.click(within(runner).getByRole('button', { name: /Walk closer/i }));
      await act(async () => {});
    }
    await waitFor(() => {
      expect(within(runner).getByText('Stop 3 of 3')).toBeInTheDocument();
    });
    expect(within(runner).getByText('Cobalt Tile Sunset Arch')).toBeInTheDocument();

    // Advance Stop 3 -> Completed!
    // Walk the simulated scout toward the clue until arrival auto-unlocks the next stop
    for (let i = 0; i < 12 && !within(runner).queryByText('Completed!'); i++) {
      fireEvent.click(within(runner).getByRole('button', { name: /Walk closer/i }));
      await act(async () => {});
    }
    await waitFor(() => {
      expect(within(runner).getByText('Completed!')).toBeInTheDocument();
    });
    expect(within(runner).getByText('Trail Complete!')).toBeInTheDocument();
    expect(within(runner).getByText(/earned \+180 XP!/i)).toBeInTheDocument();
  });

  it('switches all 4 Split Leaderboards tabs (Weekly, Trailblazers, Deepest Cut, Districts) and displays YOU badge', async () => {
    window.localStorage.setItem('nook_onboarded_v1', '1');
    const { default: App } = await import('./App');
    render(<App />);
    // New York is the default city; this flow exercises the Lisbon seed
    fireEvent.change(screen.getByLabelText('Select city'), { target: { value: 'Lisbon' } });

    // First snap a gem as current scout so YOU also appears in Deepest Cut & Districts
    fireEvent.click(screen.getByRole('button', { name: 'Open Camera Shutter' }));
    fireEvent.change(screen.getByLabelText('District'), { target: { value: 'Graça' } });
    fireEvent.change(screen.getByLabelText('Spot Title'), {
      target: { value: 'Graça Limestone Terrace' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Snap & Develop Polaroid/i }));
    const revealDialog = await screen.findByRole('dialog');
    fireEvent.click(within(revealDialog).getByRole('button', { name: /Keep Exploring/i }));

    // Navigate to Board
    fireEvent.click(screen.getByRole('button', { name: 'Board' }));
    expect(screen.getByText('City Leaderboards')).toBeInTheDocument();

    // 1. Weekly (default)
    expect(screen.getByText("This Week's Explorers")).toBeInTheDocument();
    expect(screen.getByText('Resets Monday')).toBeInTheDocument();
    expect(screen.getByText('YOU')).toBeInTheDocument();
    expect(screen.getByText('@mika_roam')).toBeInTheDocument();

    // 2. Trailblazers
    fireEvent.click(screen.getByRole('button', { name: 'Trailblazers' }));
    expect(screen.getByText('Top Trailblazers')).toBeInTheDocument();
    // Trail authors score Runs × 30 + Upvotes × 25 (I haven't authored a trail, so no YOU row)
    expect(screen.getByText('Runs ×30 + Upvotes ×25')).toBeInTheDocument();
    const trailblazerScores = screen.getAllByText(/^[\d,]+ PTS$/);
    expect(trailblazerScores.length).toBeGreaterThan(0);
    const pts = trailblazerScores.map((el) => Number(el.textContent?.replace(/[^\d]/g, '')));
    expect(pts).toEqual([...pts].sort((a, b) => b - a));
    expect(screen.queryByText('YOU')).not.toBeInTheDocument();

    // 3. Deepest Cut
    fireEvent.click(screen.getByRole('button', { name: 'Deepest Cut' }));
    expect(screen.getByText('Deepest Cut', { selector: 'h3' })).toBeInTheDocument();
    expect(screen.getByText('Quality over spam')).toBeInTheDocument();
    expect(screen.getByText(/min 2 photos to rank/)).toBeInTheDocument();
    // My single snap is listed (unranked) until I log a second photo
    const myDeepestRow = screen.getByText('YOU').closest('.rounded-xl') as HTMLElement;
    expect(myDeepestRow).toHaveTextContent('1 photo · 1 more to rank');
    expect(myDeepestRow).toHaveTextContent('–');
    expect(screen.getAllByText(/^\d+\.\dx$/).length).toBeGreaterThan(0);

    // 4. Districts
    fireEvent.click(screen.getByRole('button', { name: 'Districts' }));
    expect(screen.getByText('Neighborhood Scouts')).toBeInTheDocument();
    expect(screen.getByText('Lisbon districts')).toBeInTheDocument();
    expect(screen.getByText('Alfama')).toBeInTheDocument();
    expect(screen.getByText('Graça')).toBeInTheDocument();
    expect(screen.getByText('YOU')).toBeInTheDocument();
  });
});
