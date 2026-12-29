// Compact biome definitions shared across main thread, shaders, and scatter-worker.
// Europe keeps original Passo Aurelia visuals untouched (neutral multipliers = 1,1,1).

export const MAP_IDS = ['europe', 'japan', 'middleEast', 'infinite'];
export const TOUR_BIOMES = ['europe', 'japan', 'middleEast'];
export const TOUR_CYCLE_M = 12000;

export const BIOMES = {
  europe: {
    id: 'europe',
    label: 'Passo Aurelia',
    rockTint: [1.0, 1.0, 1.0],
    groundTint: [1.0, 1.0, 1.0],
    foliageTint: [1.0, 1.0, 1.0],
    asphaltTint: [1.0, 1.0, 1.0],
    asphaltWetness: 1.0,
    sunAzimuth: -0.536,
    sunElevationDay: 0.206,
    sunElevationDusk: 0.056,
    keyLightDay: [1.09, 0.94, 0.71],
    keyLightDusk: [1.34, 0.62, 0.29],
    bounceDay: [0.465, 0.495, 0.547],
    bounceDusk: [0.32, 0.285, 0.445],
    mistDay: [0.728, 0.805, 0.871],
    mistDusk: [0.83, 0.565, 0.585],
    fogDensity: 1.0,
    twilight: 0.0,
    desertSand: 0.0,
    hasSnow: 1.0,
    hasCatEyes: 0.0,
    guardrailStyle: 0, // 0 = galvanized steel
    signStyle: 0,
    baseDuskBias: 0.0,
    defaultStyle: 'sunset',
  },
  japan: {
    id: 'japan',
    label: 'Kurokaze Touge & Bayshore',
    // Cool slate-basalt cliffs, damp cedar moss; sakura vs cedar colors driven per-instance in scatter.js
    rockTint: [0.74, 0.78, 0.86],
    groundTint: [0.72, 0.84, 0.74],
    foliageTint: [1.0, 1.0, 1.0],
    asphaltTint: [0.84, 0.86, 0.92],
    asphaltWetness: 1.0,
    sunAzimuth: -0.82,
    sunElevationDay: 0.145,
    sunElevationDusk: 0.022,
    keyLightDay: [0.86, 0.88, 1.05],
    keyLightDusk: [0.95, 0.56, 0.74],
    bounceDay: [0.30, 0.34, 0.48],
    bounceDusk: [0.16, 0.19, 0.34],
    mistDay: [0.48, 0.54, 0.68],
    mistDusk: [0.24, 0.22, 0.40],
    fogDensity: 1.48,
    twilight: 0.82,
    desertSand: 0.0,
    hasSnow: 0.0,
    hasCatEyes: 1.0,
    guardrailStyle: 1, // 1 = red & white touge guardrails
    signStyle: 1,
    baseDuskBias: 0.85,
    defaultStyle: 'sunset',
  },
  middleEast: {
    id: 'middleEast',
    label: 'Jebel Al-Noor',
    // Terracotta/limestone canyon strata + golden Arabian dunes + sparse dusty scrub
    rockTint: [1.36, 0.84, 0.54],
    groundTint: [1.48, 1.12, 0.66],
    foliageTint: [1.14, 0.94, 0.62],
    asphaltTint: [1.04, 0.96, 0.88],
    asphaltWetness: 0.0,
    sunAzimuth: -0.34,
    sunElevationDay: 0.295,
    sunElevationDusk: 0.048,
    keyLightDay: [1.38, 1.08, 0.74],
    keyLightDusk: [1.56, 0.74, 0.34],
    bounceDay: [0.56, 0.44, 0.34],
    bounceDusk: [0.38, 0.24, 0.26],
    mistDay: [0.94, 0.76, 0.54],
    mistDusk: [0.92, 0.50, 0.34],
    fogDensity: 0.92,
    twilight: 0.15,
    desertSand: 1.0,
    hasSnow: 0.0,
    hasCatEyes: 0.75,
    guardrailStyle: 2, // 2 = warm desert concrete jersey barrier
    signStyle: 2,
    baseDuskBias: 0.35,
    defaultStyle: 'sunset',
  },
};

