const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface AnalyzeSnapRequest {
  title?: string;
  category?: string;
  city?: string;
  mode?: 'discovery' | 'angle_match' | 'remix';
  nearbyGemCount?: number;
  nearTouristTrap?: boolean;
  isFirstDiscovery?: boolean;
  blitzMultiplier?: number;
  brightness?: number;
  saturation?: number;
  edgeDetail?: number;
  hourOfDay?: number;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const payload = (await req.json()) as AnalyzeSnapRequest;
    const mode = payload.mode ?? 'discovery';
    const nearbyGemCount = Number(payload.nearbyGemCount ?? 0);
    const nearTouristTrap = Boolean(payload.nearTouristTrap);
    const isFirstDiscovery = Boolean(payload.isFirstDiscovery);
    const blitzMultiplier = Math.max(1, Number(payload.blitzMultiplier ?? 1));
    const brightness = Number(payload.brightness ?? 0.58);
    const saturation = Number(payload.saturation ?? 0.62);
    const edgeDetail = Number(payload.edgeDetail ?? 0.55);
    const hourOfDay = Number(payload.hourOfDay ?? new Date().getUTCHours());

    // Lightweight anti-cheat scene verification (rejects pitch-black pockets or flat frames)
    const verified = brightness >= 0.06 && edgeDetail >= 0.05;
    if (!verified) {
      return new Response(
        JSON.stringify({
          verified: false,
          reason: 'Frame looks too dark or flat — point at an outdoor detail or local spot.',
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      );
    }

    let rarityTier: 'uncharted' | 'hidden_gem' | 'local_pick' | 'tourist_trap' = 'hidden_gem';
    let basePoints = 50;
    let multiplier = 2.0;

    if (nearTouristTrap) {
      rarityTier = 'tourist_trap';
      basePoints = 10;
      multiplier = 0.5;
    } else if (nearbyGemCount === 0 && isFirstDiscovery) {
      rarityTier = 'uncharted';
      basePoints = 50;
      multiplier = 3.0;
    } else if (nearbyGemCount <= 2) {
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

    if (nearTouristTrap) {
      vibeTags.push('Tourist Trap');
    } else {
      vibeTags.push('Zero tourists in frame');
      bonusPoints += 40;

      if (edgeDetail >= 0.45) {
        vibeTags.push('Hidden detail');
        bonusPoints += 25;
      }

      if (payload.category === 'street-cat') {
        vibeTags.push('Street cat spotted');
        bonusPoints += 50;
      }

      if ((hourOfDay >= 17 && hourOfDay <= 20) || saturation >= 0.68) {
        vibeTags.push('Golden hour');
        bonusPoints += 35;
      } else if (hourOfDay >= 21 || hourOfDay <= 5 || brightness < 0.34) {
        vibeTags.push('Night glow');
        bonusPoints += 30;
      }

      if (isFirstDiscovery) {
        vibeTags.push('First Discovery');
      }

      if (mode === 'angle_match') {
        vibeTags.push('Angle match');
        bonusPoints += 90;
      } else if (mode === 'remix') {
        vibeTags.push('Night/Weather remix');
        bonusPoints += 65;
      }
    }

    const rawXp = Math.round(basePoints * multiplier * blitzMultiplier) + bonusPoints;
    const totalXp = nearTouristTrap ? 5 : rawXp;

    return new Response(
      JSON.stringify({
        verified: true,
        rarityTier,
        basePoints,
        multiplier,
        blitzMultiplier,
        bonusPoints,
        totalXp,
        vibeTags,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid snap payload' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
