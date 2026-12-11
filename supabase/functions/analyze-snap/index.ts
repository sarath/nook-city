// analyze-snap — authoritative scoring for nook snaps.
//
// Contract (client: src/lib/camera.ts buildAnalyzeSnapRequest / parseAnalyzeSnapResponse):
//   POST { title, category, city, district, mode, targetGemId, lat, lng,
//          nearbyGemCount, nearTouristTrap, isFirstDiscovery, blitzMultiplier, hourOfDay,
//          source, similarity, targetRarityTier, targetStatus, targetSnapCount,
//          brightness, saturation, edgeDetail, contrast, warmth, highlightRatio,
//          clippedRatio, darkRatio, flatRatio }
//   200 { verified, reason?, rarityTier, basePoints, multiplier, blitzMultiplier,
//         bonusPoints, totalXp, vibeTags, bonusBreakdown, similarity,
//         isFirstDiscovery, nearbyGemCount, serverChecked }
//
// Scoring rules live in ./scoring.ts, a byte-for-byte mirror of src/lib/snapScoring.ts
// (enforced by src/lib/camera.test.ts). When the service-role env is available the
// function re-derives gem density, First Discovery, the re-snap target and the active
// City Blitz from the database instead of trusting the client.
import {
  scoreSnap,
  scoringDistanceMeters,
  summarizeNearby,
  type CaptureSourceKind,
  type NearbySummary,
  type ScoringGem,
  type ScoringSnapMode,
  type ScoringTarget,
} from './scoring.ts';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface AnalyzeSnapRequest {
  title?: string;
  category?: string;
  city?: string;
  district?: string;
  mode?: ScoringSnapMode;
  targetGemId?: string | null;
  lat?: number;
  lng?: number;
  nearbyGemCount?: number;
  nearTouristTrap?: boolean;
  isFirstDiscovery?: boolean;
  blitzMultiplier?: number;
  hourOfDay?: number;
  source?: CaptureSourceKind | null;
  similarity?: number | null;
  targetRarityTier?: string | null;
  targetStatus?: string | null;
  targetSnapCount?: number | null;
  brightness?: number;
  saturation?: number;
  edgeDetail?: number;
  contrast?: number | null;
  warmth?: number | null;
  highlightRatio?: number | null;
  clippedRatio?: number | null;
  darkRatio?: number | null;
  flatRatio?: number | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

async function restGet<T>(path: string): Promise<T | null> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Tourist-trap zones (mirror of touristTrapZones in src/lib/cities.ts). Checked here
// too so a client cannot dodge the flat +5 by sending nearTouristTrap=false.
const TOURIST_TRAP_ZONES: Record<string, { lat: number; lng: number; radiusMeters: number }[]> = {
  'New York': [
    { lat: 40.758, lng: -73.9855, radiusMeters: 130 },
    { lat: 40.7587, lng: -73.9787, radiusMeters: 90 },
    { lat: 40.7484, lng: -73.9857, radiusMeters: 90 },
  ],
  Lisbon: [
    { lat: 38.7098, lng: -9.1369, radiusMeters: 165 },
    { lat: 38.7082, lng: -9.1365, radiusMeters: 160 },
  ],
  Kyoto: [{ lat: 34.9978, lng: 135.7745, radiusMeters: 185 }],
  'San Francisco': [{ lat: 37.8075, lng: -122.4102, radiusMeters: 185 }],
};

function inTouristTrapZone(city: string, lat?: number, lng?: number): boolean {
  if (lat === undefined || lng === undefined) return false;
  return (TOURIST_TRAP_ZONES[city] ?? []).some(
    (z) => scoringDistanceMeters({ lat, lng }, z) <= z.radiusMeters,
  );
}

interface BlitzRow {
  bonus_multiplier: number;
  target_category: string | null;
  ends_at: string;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  let payload: AnalyzeSnapRequest;
  try {
    payload = (await req.json()) as AnalyzeSnapRequest;
  } catch {
    return json({ error: 'Invalid snap payload' }, 400);
  }

  const mode: ScoringSnapMode =
    payload.mode === 'angle_match' || payload.mode === 'remix' ? payload.mode : 'discovery';
  const category = String(payload.category ?? 'alley');
  const district = String(payload.district ?? '');
  const city = String(payload.city ?? '');
  const lat = num(payload.lat);
  const lng = num(payload.lng);
  const targetGemId = mode === 'discovery' ? null : (payload.targetGemId ?? null);

  // Client-reported context (fallback when the DB is unreachable).
  let nearby: NearbySummary = {
    nearbyGemCount: Math.max(0, Math.floor(num(payload.nearbyGemCount) ?? 0)),
    crowded: false,
    isFirstDiscovery: mode === 'discovery' && Boolean(payload.isFirstDiscovery),
  };
  nearby.crowded = nearby.nearbyGemCount >= 6;
  let target: ScoringTarget | null =
    mode === 'discovery'
      ? null
      : {
          rarity_tier: payload.targetRarityTier ?? undefined,
          status: payload.targetStatus ?? undefined,
          snap_count: num(payload.targetSnapCount),
        };
  let blitzMultiplier = Math.max(1, Math.min(3, num(payload.blitzMultiplier) ?? 1));
  let serverChecked = false;

  if (city && lat !== undefined && lng !== undefined) {
    const enc = encodeURIComponent(city);
    const [gems, blitzes] = await Promise.all([
      restGet<ScoringGem[]>(
        `gems?select=id,lat,lng,category,district,status,rarity_tier,snap_count&city=eq.${enc}&limit=2000`,
      ),
      restGet<BlitzRow[]>(
        `city_blitzes?select=bonus_multiplier,target_category,ends_at&city=eq.${enc}&active=is.true`,
      ),
    ]);
    if (Array.isArray(gems)) {
      serverChecked = true;
      nearby = summarizeNearby(gems, { lat, lng, category, district, mode, targetGemId });
      if (targetGemId) {
        const t = gems.find((g) => g.id === targetGemId);
        if (t) target = { rarity_tier: t.rarity_tier, status: t.status, snap_count: t.snap_count };
      }
    }
    // A successful (even empty) read is authoritative: no live blitz means 1x.
    if (Array.isArray(blitzes)) {
      const now = Date.now();
      const live = blitzes.find(
        (b) =>
          Date.parse(b.ends_at) > now && (!b.target_category || b.target_category === category),
      );
      blitzMultiplier = live ? Math.max(1, Number(live.bonus_multiplier) || 1) : 1;
    }
  }

  const result = scoreSnap({
    category,
    mode,
    hourOfDay: num(payload.hourOfDay) ?? new Date().getUTCHours(),
    metrics: {
      brightness: num(payload.brightness),
      saturation: num(payload.saturation),
      edgeDetail: num(payload.edgeDetail),
      contrast: num(payload.contrast),
      warmth: num(payload.warmth),
      highlightRatio: num(payload.highlightRatio),
      clippedRatio: num(payload.clippedRatio),
      darkRatio: num(payload.darkRatio),
      flatRatio: num(payload.flatRatio),
    },
    source:
      payload.source === 'live' || payload.source === 'upload' || payload.source === 'scene'
        ? payload.source
        : undefined,
    nearTouristTrap: Boolean(payload.nearTouristTrap) || inTouristTrapZone(city, lat, lng),
    nearby,
    target,
    blitzMultiplier,
    similarity: num(payload.similarity) ?? null,
  });

  return json({ ...result, serverChecked });
});
