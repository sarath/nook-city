import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    window.localStorage.setItem('nook_onboarded_v1', '1');
    window.localStorage.setItem('nook_theme_v1', 'journal');
  });

  it('renders the nook handheld shell and navigates across all 5 tabs', async () => {
    const { default: App } = await import('./App');
    render(<App />);

    expect(screen.getByText('nook')).toBeInTheDocument();
    expect(screen.getByLabelText('Select city')).toHaveValue('Lisbon');

    // Radar tab active initially
    expect(screen.getByText(/FOG CLEARED/i)).toBeInTheDocument();

    // Switch to Trails
    fireEvent.click(screen.getByRole('button', { name: /trails/i }));
    expect(screen.getByRole('heading', { name: 'Mystery Trails' })).toBeInTheDocument();

    // Switch to Shutter Camera
    fireEvent.click(screen.getByRole('button', { name: /open camera shutter/i }));
    expect(screen.getByText(/Snap & Develop Polaroid/i)).toBeInTheDocument();

    // Switch to Passport
    fireEvent.click(screen.getByRole('button', { name: /passport/i }));
    expect(screen.getByText(/Collectible Sticker Book/i)).toBeInTheDocument();

    // Switch to Board
    fireEvent.click(screen.getByRole('button', { name: /board/i }));
    expect(screen.getByText(/City Leaderboards/i)).toBeInTheDocument();
  });
});
