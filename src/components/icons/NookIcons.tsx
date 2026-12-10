import type { GemCategory } from '../../types/nook';

export type NookIconName =
  | 'nook-pin'
  | 'radar'
  | 'shutter'
  | 'trail'
  | 'passport'
  | 'crown'
  | 'flare'
  | 'crossed'
  | 'ghost'
  | 'compass'
  | 'fog-clear'
  | 'detour-up'
  | 'alley'
  | 'espresso'
  | 'mural'
  | 'courtyard'
  | 'bookshop'
  | 'rooftop'
  | 'street-cat'
  | 'noodles'
  | 'quirky-spot'
  | 'golden-hr'
  | 'first-find'
  | 'no-traps';

interface NookIconProps {
  name: NookIconName;
  className?: string;
  size?: number;
}

export function NookIcon({ name, className = '', size = 20 }: NookIconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true as const,
  };

  switch (name) {
    case 'nook-pin':
      return (
        <svg {...common}>
          <path d="M5 19V9a4 4 0 0 1 4-4h10" />
          <circle cx="15" cy="15" r="4" fill="var(--nook-accent)" fillOpacity="0.28" stroke="var(--nook-accent)" />
        </svg>
      );
    case 'radar':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" fill="var(--nook-moss)" fillOpacity="0.18" />
          <circle cx="12" cy="12" r="5" />
          <path d="M12 12l5-5" stroke="var(--nook-accent)" />
          <circle cx="12" cy="12" r="1.5" fill="var(--nook-accent)" stroke="none" />
        </svg>
      );
    case 'shutter':
      return (
        <svg {...common}>
          <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
          <circle cx="12" cy="12" r="4" fill="var(--nook-accent)" fillOpacity="0.28" stroke="var(--nook-accent)" />
        </svg>
      );
    case 'trail':
      return (
        <svg {...common}>
          <circle cx="6" cy="18" r="2.2" />
          <path d="M8 17c3 0 2-5 5-5s2-5 5-5" strokeDasharray="2.5 2.5" />
          <path d="M18 4l3 2-3 2V4z" fill="var(--nook-accent)" stroke="var(--nook-accent)" />
          <path d="M18 4v6" />
        </svg>
      );
    case 'passport':
      return (
        <svg {...common}>
          <rect x="5" y="4" width="14" height="16" rx="2" fill="var(--nook-amber)" fillOpacity="0.24" />
          <path d="M9 4v16" />
          <circle cx="14" cy="11" r="2.2" stroke="var(--nook-accent)" />
          <path d="M12.5 16h3" />
        </svg>
      );
    case 'crown':
      return (
        <svg {...common}>
          <path d="M4 17l2-9 6 4 6-4 2 9H4z" fill="var(--nook-amber)" fillOpacity="0.32" />
          <path d="M5 20h14" />
          <circle cx="12" cy="6" r="1.3" fill="var(--nook-accent)" stroke="none" />
        </svg>
      );
    case 'flare':
      return (
        <svg {...common}>
          <path
            d="M12 3l2.1 5.2L19.5 9l-4 3.7 1 5.3-4.5-2.6L7.5 18l1-5.3-4-3.7 5.4-.8L12 3z"
            fill="var(--nook-amber)"
            fillOpacity="0.35"
            stroke="var(--nook-accent)"
          />
        </svg>
      );
    case 'crossed':
      return (
        <svg {...common}>
          <ellipse cx="8.5" cy="14" rx="2.5" ry="4" transform="rotate(-15 8.5 14)" fill="var(--nook-dusk)" fillOpacity="0.28" />
          <ellipse cx="15.5" cy="10" rx="2.5" ry="4" transform="rotate(15 15.5 10)" fill="var(--nook-accent)" fillOpacity="0.28" />
          <path d="M12 5v2M12 17v2" stroke="var(--nook-accent)" />
        </svg>
      );
    case 'ghost':
      return (
        <svg {...common}>
          <path d="M6 19v-7a6 6 0 0 1 12 0v7l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 19z" fill="var(--nook-dusk)" fillOpacity="0.22" />
          <circle cx="10" cy="11.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="14" cy="11.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'compass':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5" fill="var(--nook-accent)" fillOpacity="0.35" stroke="var(--nook-accent)" />
        </svg>
      );
    case 'fog-clear':
      return (
        <svg {...common}>
          <path d="M7 18a4 4 0 0 1-.4-7.9A5.5 5.5 0 0 1 17 9a3.5 3.5 0 0 1 .5 6.9H7z" fill="var(--nook-moss)" fillOpacity="0.22" />
          <path d="M17 5l1.5-1.5M20 8h2" stroke="var(--nook-accent)" />
        </svg>
      );
    case 'detour-up':
      return (
        <svg {...common}>
          <path d="M12 4l6 6h-4v9h-4v-9H6l6-6z" fill="var(--nook-moss)" fillOpacity="0.3" stroke="var(--nook-moss)" />
        </svg>
      );
    case 'alley':
      return (
        <svg {...common}>
          <path d="M5 20V11a7 7 0 0 1 14 0v9" fill="var(--nook-accent)" fillOpacity="0.22" />
          <path d="M9 20v-7a3 3 0 0 1 6 0v7" />
          <path d="M3 20h18" />
        </svg>
      );
    case 'espresso':
      return (
        <svg {...common}>
          <path d="M5 10h11v5a5 5 0 0 1-11 0v-5z" fill="var(--nook-amber)" fillOpacity="0.3" />
          <path d="M16 11h2a2 2 0 0 1 0 4h-2" />
          <path d="M9 6c0-1 1-1.5 1-2.5M12 6c0-1 1-1.5 1-2.5" stroke="var(--nook-accent)" />
        </svg>
      );
    case 'mural':
      return (
        <svg {...common}>
          <rect x="8" y="9" width="8" height="11" rx="2" fill="var(--nook-dusk)" fillOpacity="0.24" />
          <path d="M10 9V6h4v3" />
          <path d="M14 5l4-1M15 7l4 1" stroke="var(--nook-accent)" />
        </svg>
      );
    case 'courtyard':
      return (
        <svg {...common}>
          <path d="M6 19c0-7 5-13 13-13 0 8-6 13-13 13z" fill="var(--nook-moss)" fillOpacity="0.28" stroke="var(--nook-moss)" />
          <path d="M6 19l6-6" />
        </svg>
      );
    case 'bookshop':
      return (
        <svg {...common}>
          <path d="M4 6a2 2 0 0 1 2-2h5v16H6a2 2 0 0 1-2-2V6z" fill="var(--nook-amber)" fillOpacity="0.26" />
          <path d="M20 6a2 2 0 0 0-2-2h-5v16h5a2 2 0 0 0 2-2V6z" />
        </svg>
      );
    case 'rooftop':
      return (
        <svg {...common}>
          <path d="M4 19h16v-7l-4-3-4 3-4-3-4 3v7z" fill="var(--nook-dusk)" fillOpacity="0.24" />
          <path d="M4 19h16" />
          <circle cx="12" cy="5" r="1.5" stroke="var(--nook-accent)" />
        </svg>
      );
    case 'street-cat':
      return (
        <svg {...common}>
          <path d="M6 18v-7L8 6l3 2h2l3-2 2 5v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" fill="var(--nook-accent)" fillOpacity="0.28" />
          <circle cx="10" cy="13" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="14" cy="13" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'noodles':
      return (
        <svg {...common}>
          <path d="M4 12h16a8 8 0 0 1-16 0z" fill="var(--nook-amber)" fillOpacity="0.3" />
          <path d="M8 20h8" />
          <path d="M12 12l6-7M15 12l5-5" stroke="var(--nook-accent)" />
        </svg>
      );
    case 'quirky-spot':
      return (
        <svg {...common}>
          <rect x="7" y="15" width="10" height="5" rx="1" fill="var(--nook-dusk)" fillOpacity="0.22" />
          <path d="M10 15v-5a2 2 0 0 1 4 0v5" />
          <circle cx="12" cy="6" r="2" />
        </svg>
      );
    case 'golden-hr':
      return (
        <svg {...common}>
          <path d="M7 16a5 5 0 0 1 10 0" fill="var(--nook-amber)" fillOpacity="0.35" stroke="var(--nook-accent)" />
          <path d="M3 16h18M12 5v2M5.6 9.6l1.4 1.4M18.4 9.6L17 11" />
        </svg>
      );
    case 'first-find':
      return (
        <svg {...common}>
          <path d="M6 20V5" />
          <path d="M6 5h10l-2 4 2 4H6" fill="var(--nook-moss)" fillOpacity="0.3" stroke="var(--nook-moss)" />
        </svg>
      );
    case 'no-traps':
      return (
        <svg {...common}>
          <rect x="4" y="7" width="16" height="12" rx="2" fill="var(--nook-accent)" fillOpacity="0.2" />
          <circle cx="12" cy="13" r="3" />
          <path d="M4 4l16 16" stroke="var(--nook-accent)" />
        </svg>
      );
  }
}

export function categoryToIcon(category: GemCategory): NookIconName {
  return category;
}
