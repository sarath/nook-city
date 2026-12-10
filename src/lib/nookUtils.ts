import { CITIES, type CityConfig } from './cities';
import type {
  CityName,
  Coordinates,
  Gem,
  GemCategory,
  SnapAnalysisResult,
  SnapMode,
} from '../types/nook';

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function compassBearingDegrees(from: Coordinates, to: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function bearingToCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8] ?? 'N';
}

export function computeHotColdMetrics(
  player: Coordinates,
  target: Coordinates,
): {
  distanceMeters: number;
  warmthPct: number;
  zoneLabel: string;
  bearingDeg: number;
  cardinal: string;
} {
  const distanceMeters = Math.round(haversineMeters(player, target));
  const clamped = Math.min(750, Math.max(0, distanceMeters));
  const warmthPct = Math.max(5, Math.min(100, Math.round((1 - clamped / 750) * 100)));

  let zoneLabel = 'COLD';
  if (distanceMeters <= 45) {
    zoneLabel = 'RIGHT HERE!';
  } else if (distanceMeters <= 120) {
    zoneLabel = 'BURNING HOT';
  } else if (distanceMeters <= 260) {
    zoneLabel = 'HOTTER';
  } else if (distanceMeters <= 460) {
    zoneLabel = 'WARM';
  }

  const bearingDeg = compassBearingDegrees(player, target);
  return {
    distanceMeters,
    warmthPct,
    zoneLabel,
    bearingDeg,
    cardinal: bearingToCardinal(bearingDeg),
  };
}

/**
 * Deterministic ~110m privacy fuzzing for live explorer presence blips.
 */
export function fuzzCoordinates(coords: Coordinates, seedKey: string): Coordinates {
  let hash = 0;
  for (let i = 0; i < seedKey.length; i++) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) | 0;
  }
  const angle = ((Math.abs(hash) % 360) * Math.PI) / 180;
  const distLat = 0.0009; // ~100m
  const distLng = 0.0011;
  return {
    lat: coords.lat + Math.sin(angle) * distLat,
    lng: coords.lng + Math.cos(angle) * distLng,
  };
}

export function coordsToMapXY(
  coords: Coordinates,
  city: CityConfig,
  width = 360,
  height = 340,
): { x: number; y: number } {
  const { minLat, maxLat, minLng, maxLng } = city.bounds;
  const nx = (coords.lng - minLng) / (maxLng - minLng);
  const ny = 1 - (coords.lat - minLat) / (maxLat - minLat);
  return {
    x: Math.max(12, Math.min(width - 12, nx * width)),
    y: Math.max(12, Math.min(height - 12, ny * height)),
  };
}

export function mapXYToCoords(
  x: number,
  y: number,
  city: CityConfig,
  width = 360,
  height = 340,
): Coordinates {
  const { minLat, maxLat, minLng, maxLng } = city.bounds;
  const nx = Math.max(0.03, Math.min(0.97, x / width));
  const ny = Math.max(0.03, Math.min(0.97, y / height));
  return {
    lat: minLat + (1 - ny) * (maxLat - minLat),
    lng: minLng + nx * (maxLng - minLng),
  };
}

export const FOG_GRID_COLS = 8;
export const FOG_GRID_ROWS = 8;

export function getFogCellKey(coords: Coordinates, city: CityName): string {
  const cfg = CITIES[city];
  const { minLat, maxLat, minLng, maxLng } = cfg.bounds;
  const col = Math.max(
    0,
    Math.min(
      FOG_GRID_COLS - 1,
      Math.floor(((coords.lng - minLng) / (maxLng - minLng)) * FOG_GRID_COLS),
    ),
  );
  const row = Math.max(
    0,
    Math.min(
      FOG_GRID_ROWS - 1,
      Math.floor((1 - (coords.lat - minLat) / (maxLat - minLat)) * FOG_GRID_ROWS),
    ),
  );
  return `${col}:${row}`;
}

export function getSurroundingFogCells(coords: Coordinates, city: CityName): string[] {
  const base = getFogCellKey(coords, city);
  const [cStr, rStr] = base.split(':');
  const col = Number(cStr);
  const row = Number(rStr);
  const cells: string[] = [];

  for (let dc = -1; dc <= 1; dc++) {
    for (let dr = -1; dr <= 1; dr++) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc >= 0 && nc < FOG_GRID_COLS && nr >= 0 && nr < FOG_GRID_ROWS) {
        cells.push(`${nc}:${nr}`);
      }
    }
  }
  return cells;
}