export const MAP_SECTIONS = {
  europe: [
    { name: 'Lago di Sera', label: 'Alpine Lake (0–12 km)', start: 0 },
    { name: 'Bosco Verde', label: 'Wet Forest (12–24 km)', start: 12000 },
    { name: 'Passo dello Stelvio', label: '48 Stacked Hairpins', start: 24000 },
    { name: 'Furka Glacier Ridge', label: 'High Mist & Tunnels', start: 48000 },
    { name: 'Amalfi Cliff Villages', label: '1-Lane Coastal Alleys', start: 72000 },
    { name: 'Riviera Autostrada', label: '4-Lane Sunset Highway', start: 100000 },
  ],
  japan: [
    { name: 'Hakone Sakura Turnpike', label: 'Blossom Ridge (0–28 km)', start: 0 },
    { name: 'Irohazaka 48 Hairpins', label: 'Downhill Switchbacks', start: 28000 },
    { name: 'Misty Shrine Valley', label: 'Torii & Machiya Pass', start: 56000 },
    { name: 'Yokohama Bay Bridge', label: 'Elevated Coastal Span', start: 84000 },
    { name: 'Wangan C1 Expressway', label: 'Neon 4-Lane Highway', start: 112000 },
  ],
  middleEast: [
    { name: 'Wadi Al-Hamra', label: 'Red Sandstone Gorge', start: 0 },
    { name: 'Jebel Jais Switchbacks', label: 'Twin-Lit 3-Lane Climb', start: 30000 },
    { name: 'Desert Plateau', label: 'Golden Dune Sweepers', start: 64000 },
    { name: 'Al-Noor Oasis & Skyline', label: '4-Lane Night Highway', start: 100000 },
  ],
  infinite: [
    { name: 'Sector 01 · Alpine', label: 'Endless pass', start: 0 },
    { name: 'Sector 02 · Sakura', label: 'Japan touge', start: 12000 },
    { name: 'Sector 03 · Desert', label: 'Red canyon & dunes', start: 24000 },
    { name: 'Sector 04 · Loop', label: 'Infinite tour', start: 36000 },
  ],
};

function lerpVal(a, b, t) { return a + (b - a) * t; }
function lerp3(a, b, t) { return [lerpVal(a[0], b[0], t), lerpVal(a[1], b[1], t), lerpVal(a[2], b[2], t)]; }
function smooth01(x) { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); }

/**
 * Returns the active biome definition (with smooth 600 m crossfade during Infinite World Tour).
 */
export function resolveBiome(mapId, d, worldTour = false) {
  if (mapId === 'japan') return BIOMES.japan;
  if (mapId === 'middleEast') return BIOMES.middleEast;
  if (mapId !== 'infinite' || !worldTour) return BIOMES.europe;

  const pos = Math.max(0, d);
  const idx = Math.floor(pos / TOUR_CYCLE_M) % TOUR_BIOMES.length;
  const nextIdx = (idx + 1) % TOUR_BIOMES.length;
  const local = pos % TOUR_CYCLE_M;
  const fade = smooth01((local - (TOUR_CYCLE_M - 600)) / 600);
  const a = BIOMES[TOUR_BIOMES[idx]];
  const b = BIOMES[TOUR_BIOMES[nextIdx]];
  if (fade <= 0.001) return a;
  if (fade >= 0.999) return b;
  return {
    id: fade < 0.5 ? a.id : b.id,
    label: fade < 0.5 ? a.label : b.label,
    rockTint: lerp3(a.rockTint, b.rockTint, fade),
    groundTint: lerp3(a.groundTint, b.groundTint, fade),
    foliageTint: lerp3(a.foliageTint, b.foliageTint, fade),
    asphaltTint: lerp3(a.asphaltTint, b.asphaltTint, fade),
    asphaltWetness: lerpVal(a.asphaltWetness, b.asphaltWetness, fade),
    sunAzimuth: lerpVal(a.sunAzimuth, b.sunAzimuth, fade),
    sunElevationDay: lerpVal(a.sunElevationDay, b.sunElevationDay, fade),
    sunElevationDusk: lerpVal(a.sunElevationDusk, b.sunElevationDusk, fade),
    keyLightDay: lerp3(a.keyLightDay, b.keyLightDay, fade),
    keyLightDusk: lerp3(a.keyLightDusk, b.keyLightDusk, fade),
    bounceDay: lerp3(a.bounceDay, b.bounceDay, fade),
    bounceDusk: lerp3(a.bounceDusk, b.bounceDusk, fade),
    mistDay: lerp3(a.mistDay, b.mistDay, fade),
    mistDusk: lerp3(a.mistDusk, b.mistDusk, fade),
    fogDensity: lerpVal(a.fogDensity, b.fogDensity, fade),
    twilight: lerpVal(a.twilight, b.twilight, fade),
    desertSand: lerpVal(a.desertSand, b.desertSand, fade),
    hasSnow: lerpVal(a.hasSnow, b.hasSnow, fade),
    hasCatEyes: lerpVal(a.hasCatEyes, b.hasCatEyes, fade),
    guardrailStyle: fade < 0.5 ? a.guardrailStyle : b.guardrailStyle,
    signStyle: fade < 0.5 ? a.signStyle : b.signStyle,
    baseDuskBias: lerpVal(a.baseDuskBias, b.baseDuskBias, fade),
    defaultStyle: a.defaultStyle,
  };
}
