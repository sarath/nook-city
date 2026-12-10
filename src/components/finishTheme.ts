import type { DeviceFinish, RealtimeConnectionState } from '../types/hello';

export interface FinishTheme {
  frameGradient: string;
  bezelRing: string;
  sideButton: string;
  ambientGlow: string;
  oledGlow: string;
  accentGradient: string;
  badgeClasses: string;
  dotColor: string;
  strokeStart: string;
  strokeEnd: string;
}

export const FINISH_THEMES: Record<DeviceFinish, FinishTheme> = {
  'Natural Titanium': {
    frameGradient:
      'linear-gradient(145deg, #d7d2c8 0%, #8f8a81 28%, #b9b3a9 55%, #736f68 82%, #ccc6bc 100%)',
    bezelRing: 'rgba(214, 209, 200, 0.32)',
    sideButton: 'bg-[#a9a399]',
    ambientGlow:
      'radial-gradient(ellipse at 50% 45%, rgba(214, 209, 200, 0.24) 0%, rgba(160, 154, 144, 0.08) 45%, transparent 74%)',
    oledGlow:
      'radial-gradient(circle at 50% 24%, rgba(214, 209, 200, 0.18) 0%, rgba(182, 177, 168, 0.05) 42%, transparent 72%)',
    accentGradient: 'from-[#e5e0d8] via-[#b6b1a8] to-[#8a857c]',
    badgeClasses: 'border-[#d6d1c8]/30 bg-[#d6d1c8]/10 text-[#e9e5de]',
    dotColor: '#d6d1c8',
    strokeStart: '#f5f2ec',
    strokeEnd: '#b6b1a8',
  },
  'Space Black': {
    frameGradient:
      'linear-gradient(145deg, #4b4b52 0%, #17171a 30%, #313136 56%, #0f0f11 84%, #3d3d43 100%)',
    bezelRing: 'rgba(161, 161, 170, 0.24)',
    sideButton: 'bg-[#2c2c30]',
    ambientGlow:
      'radial-gradient(ellipse at 50% 45%, rgba(161, 161, 170, 0.18) 0%, rgba(82, 82, 91, 0.07) 45%, transparent 74%)',
    oledGlow:
      'radial-gradient(circle at 50% 24%, rgba(228, 228, 231, 0.13) 0%, rgba(113, 113, 122, 0.05) 42%, transparent 72%)',
    accentGradient: 'from-[#f4f4f5] via-[#a1a1aa] to-[#52525b]',
    badgeClasses: 'border-white/15 bg-white/[0.06] text-zinc-200',
    dotColor: '#a1a1aa',
    strokeStart: '#ffffff',
    strokeEnd: '#71717a',
  },
  Starlight: {
    frameGradient:
      'linear-gradient(145deg, #faf6ef 0%, #c8c0b4 30%, #efe8dc 55%, #b1a89a 84%, #f4efe6 100%)',
    bezelRing: 'rgba(240, 234, 225, 0.42)',
    sideButton: 'bg-[#d8d0c3]',
    ambientGlow:
      'radial-gradient(ellipse at 50% 45%, rgba(245, 236, 220, 0.24) 0%, rgba(214, 198, 172, 0.08) 45%, transparent 74%)',
    oledGlow:
      'radial-gradient(circle at 50% 24%, rgba(247, 239, 226, 0.2) 0%, rgba(224, 210, 188, 0.06) 42%, transparent 72%)',
    accentGradient: 'from-[#fffdf9] via-[#f0eae1] to-[#c9beae]',
    badgeClasses: 'border-[#f0eae1]/35 bg-[#f0eae1]/12 text-[#f6f1ea]',
    dotColor: '#f0eae1',
    strokeStart: '#ffffff',
    strokeEnd: '#e3d8c6',
  },
  'Deep Cobalt': {
    frameGradient:
      'linear-gradient(145deg, #4b79b0 0%, #152b47 28%, #2e5686 55%, #0e1e33 84%, #3c699f 100%)',
    bezelRing: 'rgba(96, 165, 250, 0.34)',
    sideButton: 'bg-[#294c78]',
    ambientGlow:
      'radial-gradient(ellipse at 50% 45%, rgba(59, 130, 246, 0.26) 0%, rgba(30, 58, 95, 0.12) 45%, transparent 74%)',
    oledGlow:
      'radial-gradient(circle at 50% 24%, rgba(96, 165, 250, 0.22) 0%, rgba(37, 99, 235, 0.08) 44%, transparent 72%)',
    accentGradient: 'from-[#93c5fd] via-[#3b82f6] to-[#1d4ed8]',
    badgeClasses: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
    dotColor: '#60a5fa',
    strokeStart: '#dbeafe',
    strokeEnd: '#60a5fa',
  },
};

export interface ConnectionStatusMeta {
  label: string;
  shortLabel: string;
  dotClass: string;
  pillClasses: string;
  pulse: boolean;
}

export function getConnectionStatusMeta(
  status: RealtimeConnectionState,
): ConnectionStatusMeta {
  switch (status) {
    case 'connected':
      return {
        label: 'Realtime Live',
        shortLabel: 'Live',
        dotClass: 'bg-emerald-400',
        pillClasses: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
        pulse: true,
      };
    case 'connecting':
      return {
        label: 'Connecting',
        shortLabel: 'Syncing',
        dotClass: 'bg-amber-400',
        pillClasses: 'border-amber-400/25 bg-amber-400/10 text-amber-300',
        pulse: true,
      };
    case 'disconnected':
      return {
        label: 'Disconnected',
        shortLabel: 'Offline',
        dotClass: 'bg-rose-400',
        pillClasses: 'border-rose-400/25 bg-rose-400/10 text-rose-300',
        pulse: false,
      };
    case 'unconfigured':
      return {
        label: 'Not Configured',
        shortLabel: 'Standby',
        dotClass: 'bg-zinc-400',
        pillClasses: 'border-white/15 bg-white/[0.06] text-zinc-300',
        pulse: false,
      };
  }
}

export function formatRelativeTime(isoTimestamp: string): string {
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) {
    return 'Just now';
  }

  const diffSeconds = Math.round((Date.now() - parsed) / 1000);
  if (diffSeconds < 10) {
    return 'Just now';
  }
  if (diffSeconds < 60) {
    return `${diffSeconds}s ago`;
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }
  return new Date(parsed).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}