export function isNearTouristTrap(coords: Coordinates, city: CityName): boolean {
  const cfg = CITIES[city];
  return cfg.touristTrapZones.some(
    (zone) => haversineMeters(coords, zone) <= zone.radiusMeters,
  );
}

export function analyzeSnapLocally(params: {
  category: GemCategory;
  city: CityName;
  coords: Coordinates;
  existingGems: Gem[];
  mode: SnapMode;
  blitzMultiplier: number;
  brightness?: number;
  saturation?: number;
  edgeDetail?: number;
}): SnapAnalysisResult {
  const brightness = params.brightness ?? 0.62;
  const edgeDetail = params.edgeDetail ?? 0.58;
  const saturation = params.saturation ?? 0.65;

  if (brightness < 0.06 || edgeDetail < 0.05) {
    return {
      verified: false,
      reason: 'Frame looks too dark or blank — aim at a street corner, sign, or storefront.',
      rarityTier: 'local_pick',
      basePoints: 0,
      multiplier: 1,
      blitzMultiplier: 1,
      bonusPoints: 0,
      totalXp: 0,
      vibeTags: [],
    };
  }

  const nearTrap = isNearTouristTrap(params.coords, params.city);
  const nearbyGems = params.existingGems.filter(
    (g) => g.city === params.city && haversineMeters(params.coords, g) <= 150,
  );
  const isFirstDiscovery = params.mode === 'discovery' && nearbyGems.length === 0;

  let rarityTier: SnapAnalysisResult['rarityTier'] = 'hidden_gem';
  let basePoints = 50;
  let multiplier = 2.0;

  if (nearTrap) {
    rarityTier = 'tourist_trap';
    basePoints = 10;
    multiplier = 0.5;
  } else if (isFirstDiscovery) {
    rarityTier = 'uncharted';
    basePoints = 50;
    multiplier = 3.0;
  } else if (nearbyGems.length <= 2) {
    rarityTier = 'hidden_gem';
    basePoints = 50;
    multiplier = 2.0;
  } else {
    rarityTier = 'local_pick';
    basePoints = 50;
    multiplier = 1.5;
  }

  const vibeTags: string[] = [];
  let bonusPoints = 0;

  if (nearTrap) {
    vibeTags.push('Tourist Trap');
  } else {
    vibeTags.push('Zero tourists in frame');
    bonusPoints += 40;

    if (edgeDetail >= 0.45) {
      vibeTags.push('Hidden detail');
      bonusPoints += 25;
    }
    if (params.category === 'street-cat') {
      vibeTags.push('Street cat spotted');
      bonusPoints += 50;
    }
    if (saturation >= 0.65) {
      vibeTags.push('Golden hour');
      bonusPoints += 35;
    } else if (brightness < 0.35) {
      vibeTags.push('Night glow');
      bonusPoints += 30;
    }
    if (isFirstDiscovery) {
      vibeTags.push('First Discovery');
    }
    if (params.mode === 'angle_match') {
      vibeTags.push('Angle match');
      bonusPoints += 90;
    } else if (params.mode === 'remix') {
      vibeTags.push('Night/Weather remix');
      bonusPoints += 65;
    }
  }

  const blitz = Math.max(1, params.blitzMultiplier);
  const totalXp = nearTrap
    ? 5
    : Math.round(basePoints * multiplier * blitz) + bonusPoints;

  return {
    verified: true,
    rarityTier,
    basePoints,
    multiplier,
    blitzMultiplier: blitz,
    bonusPoints,
    totalXp,
    vibeTags,
  };
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 15) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

export function formatCountdown(endsAtIso: string): string {
  const remainingMs = Math.max(0, Date.parse(endsAtIso) - Date.now());
  const totalMin = Math.floor(remainingMs / 60000);
  const sec = Math.floor((remainingMs % 60000) / 1000);
  if (totalMin >= 60) {
    const hr = Math.floor(totalMin / 60);
    const min = totalMin % 60;
    return `${hr}h ${min}m`;
  }
  return `${totalMin}m ${sec.toString().padStart(2, '0')}s`;
}
