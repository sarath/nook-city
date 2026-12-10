import type { CityName, Coordinates, GemCategory, RarityTier } from '../types/nook';

export interface CityBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export interface TouristTrapZone {
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface CityConfig {
  name: CityName;
  country: string;
  tagline: string;
  center: Coordinates;
  bounds: CityBounds;
  districts: readonly string[];
  streetPaths: readonly string[];
  waterPath?: string;
  touristTrapZones: readonly TouristTrapZone[];
}

export const CITIES: Record<CityName, CityConfig> = {
  'New York': {
    name: 'New York',
    country: 'USA',
    tagline: 'Pocket-park waterfalls, whispering arches & basement sake bars',
    center: { lat: 40.7549, lng: -73.9790 },
    bounds: {
      minLat: 40.7455,
      maxLat: 40.7665,
      minLng: -73.9930,
      maxLng: -73.9640,
    },
    districts: [
      'Midtown East',
      'Turtle Bay',
      'Bryant Park',
      'Theater District',
      'Midtown West',
      "Hell's Kitchen",
      'Midtown South',
    ],
    // East River along the lower-right edge (Tudor City / UN shoreline)
    waterPath: 'M 266 360 L 329 285 L 360 232 L 360 360 Z',
    // Projected from real intersections: avenues run NNE at the Manhattan grid's
    // ~29° tilt, cross streets run WNW–ESE, Broadway cuts the diagonal.
    streetPaths: [
      'M 255 360 L 360 173', // 1st Ave
      'M 210 360 L 360 93', // 2nd Ave
      'M 171 360 L 360 23', // 3rd Ave
      'M 145 360 L 346 0', // Lexington Ave
      'M 122 360 L 324 0', // Park Ave
      'M 93 360 L 295 0', // Madison Ave
      'M 68 360 L 270 0', // 5th Ave
      'M 16 360 L 218 0', // 6th Ave
      'M 0 296 L 166 0', // 7th Ave
      'M 0 213 L 119 0', // 8th Ave
      'M 0 89 L 50 0', // 9th Ave
      'M 0 237 L 222 360', // 34th St
      'M 0 182 L 320 358', // 38th St
      'M 0 126 L 344 316', // 42nd St
      'M 0 69 L 360 269', // 46th St
      'M 0 14 L 360 212', // 50th St
      'M 76 0 L 360 157', // 54th St
      'M 152 0 L 360 115', // 57th St
      'M 46 360 L 61 278 L 89 138 L 129 0', // Broadway: Herald Sq → Times Sq → Columbus Circle
    ],
    touristTrapZones: [
      { name: 'Times Square Costume Gauntlet', lat: 40.7580, lng: -73.9855, radiusMeters: 130 },
      { name: 'Rockefeller Center Rink Rail', lat: 40.7587, lng: -73.9787, radiusMeters: 90 },
      { name: 'Empire State Building Line', lat: 40.7484, lng: -73.9857, radiusMeters: 90 },
    ],
  },
  Lisbon: {
    name: 'Lisbon',
    country: 'Portugal',
    tagline: 'Cobblestone stairs, azulejo corners & hidden miradouros',
    center: { lat: 38.7124, lng: -9.1335 },
    bounds: {
      minLat: 38.7075,
      maxLat: 38.7180,
      minLng: -9.1460,
      maxLng: -9.1245,
    },
    districts: ['Alfama', 'Mouraria', 'Graça', 'Bairro Alto', 'Baixa'],
    waterPath: 'M 0 318 Q 160 302 360 315 L 360 360 L 0 360 Z',
    streetPaths: [
      'M 12 72 Q 110 88 215 62 T 348 84',
      'M 8 158 Q 130 144 235 178 T 350 155',
      'M 22 238 Q 125 215 245 246 T 342 222',
      'M 64 14 Q 82 110 56 205 T 88 308',
      'M 162 10 Q 178 135 152 228 T 182 310',
      'M 262 18 Q 245 128 282 218 T 258 304',
      'M 105 92 L 210 142 L 235 204',
    ],
    touristTrapZones: [
      { name: 'Tram 28 Selfie Queue', lat: 38.7098, lng: -9.1369, radiusMeters: 165 },
      { name: 'Praça do Comércio Arch', lat: 38.7082, lng: -9.1365, radiusMeters: 160 },
    ],
  },
  Kyoto: {
    name: 'Kyoto',
    country: 'Japan',
    tagline: 'Cedar tea lanes, moss stone lanterns & quiet canal alleys',
    center: { lat: 35.0042, lng: 135.7705 },
    bounds: {
      minLat: 34.9960,
      maxLat: 35.0110,
      minLng: 135.7565,
      maxLng: 135.7830,
    },
    districts: ['Nakagyo', 'Higashiyama', 'Pontocho North', 'Gion East', 'Fushimi'],
    waterPath: 'M 192 0 Q 204 160 184 360 L 208 360 Q 225 160 214 0 Z',
    streetPaths: [
      'M 14 55 L 346 58',
      'M 14 128 L 346 132',
      'M 14 206 L 346 202',
      'M 14 278 L 346 284',
      'M 72 16 L 68 338',
      'M 142 16 L 144 338',
      'M 268 16 Q 285 160 272 338',
      'M 218 148 Q 268 162 325 142',
    ],
    touristTrapZones: [
      { name: 'Main Torii Gate Crowd', lat: 34.9978, lng: 135.7745, radiusMeters: 185 },
    ],
  },
  'San Francisco': {
    name: 'San Francisco',
    country: 'USA',
    tagline: 'Hidden eucalyptus stairways, fog terraces & alley murals',
    center: { lat: 37.8006, lng: -122.4088 },
    bounds: {
      minLat: 37.7930,
      maxLat: 37.8095,
      minLng: -122.4180,
      maxLng: -122.3990,
    },
    districts: ['Telegraph Hill', 'North Beach', 'Mission', 'Russian Hill', 'Fisherman Wharf'],
    waterPath: 'M 0 0 L 360 0 L 360 44 Q 200 62 0 42 Z',
    streetPaths: [
      'M 18 86 L 344 92',
      'M 18 156 L 344 152',
      'M 18 228 L 344 234',
      'M 18 296 L 344 292',
      'M 74 58 L 78 338',
      'M 164 58 L 160 338',
      'M 258 58 L 266 338',
      'M 95 190 Q 178 162 246 196',
    ],
    touristTrapZones: [
      { name: 'Pier 39 Sea Lion Bleachers', lat: 37.8075, lng: -122.4102, radiusMeters: 185 },
    ],
  },
};

export const CITY_LIST: readonly CityName[] = ['New York', 'Lisbon', 'Kyoto', 'San Francisco'];

/** City new players start in (first entry of CITY_LIST). */
export const DEFAULT_CITY: CityName = 'New York';

export const STATUS_FLARES: readonly string[] = [
  '☕ Espresso hunt',
  '🎨 Mural run',
  '🌮 Street food trail',
  '🐈 Street cat watch',
  '🌙 Night glow',
  '📚 Indie bookshop',
];

export const GEM_CATEGORY_META: Record<
  GemCategory,
  { label: string; badge: string; gradient: string }
> = {
  alley: {
    label: 'Secret Alley',
    badge: 'ALLEY',
    gradient: 'linear-gradient(145deg, #2653EB 0%, #567DF5 55%, #F2B705 100%)',
  },
  espresso: {
    label: 'Espresso Nook',
    badge: 'ESPRESSO',
    gradient: 'linear-gradient(145deg, #25634D 0%, #3F8D6F 58%, #E5A93C 100%)',
  },
  mural: {
    label: 'Street Mural',
    badge: 'MURAL',
    gradient: 'linear-gradient(145deg, #FF5A36 0%, #F2B705 58%, #6B4EFF 100%)',
  },
  courtyard: {
    label: 'Hidden Courtyard',
    badge: 'COURTYARD',
    gradient: 'linear-gradient(145deg, #2D7A5E 0%, #74B49B 55%, #F7F3E9 100%)',
  },
  bookshop: {
    label: 'Indie Bookshop',
    badge: 'BOOKSHOP',
    gradient: 'linear-gradient(145deg, #6B4EFF 0%, #9E8BFF 58%, #FFBD1B 100%)',
  },
  rooftop: {
    label: 'Quiet Overlook',
    badge: 'ROOFTOP',
    gradient: 'linear-gradient(145deg, #171C24 0%, #2D4A6A 58%, #FF6B3D 100%)',
  },
  'street-cat': {
    label: 'Street Cat Spot',
    badge: 'STREET CAT',
    gradient: 'linear-gradient(145deg, #D96B27 0%, #F2B705 58%, #FFFDF8 100%)',
  },
  noodles: {
    label: 'Late-Night Broth',
    badge: 'NOODLES',
    gradient: 'linear-gradient(145deg, #121629 0%, #FF5A36 60%, #FFBD1B 100%)',
  },
  'quirky-spot': {
    label: 'Quirky Detail',
    badge: 'QUIRKY',
    gradient: 'linear-gradient(145deg, #57534A 0%, #8C8577 60%, #E8E1CF 100%)',
  },
};

export const RARITY_META: Record<
  RarityTier,
  { label: string; short: string; bg: string; fg: string; dashed?: boolean }
> = {
  uncharted: {
    label: '★ UNCHARTED 3x',
    short: '3x',
    bg: '#2D7A5E',
    fg: '#FFFDF8',
  },
  hidden_gem: {
    label: '● HIDDEN GEM 2x',
    short: '2x',
    bg: '#FF5A36',
    fg: '#FFFDF8',
  },
  local_pick: {
    label: '⚡ LOCAL PICK 1.5x',
    short: '1.5x',
    bg: '#F2B705',
    fg: '#1C1B18',
  },
  tourist_trap: {
    label: 'TOURIST TRAP +5',
    short: '+5',
    bg: '#E8E1CF',
    fg: '#57534A',
    dashed: true,
  },
};

export interface DemoBlipsSeed {
  id: string;
  handle: string;
  avatarEmoji: string;
  accentColor: string;
  city: CityName;
  lat: number;
  lng: number;
  statusFlare: string;
  trailBreadcrumbs: Coordinates[];
}

export const AMBIENT_EXPLORER_BLIPS: readonly DemoBlipsSeed[] = [
  {
    id: 'ambient-nyc-1',
    handle: '@mta_maya',
    avatarEmoji: '🚇',
    accentColor: '#2653EB',
    city: 'New York',
    lat: 40.7524,
    lng: -73.9772,
    statusFlare: '🌙 Night glow',
    trailBreadcrumbs: [
      { lat: 40.7516, lng: -73.9753 },
      { lat: 40.7520, lng: -73.9763 },
      { lat: 40.7524, lng: -73.9772 },
    ],
  },
  {
    id: 'ambient-nyc-2',
    handle: '@bodega_bea',
    avatarEmoji: '🐈',
    accentColor: '#F2B705',
    city: 'New York',
    lat: 40.7622,
    lng: -73.9812,
    statusFlare: '🌮 Street food trail',
    trailBreadcrumbs: [
      { lat: 40.7615, lng: -73.9791 },
      { lat: 40.7618, lng: -73.9802 },
      { lat: 40.7622, lng: -73.9812 },
    ],
  },
  {
    id: 'ambient-1',
    handle: '@mika_roam',
    avatarEmoji: '🦊',
    accentColor: '#FF5A36',
    city: 'Lisbon',
    lat: 38.7135,
    lng: -9.1312,
    statusFlare: '☕ Espresso hunt',
    trailBreadcrumbs: [
      { lat: 38.7145, lng: -9.1328 },
      { lat: 38.7140, lng: -9.1320 },
      { lat: 38.7135, lng: -9.1312 },
    ],
  },
  {
    id: 'ambient-2',
    handle: '@aya',
    avatarEmoji: '🌿',
    accentColor: '#2D7A5E',
    city: 'Lisbon',
    lat: 38.7112,
    lng: -9.1355,
    statusFlare: '🐈 Street cat watch',
    trailBreadcrumbs: [
      { lat: 38.7124, lng: -9.1369 },
      { lat: 38.7119, lng: -9.1362 },
      { lat: 38.7112, lng: -9.1355 },
    ],
  },
  {
    id: 'ambient-3',
    handle: '@teo_film',
    avatarEmoji: '📷',
    accentColor: '#6B4EFF',
    city: 'Kyoto',
    lat: 35.0052,
    lng: 135.7688,
    statusFlare: '🎨 Mural run',
    trailBreadcrumbs: [
      { lat: 35.0068, lng: 135.7670 },
      { lat: 35.0060, lng: 135.7679 },
      { lat: 35.0052, lng: 135.7688 },
    ],
  },
  {
    id: 'ambient-4',
    handle: '@hana_walk',
    avatarEmoji: '🏮',
    accentColor: '#F2B705',
    city: 'San Francisco',
    lat: 37.8009,
    lng: -122.4071,
    statusFlare: '🌙 Night glow',
    trailBreadcrumbs: [
      { lat: 37.7991, lng: -122.4090 },
      { lat: 37.8000, lng: -122.4080 },
      { lat: 37.8009, lng: -122.4071 },
    ],
  },
];
