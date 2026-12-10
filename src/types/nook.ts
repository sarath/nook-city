export type NookTheme = 'journal' | 'afterhours' | 'zine';

export type ActiveTab = 'radar' | 'trails' | 'camera' | 'passport' | 'board';

export type CityName = 'Lisbon' | 'Kyoto' | 'San Francisco';

export type GemCategory =
  | 'alley'
  | 'espresso'
  | 'mural'
  | 'courtyard'
  | 'bookshop'
  | 'rooftop'
  | 'street-cat'
  | 'noodles'
  | 'quirky-spot';

export type RarityTier = 'uncharted' | 'hidden_gem' | 'local_pick' | 'tourist_trap';

export type GemStatus = 'active' | 'found_out';

export type SnapMode = 'discovery' | 'angle_match' | 'remix';

export type TrailDifficulty = 'quick' | 'wander' | 'deep_cut';

export type LeaderboardTab = 'weekly' | 'trailblazers' | 'deepest_cut' | 'districts';

export type RealtimeConnectionState =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'unconfigured';

export interface Scout {
  id: string;
  client_token: string;
  handle: string;
  avatar_emoji: string;
  accent_color: string;
  city: CityName;
  ghost_mode: boolean;
  status_flare: string | null;
  flare_expires_at: string | null;
  xp_total: number;
  xp_weekly: number;
  detour_royalties: number;
  crossed_paths_count: number;
  created_at: string;
  updated_at: string;
}

export interface Gem {
  id: string;
  scout_id: string | null;
  scout_handle: string;
  title: string;
  caption: string;
  city: CityName;
  district: string;
  category: GemCategory;
  lat: number;
  lng: number;
  photo_url: string | null;
  rarity_tier: RarityTier;
  status: GemStatus;
  base_points: number;
  multiplier: number;
  vibe_tags: string[];
  bonus_points: number;
  total_xp: number;
  snap_count: number;
  detour_votes: number;
  is_first_discovery: boolean;
  created_at: string;
}

export interface GemSnap {
  id: string;
  gem_id: string;
  scout_id: string | null;
  scout_handle: string;
  mode: SnapMode;
  photo_url: string | null;
  caption: string;
  vibe_tags: string[];
  xp_awarded: number;
  created_at: string;
}

export interface TrailStop {
  id: string;
  trail_id: string;
  gem_id: string | null;
  stop_order: number;
  clue_title: string;
  clue_hint: string;
  crop_focus_x: number;
  crop_focus_y: number;
  lat: number;
  lng: number;
  photo_url: string | null;
  xp_reward: number;
}

export interface Trail {
  id: string;
  creator_scout_id: string | null;
  creator_handle: string;
  title: string;
  description: string;
  city: CityName;
  district: string;
  difficulty: TrailDifficulty;
  completion_bonus: number;
  completions_count: number;
  detour_votes: number;
  created_at: string;
  stops?: TrailStop[];
}

export interface TrailRun {
  id: string;
  trail_id: string;
  scout_id: string;
  unlocked_step: number;
  completed: boolean;
  completed_at: string | null;
  updated_at: string;
}

export interface CityBlitz {
  id: string;
  city: CityName;
  title: string;
  subtitle: string;
  bonus_multiplier: number;
  target_category: GemCategory | null;
  starts_at: string;
  ends_at: string;
  active: boolean;
}

export interface CrossedPathsEvent {
  id: string;
  city: CityName;
  scout_a_id: string | null;
  scout_a_handle: string;
  scout_b_id: string | null;
  scout_b_handle: string;
  gem_id: string | null;
  bonus_xp: number;
  emoji_wave: string;
  created_at: string;
}

export interface PresenceExplorer {
  scoutId: string;
  handle: string;
  avatarEmoji: string;
  accentColor: string;
  city: CityName;
  lat: number;
  lng: number;
  ghostMode: boolean;
  statusFlare: string | null;
  trailBreadcrumbs: Array<{ lat: number; lng: number }>;
  updatedAt: string;
}

export interface SnapAnalysisResult {
  verified: boolean;
  reason?: string;
  rarityTier: RarityTier;
  basePoints: number;
  multiplier: number;
  blitzMultiplier: number;
  bonusPoints: number;
  totalXp: number;
  vibeTags: string[];
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface SubmitSnapInput {
  title: string;
  caption: string;
  category: GemCategory;
  district: string;
  mode: SnapMode;
  targetGemId?: string;
  coords: Coordinates;
  photoDataUrl?: string | null;
  photoBlob?: Blob | null;
  brightness?: number;
  saturation?: number;
  edgeDetail?: number;
}

export interface CreateTrailInput {
  title: string;
  description: string;
  district: string;
  difficulty: TrailDifficulty;
  stops: Array<{
    gemId: string | null;
    clueTitle: string;
    clueHint: string;
    cropFocusX: number;
    cropFocusY: number;
    lat: number;
    lng: number;
    photoUrl: string | null;
  }>;
}
