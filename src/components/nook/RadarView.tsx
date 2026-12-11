import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { X } from 'lucide-react';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import { CITIES, GEM_CATEGORY_META, STATUS_FLARES } from '../../lib/cities';
import {
  coordsToMapXY,
  FOG_GRID_COLS,
  FOG_GRID_ROWS,
  formatCountdown,
  getFogCellKey,
  haversineMeters,
  mapXYToCoords,
} from '../../lib/nookUtils';
import {
  footprintOpacity,
  formatFlareRemaining,
  nextBlitzStart,
  type Footprint,
} from '../../lib/radar';
import type { Gem, PresenceExplorer, RarityTier } from '../../types/nook';
import { categoryToIcon, NookIcon } from '../icons/NookIcons';
import { GemDetailSheet } from './GemDetailSheet';
import { GemHuntBanner } from './GemHuntBanner';
import { RarityBadge } from './NookPrimitives';

const MAP_WIDTH = 360;
const MAP_HEIGHT = 340;
const WALK_STEP_DEG = 0.0008;
const WAVE_EMOJIS = ['🙌', '👋', '☕', '⚡'] as const;

const DISTRICT_ANCHORS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 76, y: 58 },
  { x: 264, y: 66 },
  { x: 180, y: 158 },
  { x: 84, y: 248 },
  { x: 268, y: 256 },
];

/** Fresh Footprints as individual segments so each can fade with its age. */
function FootprintSegments({
  footprints,
  color,
  now,
  cityConfig,
  width,
  maxOpacity,
}: {
  footprints: readonly Footprint[];
  color: string;
  now: number;
  cityConfig: (typeof CITIES)[keyof typeof CITIES];
  width: number;
  maxOpacity: number;
}) {
  if (footprints.length < 2) return null;
  const segments = [];
  for (let i = 1; i < footprints.length; i++) {
    const a = footprints[i - 1]!;
    const b = footprints[i]!;
    const opacity = footprintOpacity(Math.min(a.t, b.t), now) * maxOpacity;
    if (opacity <= 0.02) continue;
    const p1 = coordsToMapXY(a, cityConfig, MAP_WIDTH, MAP_HEIGHT);
    const p2 = coordsToMapXY(b, cityConfig, MAP_WIDTH, MAP_HEIGHT);
    segments.push(
      <line
        key={`${i}-${a.t}`}
        x1={p1.x}
        y1={p1.y}
        x2={p2.x}
        y2={p2.y}
        stroke={color}
        strokeOpacity={opacity}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray="3 3"
      />,
    );
  }
  return <g pointerEvents="none">{segments}</g>;
}

function getPinStyle(tier: RarityTier): {
  fill: string;
  stroke: string;
  textColor: string;
  dashed: boolean;
  symbol: string;
} {
  switch (tier) {
    case 'uncharted':
      return {
        fill: 'var(--nook-moss)',
        stroke: 'var(--nook-border)',
        textColor: 'var(--nook-accent-ink)',
        dashed: false,
        symbol: '★',
      };
    case 'hidden_gem':
      return {
        fill: 'var(--nook-accent)',
        stroke: 'var(--nook-border)',
        textColor: 'var(--nook-accent-ink)',
        dashed: false,
        symbol: '●',
      };
    case 'local_pick':
      return {
        fill: 'var(--nook-amber)',
        stroke: 'var(--nook-border)',
        textColor: '#1C1B18',
        dashed: false,
        symbol: '⚡',
      };
    case 'tourist_trap':
      return {
        fill: 'var(--nook-trap-bg)',
        stroke: 'var(--nook-trap-ink)',
        textColor: 'var(--nook-trap-ink)',
        dashed: true,
        symbol: '!',
      };
  }
}

export function RadarView({ game }: { game: UseNookGameResult }) {
  const cityConfig = CITIES[game.city];
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [waveTargetId, setWaveTargetId] = useState<string | null>(null);
  const [waveStatus, setWaveStatus] = useState<{ handle: string; emoji: string; ok: boolean } | null>(
    null,
  );
  const [countdownNow, setCountdownTick] = useState(() => Date.now());

  // 1s tick for the blitz / flare countdowns.
  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdownTick(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setWaveTargetId(null);
    setWaveStatus(null);
  }, [game.city]);

  useEffect(() => {
    if (!waveStatus) return;
    const timer = window.setTimeout(() => setWaveStatus(null), 2600);
    return () => window.clearTimeout(timer);
  }, [waveStatus]);

  const isGhost = game.scout.ghost_mode;
  const liveExplorerCount = game.explorers.length;
  const nextBlitzInMs = nextBlitzStart(countdownNow) - countdownNow;

  const clearedFogSet = useMemo(
    () => new Set(game.clearedFogCells),
    [game.clearedFogCells],
  );

  const fogCells = useMemo(() => {
    const cellW = MAP_WIDTH / FOG_GRID_COLS;
    const cellH = MAP_HEIGHT / FOG_GRID_ROWS;
    const hidden: Array<{ key: string; x: number; y: number; w: number; h: number }> = [];
    for (let row = 0; row < FOG_GRID_ROWS; row++) {
      for (let col = 0; col < FOG_GRID_COLS; col++) {
        const key = `${col}:${row}`;
        if (!clearedFogSet.has(key)) {
          hidden.push({
            key,
            x: col * cellW,
            y: row * cellH,
            w: cellW,
            h: cellH,
          });
        }
      }
    }
    return hidden;
  }, [clearedFogSet]);

  const playerXY = useMemo(
    () => coordsToMapXY(game.playerCoords, cityConfig, MAP_WIDTH, MAP_HEIGHT),
    [cityConfig, game.playerCoords],
  );

  // Gems under un-cleared fog only show as faint glints until you walk there.
  const gemFogged = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const gem of game.gems) {
      map.set(gem.id, !clearedFogSet.has(getFogCellKey(gem, game.city)));
    }
    return map;
  }, [clearedFogSet, game.city, game.gems]);

  // District watermarks sit at the centroid of that district's gems so labels
  // land in the right place (and never stack when a city has >5 districts).
  const districtAnchors = useMemo(() => {
    return cityConfig.districts.map((district, idx) => {
      const inDistrict = game.gems.filter((g) => g.district === district);
      if (inDistrict.length === 0) {
        return DISTRICT_ANCHORS[idx % DISTRICT_ANCHORS.length] ?? { x: 180, y: 170 };
      }
      const lat = inDistrict.reduce((sum, g) => sum + g.lat, 0) / inDistrict.length;
      const lng = inDistrict.reduce((sum, g) => sum + g.lng, 0) / inDistrict.length;
      const pt = coordsToMapXY({ lat, lng }, cityConfig, MAP_WIDTH, MAP_HEIGHT);
      const halfLabel = (district.length * 7.4) / 2 + 4;
      return {
        x: Math.max(halfLabel, Math.min(MAP_WIDTH - halfLabel, pt.x)),
        y: Math.max(16, Math.min(MAP_HEIGHT - 8, pt.y - 14)),
      };
    });
  }, [cityConfig, game.gems]);

  const nearbyGems = useMemo(() => {
    return game.gems
      .map((gem) => ({
        gem,
        distanceMeters: Math.round(haversineMeters(game.playerCoords, gem)),
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters);
  }, [game.gems, game.playerCoords]);

  const selectedGem: Gem | null = useMemo(() => {
    if (!game.selectedGemId) return null;
    return (
      game.gems.find((g) => g.id === game.selectedGemId) ??
      game.allGems.find((g) => g.id === game.selectedGemId) ??
      null
    );
  }, [game.allGems, game.gems, game.selectedGemId]);

  const waveTargetExplorer: PresenceExplorer | null = useMemo(() => {
    if (!waveTargetId) return null;
    return game.explorers.find((e) => e.scoutId === waveTargetId) ?? null;
  }, [game.explorers, waveTargetId]);

  const nudgePlayer = (dLat: number, dLng: number) => {
    const { minLat, maxLat, minLng, maxLng } = cityConfig.bounds;
    const nextLat = Math.max(minLat, Math.min(maxLat, game.playerCoords.lat + dLat));
    const nextLng = Math.max(minLng, Math.min(maxLng, game.playerCoords.lng + dLng));
    game.movePlayerTo({ lat: nextLat, lng: nextLng });
  };

  const handleMapClick = (event: MouseEvent<SVGSVGElement>) => {
    setWaveTargetId(null);
    const svg = svgRef.current ?? event.currentTarget;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = ((event.clientX - rect.left) / rect.width) * MAP_WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * MAP_HEIGHT;
    const coords = mapXYToCoords(x, y, cityConfig, MAP_WIDTH, MAP_HEIGHT);
    game.movePlayerTo(coords);
  };

  const handleMapKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    switch (event.key) {
      case 'ArrowUp':
        event.preventDefault();
        nudgePlayer(WALK_STEP_DEG, 0);
        break;
      case 'ArrowDown':
        event.preventDefault();
        nudgePlayer(-WALK_STEP_DEG, 0);
        break;
      case 'ArrowRight':
        event.preventDefault();
        nudgePlayer(0, WALK_STEP_DEG);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        nudgePlayer(0, -WALK_STEP_DEG);
        break;
    }
  };

  return (
    <div className="space-y-3">
      {/* Active City Blitz strip */}
      {game.activeBlitz && (
        <div className="nook-card flex items-center justify-between gap-3 bg-[var(--nook-amber)] px-3.5 py-2.5 text-[#1C1B18]">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface)] text-[var(--nook-ink)]">
              <NookIcon name="flare" size={17} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-extrabold tracking-tight uppercase">
                  {game.activeBlitz.title}
                </span>
                <span className="font-mono-tabular shrink-0 rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-accent)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--nook-accent-ink)]">
                  {game.activeBlitz.bonus_multiplier}x
                </span>
              </div>
              <p className="truncate text-[11px] font-semibold opacity-85">
                {game.activeBlitz.subtitle}
                {game.activeBlitz.target_category
                  ? ` · ${GEM_CATEGORY_META[game.activeBlitz.target_category]?.label ?? game.activeBlitz.target_category} snaps only`
                  : ' · all snaps'}
              </p>
            </div>
          </div>
          <div
            className="font-mono-tabular shrink-0 rounded-lg border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-surface)] px-2 py-1 text-[11px] font-extrabold text-[var(--nook-ink)]"
            aria-label="Blitz time remaining"
          >
            {formatCountdown(game.activeBlitz.ends_at)}
          </div>
        </div>
      )}
      {!game.activeBlitz && (
        <div className="nook-card flex items-center justify-between gap-3 bg-[var(--nook-surface-alt)] px-3.5 py-2 text-[var(--nook-muted)]">
          <div className="flex min-w-0 items-center gap-2">
            <NookIcon name="flare" size={15} />
            <span className="truncate text-[11px] font-extrabold tracking-tight uppercase">
              No blitz live in {game.city}
            </span>
          </div>
          <span className="font-mono-tabular shrink-0 text-[11px] font-extrabold">
            next in {formatCountdown(new Date(countdownNow + nextBlitzInMs).toISOString())}
          </span>
        </div>
      )}

      {/* Status Flare horizontal bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <span className="font-mono-tabular shrink-0 text-[10px] font-extrabold tracking-wider text-[var(--nook-muted)] uppercase">
          Flare
        </span>
        {STATUS_FLARES.map((flare) => {
          const isActive = game.myFlareActive && game.scout.status_flare === flare;
          return (
            <button
              key={flare}
              type="button"
              aria-pressed={isActive}
              title={
                isActive
                  ? `Visible to explorers for ${formatFlareRemaining(game.scout.flare_expires_at, countdownNow)} more`
                  : 'Light this flare for 20 minutes'
              }
              onClick={() => void game.setStatusFlare(isActive ? null : flare)}
              className={`nook-pill shrink-0 px-2.5 py-1 text-[11px] font-bold ${
                isActive
                  ? 'bg-[var(--nook-accent)] text-[var(--nook-accent-ink)]'
                  : 'bg-[var(--nook-surface)] text-[var(--nook-ink)]'
              }`}
            >
              {flare}
              {isActive && (
                <span className="font-mono-tabular ml-1 text-[10px] opacity-80">
                  {formatFlareRemaining(game.scout.flare_expires_at, countdownNow)}
                </span>
              )}
            </button>
          );
        })}
        {game.myFlareActive && (
          <button
            type="button"
            onClick={() => void game.setStatusFlare(null)}
            aria-label="Clear status flare"
            className="nook-pill flex shrink-0 items-center gap-1 bg-[var(--nook-surface-alt)] px-2.5 py-1 text-[11px] font-bold text-[var(--nook-muted)]"
          >
            <X size={12} />
            <span>Clear</span>
          </button>
        )}
      </div>
      {isGhost && (
        <p className="-mt-1.5 px-0.5 text-[10px] font-bold text-[var(--nook-muted)]">
          Ghost Mode on — you, your flare and your footprints are hidden from other explorers.
        </p>
      )}

      {/* Interactive SVG Radar & Fog-of-War Map */}
      <div className="nook-card overflow-hidden p-2">
        <div className="relative overflow-hidden rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-map-bg)]">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
            role="application"
            tabIndex={0}
            aria-label={`${game.city} live radar map. Click or use arrow keys to explore.`}
            onClick={handleMapClick}
            onKeyDown={handleMapKeyDown}
            className="block h-auto w-full cursor-crosshair select-none focus:outline-none"
          >
            {/* Base map background */}
            <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="var(--nook-map-bg)" />

            {/* Subtle radar concentric rings centered on map */}
            <g pointerEvents="none" opacity="0.18">
              <circle
                cx={MAP_WIDTH / 2}
                cy={MAP_HEIGHT / 2}
                r={58}
                fill="none"
                stroke="var(--nook-ink)"
                strokeDasharray="3 4"
              />
              <circle
                cx={MAP_WIDTH / 2}
                cy={MAP_HEIGHT / 2}
                r={116}
                fill="none"
                stroke="var(--nook-ink)"
                strokeDasharray="3 4"
              />
              <circle
                cx={MAP_WIDTH / 2}
                cy={MAP_HEIGHT / 2}
                r={174}
                fill="none"
                stroke="var(--nook-ink)"
                strokeDasharray="3 4"
              />
            </g>

            {/* Water body */}
            {cityConfig.waterPath && (
              <path
                d={cityConfig.waterPath}
                fill="var(--nook-moss)"
                fillOpacity="0.18"
                stroke="var(--nook-moss)"
                strokeOpacity="0.35"
                strokeWidth="1.5"
                pointerEvents="none"
              />
            )}

            {/* Stylized street network */}
            <g pointerEvents="none">
              {cityConfig.streetPaths.map((d, idx) => (
                <path
                  key={`street-${idx}`}
                  d={d}
                  fill="none"
                  stroke="var(--nook-map-road)"
                  strokeWidth={idx < 3 ? 6 : 4.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </g>

            {/* District watermarks */}
            <g pointerEvents="none">
              {cityConfig.districts.map((district, idx) => {
                const anchor = districtAnchors[idx] ?? { x: 180, y: 170 };
                return (
                  <text
                    key={district}
                    x={anchor.x}
                    y={anchor.y}
                    textAnchor="middle"
                    fill="var(--nook-muted)"
                    fillOpacity="0.45"
                    fontSize="9"
                    fontWeight="800"
                    letterSpacing="1.4"
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  >
                    {district.toUpperCase()}
                  </text>
                );
              })}
            </g>

            {/* Tourist Trap warning zones */}
            <g pointerEvents="none">
              {cityConfig.touristTrapZones.map((zone) => {
                const center = coordsToMapXY(zone, cityConfig, MAP_WIDTH, MAP_HEIGHT);
                const dLat = zone.radiusMeters / 111320;
                const edge = coordsToMapXY(
                  { lat: zone.lat + dLat, lng: zone.lng },
                  cityConfig,
                  MAP_WIDTH,
                  MAP_HEIGHT,
                );
                const radius = Math.max(20, Math.min(48, Math.abs(center.y - edge.y)));
                return (
                  <g key={zone.name}>
                    <circle
                      cx={center.x}
                      cy={center.y}
                      r={radius}
                      fill="var(--nook-trap-bg)"
                      fillOpacity="0.42"
                      stroke="var(--nook-trap-ink)"
                      strokeWidth="1.5"
                      strokeDasharray="4 3"
                    />
                    <text
                      x={center.x}
                      y={center.y - radius + 12}
                      textAnchor="middle"
                      fill="var(--nook-trap-ink)"
                      fontSize="8"
                      fontWeight="800"
                      letterSpacing="0.8"
                      style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    >
                      TRAP
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Fog of War grid (cleared cells are transparent) */}
            <g pointerEvents="none">
              {fogCells.map((cell) => (
                <g key={cell.key}>
                  <rect
                    x={cell.x}
                    y={cell.y}
                    width={cell.w + 0.5}
                    height={cell.h + 0.5}
                    fill="var(--nook-fog)"
                  />
                  <line
                    x1={cell.x + 8}
                    y1={cell.y + cell.h * 0.36}
                    x2={cell.x + cell.w - 10}
                    y2={cell.y + cell.h * 0.36}
                    stroke="var(--nook-muted)"
                    strokeOpacity="0.22"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                    strokeDasharray="5 5"
                  />
                  <line
                    x1={cell.x + 12}
                    y1={cell.y + cell.h * 0.66}
                    x2={cell.x + cell.w - 8}
                    y2={cell.y + cell.h * 0.66}
                    stroke="var(--nook-muted)"
                    strokeOpacity="0.18"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                    strokeDasharray="3 6"
                  />
                </g>
              ))}
            </g>

            {/* Fresh Footprints: other explorers' fading dotted trails (~30 min),
                including explorers who just left */}
            {game.footprintTrails.map((trail) => (
              <FootprintSegments
                key={`fp-${trail.scoutId}`}
                footprints={trail.footprints}
                color={trail.accentColor}
                now={game.nowTick}
                cityConfig={cityConfig}
                width={2}
                maxOpacity={trail.live ? 0.6 : 0.4}
              />
            ))}

            {/* My own Fresh Footprints */}
            <FootprintSegments
              footprints={game.myFootprints}
              color="var(--nook-accent)"
              now={game.nowTick}
              cityConfig={cityConfig}
              width={2.4}
              maxOpacity={0.8}
            />

            {/* Live explorer blips (positions fuzzed 100-150m) */}
            {game.explorers.map((explorer) => {
              const pos = coordsToMapXY(explorer, cityConfig, MAP_WIDTH, MAP_HEIGHT);
              const flareLabel =
                explorer.statusFlare && explorer.statusFlare.length > 18
                  ? `${explorer.statusFlare.slice(0, 17)}…`
                  : explorer.statusFlare;
              const isWavingTarget = waveTargetId === explorer.scoutId;

              return (
                <g key={explorer.scoutId}>
                  <g
                    transform={`translate(${pos.x}, ${pos.y})`}
                    role="button"
                    aria-label={`Wave to ${explorer.handle}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setWaveTargetId((prev) =>
                        prev === explorer.scoutId ? null : explorer.scoutId,
                      );
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {/* privacy halo: the true spot is somewhere within ~150m */}
                    <circle
                      cx={0}
                      cy={0}
                      r={20}
                      fill={explorer.accentColor}
                      fillOpacity="0.1"
                      stroke={explorer.accentColor}
                      strokeOpacity="0.35"
                      strokeDasharray="2 3"
                    />
                    {flareLabel && (
                      <g transform="translate(0, -24)">
                        <rect
                          x={-48}
                          y={-11}
                          width={96}
                          height={16}
                          rx={8}
                          fill="var(--nook-surface)"
                          stroke="var(--nook-border)"
                          strokeWidth="1.3"
                        />
                        <text
                          x={0}
                          y={0}
                          textAnchor="middle"
                          fill="var(--nook-ink)"
                          fontSize="7.5"
                          fontWeight="700"
                        >
                          {flareLabel}
                        </text>
                      </g>
                    )}
                    <circle
                      cx={0}
                      cy={0}
                      r={13}
                      fill="var(--nook-surface)"
                      stroke={isWavingTarget ? 'var(--nook-accent)' : explorer.accentColor}
                      strokeWidth={isWavingTarget ? 3 : 2.2}
                    />
                    <text x={0} y={4.5} textAnchor="middle" fontSize="13">
                      {explorer.avatarEmoji}
                    </text>
                    <g transform="translate(0, 20)">
                      <rect
                        x={-30}
                        y={-7}
                        width={60}
                        height={13}
                        rx={6.5}
                        fill="var(--nook-surface)"
                        stroke="var(--nook-border)"
                        strokeWidth="1.2"
                      />
                      <text
                        x={0}
                        y={2}
                        textAnchor="middle"
                        fill="var(--nook-ink)"
                        fontSize="7.5"
                        fontWeight="700"
                        style={{ fontFamily: "'JetBrains Mono', monospace" }}
                      >
                        {explorer.handle}
                      </text>
                    </g>
                  </g>
                </g>
              );
            })}

            {/* Hidden Gem pins color-coded by rarity */}
            {game.gems.map((gem) => {
              const xy = coordsToMapXY(gem, cityConfig, MAP_WIDTH, MAP_HEIGHT);
              const style = getPinStyle(gem.rarity_tier);
              const isSelected = game.selectedGemId === gem.id;
              if (gemFogged.get(gem.id) && !isSelected) {
                // Under fog: a faint glint hints something is there.
                return (
                  <g
                    key={gem.id}
                    transform={`translate(${xy.x}, ${xy.y})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setWaveTargetId(null);
                      game.setSelectedGemId(gem.id);
                    }}
                    style={{ cursor: 'pointer' }}
                    opacity="0.55"
                  >
                    <title>Something glints under the fog — walk closer</title>
                    <circle cx={0} cy={0} r={7} fill="var(--nook-surface)" fillOpacity="0.5" />
                    <text
                      x={0}
                      y={4}
                      textAnchor="middle"
                      fill="var(--nook-ink)"
                      fontSize="11"
                      fontWeight="800"
                    >
                      ✦
                    </text>
                  </g>
                );
              }
              return (
                <g
                  key={gem.id}
                  transform={`translate(${xy.x}, ${xy.y})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setWaveTargetId(null);
                    game.setSelectedGemId(gem.id);
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <title>{`${gem.title} (${gem.district})`}</title>
                  {isSelected && (
                    <circle
                      cx={0}
                      cy={0}
                      r={16}
                      fill="none"
                      stroke="var(--nook-ink)"
                      strokeWidth="2"
                      strokeDasharray="3 2"
                    />
                  )}
                  <circle cx={0} cy={2} r={10.5} fill="var(--nook-shadow)" opacity="0.28" />
                  <circle
                    cx={0}
                    cy={0}
                    r={10.5}
                    fill={style.fill}
                    stroke={style.stroke}
                    strokeWidth="2"
                    strokeDasharray={style.dashed ? '3 2' : undefined}
                  />
                  <text
                    x={0}
                    y={3.8}
                    textAnchor="middle"
                    fill={style.textColor}
                    fontSize="10"
                    fontWeight="800"
                  >
                    {style.symbol}
                  </text>
                </g>
              );
            })}

            {/* Current player avatar blip with pulse ring */}
            <g
              transform={`translate(${playerXY.x}, ${playerXY.y})`}
              pointerEvents="none"
              opacity={isGhost ? 0.6 : 1}
            >
              {!isGhost && (
                <circle
                  cx={0}
                  cy={0}
                  r={15}
                  fill="var(--nook-accent)"
                  fillOpacity="0.32"
                  stroke="var(--nook-accent)"
                  strokeWidth="1.5"
                  className="animate-radar-ring"
                  style={{ transformOrigin: '0px 0px' }}
                />
              )}
              <circle
                cx={0}
                cy={0}
                r={13}
                fill={isGhost ? 'var(--nook-dusk)' : 'var(--nook-accent)'}
                stroke="var(--nook-border)"
                strokeWidth="2.2"
                strokeDasharray={isGhost ? '3 2' : undefined}
              />
              <text x={0} y={4.5} textAnchor="middle" fontSize="13">
                {game.scout.avatar_emoji}
              </text>
            </g>
          </svg>

          {/* Compact inline quick-wave popup when clicking an explorer */}
          {waveTargetExplorer && (
            <div
              className="nook-card absolute inset-x-2.5 bottom-2.5 z-10 flex items-center justify-between gap-2 px-3 py-2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm">{waveTargetExplorer.avatarEmoji}</span>
                  <span className="font-mono-tabular truncate text-xs font-extrabold text-[var(--nook-ink)]">
                    {waveTargetExplorer.handle}
                  </span>
                </div>
                <p className="truncate text-[10px] font-semibold text-[var(--nook-muted)]">
                  {waveTargetExplorer.statusFlare ? `${waveTargetExplorer.statusFlare} · ` : ''}
                  {isGhost
                    ? 'Ghost Mode on — waves off'
                    : `~${Math.round(haversineMeters(game.playerCoords, waveTargetExplorer) / 10) * 10}m away · send a wave`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {WAVE_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    disabled={isGhost}
                    aria-label={`Wave ${emoji} to ${waveTargetExplorer.handle}`}
                    onClick={() => {
                      const target = waveTargetExplorer;
                      setWaveTargetId(null);
                      void game.sendEmojiWave(target, emoji).then((ok) => {
                        setWaveStatus({ handle: target.handle, emoji, ok });
                      });
                    }}
                    className="nook-pill flex h-8 w-8 items-center justify-center bg-[var(--nook-surface-alt)] text-sm hover:bg-[var(--nook-amber)] disabled:opacity-40"
                  >
                    {emoji}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="Close wave popup"
                  onClick={() => setWaveTargetId(null)}
                  className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-full text-[var(--nook-muted)] hover:text-[var(--nook-ink)]"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {waveStatus && !waveTargetExplorer && (
            <div
              role="status"
              className="nook-pill font-mono-tabular absolute top-2.5 left-1/2 z-10 -translate-x-1/2 bg-[var(--nook-surface)] px-3 py-1 text-[11px] font-extrabold text-[var(--nook-ink)]"
            >
              {waveStatus.ok
                ? `${waveStatus.emoji} wave sent to ${waveStatus.handle}`
                : `Couldn't reach ${waveStatus.handle} — try again`}
            </div>
          )}
        </div>

        {/* Controls bar beneath the map */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="nook-pill font-mono-tabular inline-flex items-center gap-1.5 bg-[var(--nook-surface-alt)] px-2.5 py-1 text-[10px] font-extrabold text-[var(--nook-ink)]">
            <NookIcon name="fog-clear" size={14} />
            <span>FOG CLEARED {game.fogClearedPct}%</span>
          </div>
          <div
            className="nook-pill font-mono-tabular inline-flex items-center gap-1 bg-[var(--nook-surface-alt)] px-2.5 py-1 text-[10px] font-extrabold text-[var(--nook-ink)]"
            title={
              game.connectionStatus === 'unconfigured'
                ? 'Demo mode: ambient explorers'
                : 'Explorers live in this city via Realtime Presence'
            }
          >
            <NookIcon name="crossed" size={13} />
            <span>{liveExplorerCount} NEARBY</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Walk North"
              onClick={() => nudgePlayer(WALK_STEP_DEG, 0)}
              className="nook-pill font-mono-tabular h-7 w-7 bg-[var(--nook-surface-alt)] text-[11px] font-extrabold text-[var(--nook-ink)]"
            >
              N
            </button>
            <button
              type="button"
              aria-label="Walk South"
              onClick={() => nudgePlayer(-WALK_STEP_DEG, 0)}
              className="nook-pill font-mono-tabular h-7 w-7 bg-[var(--nook-surface-alt)] text-[11px] font-extrabold text-[var(--nook-ink)]"
            >
              S
            </button>
            <button
              type="button"
              aria-label="Walk West"
              onClick={() => nudgePlayer(0, -WALK_STEP_DEG)}
              className="nook-pill font-mono-tabular h-7 w-7 bg-[var(--nook-surface-alt)] text-[11px] font-extrabold text-[var(--nook-ink)]"
            >
              W
            </button>
            <button
              type="button"
              aria-label="Walk East"
              onClick={() => nudgePlayer(0, WALK_STEP_DEG)}
              className="nook-pill font-mono-tabular h-7 w-7 bg-[var(--nook-surface-alt)] text-[11px] font-extrabold text-[var(--nook-ink)]"
            >
              E
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={game.toggleGps}
              aria-pressed={game.gpsEnabled}
              className={`nook-pill font-mono-tabular inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-extrabold ${
                game.gpsEnabled
                  ? 'bg-[var(--nook-moss)] text-[var(--nook-accent-ink)]'
                  : 'bg-[var(--nook-surface-alt)] text-[var(--nook-ink)]'
              }`}
            >
              <NookIcon name="compass" size={13} />
              <span>GPS</span>
            </button>

            <button
              type="button"
              onClick={() => game.setActiveTab('camera')}
              className="nook-pill inline-flex items-center gap-1 bg-[var(--nook-accent)] px-3 py-1 text-[11px] font-extrabold text-[var(--nook-accent-ink)]"
            >
              <NookIcon name="shutter" size={13} />
              <span>Snap Here</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hot & Cold hunt for the gem picked via "Navigate" (renders nothing otherwise) */}
      <GemHuntBanner game={game} />

      {/* Nearby Hidden Spots list */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-mono-tabular text-xs font-extrabold tracking-wider text-[var(--nook-muted)] uppercase">
            Nearby Hidden Spots ({nearbyGems.length})
          </h3>
          <span className="text-[11px] font-semibold text-[var(--nook-muted)]">
            {game.gpsEnabled ? 'GPS tracking' : 'Tap map to walk'}
          </span>
        </div>

        <div className="space-y-2">
          {nearbyGems.map(({ gem, distanceMeters }) => (
            <button
              key={gem.id}
              type="button"
              onClick={() => game.setSelectedGemId(gem.id)}
              className="nook-card flex w-full items-center justify-between gap-3 p-3 text-left transition-transform active:translate-y-0.5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-surface-alt)] text-[var(--nook-ink)]">
                  <NookIcon name={categoryToIcon(gem.category)} size={18} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-extrabold text-[var(--nook-ink)]">
                      {gem.title}
                    </span>
                  </div>
                  <p className="truncate text-[11px] font-semibold text-[var(--nook-muted)]">
                    {gem.district} · {gem.scout_handle}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1">
                <RarityBadge tier={gem.rarity_tier} compact />
                <div className="font-mono-tabular flex items-center gap-2 text-[11px] font-bold text-[var(--nook-muted)]">
                  <span>{distanceMeters}m</span>
                  <span className="text-[var(--nook-moss)]">↑ {gem.detour_votes}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Gem detail modal/sheet */}
      {selectedGem && (
        <GemDetailSheet
          gem={selectedGem}
          game={game}
          onClose={() => game.setSelectedGemId(null)}
        />
      )}
    </div>
  );
}
