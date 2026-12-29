import { getPreviewPath } from '../og_strada/route.js';
import type { SliceMapId, SliceTimeOfDay } from './sliceTypes';

export type RouteDirection = 'forward' | 'reverse';

export interface RouteSectorSpec {
  id: string;
  label: string;
  description: string;
  offsetM: number; // distance from route.startM
}

export interface RouteCatalogEntry {
  id: string;
  regionTab: 'europe' | 'japan' | 'middleEast' | 'infinite';
  mapId: SliceMapId;
  shortTitle: string;
  title: string;
  subtitle: string;
  startM: number;
  endM: number;
  lengthKm: number | null;
  lanesLabel: string;
  defaultTod: SliceTimeOfDay;
  backdropClass: string;
  svgPath: string; // fallback before dynamic route preview cache fills
  sectors: RouteSectorSpec[];
}

export const ROUTE_CATALOG: RouteCatalogEntry[] = [
  // --- EUROPE (132 km Grand Alpine & Riviera Tour) ---
  {
    id: 'eu-full',
    regionTab: 'europe',
    mapId: 'europe',
    shortTitle: 'GRAND TOUR',
    title: 'Grand Alpine & Riviera Tour',
    subtitle: 'Lago di Sera → Stelvio → Furka → Amalfi → Riviera',
    startM: 2,
    endM: 131960,
    lengthKm: 132.0,
    lanesLabel: '1–4 Lanes',
    defaultTod: 'dusk',
    backdropClass: 'from-[#28344b] via-[#5c4048] to-[#1a1620]',
    svgPath: 'M18,104 C28,84 12,68 38,56 C62,44 26,30 56,22 C86,14 78,42 98,36 C112,32 106,18 102,12',
    sectors: [
      { id: 'lago', label: 'LAGO DI SERA', description: 'Italian alpine lake, wet forest, stone viaducts & villages (0–24 km).', offsetM: 0 },
      { id: 'stelvio', label: 'STELVIO PASS', description: 'Stacked 180° hairpin climb with snow-dusted alpine crags (24–48 km).', offsetM: 24000 },
      { id: 'furka', label: 'FURKA RIDGE', description: 'High-altitude glacier mist & vaulted sodium alpine tunnels (48–72 km).', offsetM: 48000 },
      { id: 'amalfi', label: 'AMALFI CLIFFS', description: 'Narrow 1-lane cobblestone hillside alleys & pastel villas (72–100 km).', offsetM: 72000 },
      { id: 'riviera', label: 'AUTOSTRADA', description: 'High-speed 3–4 lane coastal viaduct expressway into sunset (100–132 km).', offsetM: 100000 },
    ],
  },
  {
    id: 'eu-stelvio',
    regionTab: 'europe',
    mapId: 'europe',
    shortTitle: 'STELVIO',
    title: 'Passo dello Stelvio · Hairpins',
    subtitle: 'Steep stacked 180° switchbacks & snow crags',
    startM: 24000,
    endM: 52000,
    lengthKm: 28.0,
    lanesLabel: '2 Lanes',
    defaultTod: 'dawn',
    backdropClass: 'from-[#243246] via-[#415368] to-[#131922]',
    svgPath: 'M16,96 C38,94 28,68 54,62 C78,56 44,36 68,26 C88,18 96,34 108,16',
    sectors: [
      { id: 'base', label: 'CLIMB BASE', description: 'Transition off Lago di Sera into steep granite switchbacks.', offsetM: 0 },
      { id: 'walls', label: 'RETAINING WALLS', description: 'Stone-walled stacked hairpins demanding smooth trail braking.', offsetM: 8000 },
      { id: 'glacier', label: 'FURKA ENTRY', description: 'Opening high-altitude crest corners & cold alpine mist.', offsetM: 20000 },
      { id: 'finish', label: 'RIDGE GATE', description: 'Summit ridge line above the valley floor.', offsetM: 27000 },
    ],
  },
  {
    id: 'eu-amalfi',
    regionTab: 'europe',
    mapId: 'europe',
    shortTitle: 'RIVIERA',
    title: 'Amalfi & Riviera Autostrada',
    subtitle: '1-lane cliff villages opening to 4-lane coast',
    startM: 72000,
    endM: 131960,
    lengthKm: 60.0,
    lanesLabel: '1–4 Lanes',
    defaultTod: 'dusk',
    backdropClass: 'from-[#5a2f2e] via-[#8c5234] to-[#1d1424]',
    svgPath: 'M14,22 C36,18 28,46 58,42 C82,38 56,72 86,74 C102,75 104,92 108,106',
    sectors: [
      { id: 'amalfi', label: 'AMALFI ALLEY', description: 'Tight 1-lane cobblestone hillside village run.', offsetM: 0 },
      { id: 'cliffs', label: 'CLIFF VILLAS', description: 'Pastel cliffside homes plunging toward golden sea.', offsetM: 14000 },
      { id: 'merge', label: 'AUTOSTRADA', description: 'Widening onto 3–4 lane coastal viaduct expressway.', offsetM: 29000 },
      { id: 'finish', label: 'RIVIERA FINISH', description: 'Top-speed twilight highway sprint.', offsetM: 58000 },
    ],
  },

  // --- JAPAN (136 km Kurokaze Grand Touge & Wangan) ---
  {
    id: 'jp-full',
    regionTab: 'japan',
    mapId: 'japan',
    shortTitle: 'WANGAN',
    title: 'Kurokaze Grand Touge & Wangan',
    subtitle: 'Hakone Sakura → Irohazaka 48 → Shrine Valley → C1',
    startM: 2,
    endM: 135960,
    lengthKm: 136.0,
    lanesLabel: '1–4 Lanes',
    defaultTod: 'dusk',
    backdropClass: 'from-[#352038] via-[#6e3552] to-[#161420]',
    svgPath: 'M20,16 C56,14 26,34 62,38 C98,42 22,58 64,66 C98,72 40,86 78,94 C98,98 104,106 108,108',
    sectors: [
      { id: 'hakone', label: 'SAKURA TURNPIKE', description: 'Pink blossom canopies & drifting petals along Hakone ridge (0–28 km).', offsetM: 0 },
      { id: 'iroha', label: 'IROHAZAKA 48', description: 'Stacked downhill touge hairpins, red/white rails & gutters (28–56 km).', offsetM: 28000 },
      { id: 'shrine', label: 'SHRINE VALLEY', description: 'Misty 1–2 lane cedar pass with torii & machiya inns (56–84 km).', offsetM: 56000 },
      { id: 'bay', label: 'BAY BRIDGE', description: 'Elevated rain-slicked coastal span & neon gantries (84–112 km).', offsetM: 84000 },
      { id: 'c1', label: 'WANGAN C1', description: 'Midnight 4-lane expressway top-speed run (112–136 km).', offsetM: 112000 },
    ],
  },
  {
    id: 'jp-touge',
    regionTab: 'japan',
    mapId: 'japan',
    shortTitle: 'IROHAZAKA',
    title: 'Irohazaka 48 & Shrine Valley',
    subtitle: 'Pink blossom hairpins, torii gates & gutters',
    startM: 28000,
    endM: 84000,
    lengthKm: 56.0,
    lanesLabel: '1–2 Lanes',
    defaultTod: 'dusk',
    backdropClass: 'from-[#3a1f36] via-[#7c3c5c] to-[#14131e]',
    svgPath: 'M18,24 C48,22 32,48 66,44 C94,40 48,70 76,78 C98,84 96,102 106,108',
    sectors: [
      { id: 'top', label: 'SWITCHBACKS', description: 'Technical downhill red-and-white guardrail hairpins.', offsetM: 0 },
      { id: 'mirrors', label: 'CONVEX BENDS', description: 'Blind canyon corners with inside drainage-gutter grip.', offsetM: 14000 },
      { id: 'machiya', label: 'MACHIYA ROW', description: 'Lantern-lit teahouses, shoji windows & vending laybys.', offsetM: 32000 },
      { id: 'finish', label: 'VALLEY EXIT', description: 'Approach ramp onto Yokohama Bay Bridge.', offsetM: 54000 },
    ],
  },
  {
    id: 'jp-wangan',
    regionTab: 'japan',
    mapId: 'japan',
    shortTitle: 'C1 BAY',
    title: 'Yokohama Bay & Wangan C1',
    subtitle: 'Elevated 3–4 lane neon coastal expressway',
    startM: 84000,
    endM: 135960,
    lengthKm: 52.0,
    lanesLabel: '3–4 Lanes',
    defaultTod: 'night',
    backdropClass: 'from-[#0d2238] via-[#1c284f] to-[#090d16]',
    svgPath: 'M14,98 C30,72 44,58 58,42 C72,26 94,30 108,16',
    sectors: [
      { id: 'ramp', label: 'TOLL RAMP', description: 'Widening into 3-lane elevated coastal expressway.', offsetM: 0 },
      { id: 'bridge', label: 'BAY BRIDGE', description: 'Mirror-wet deck reflections & cyan cat’s-eye studs.', offsetM: 16000 },
      { id: 'gantries', label: 'NEON GANTRIES', description: 'Flat-out 4-lane expressway under steel route arches.', offsetM: 34000 },
      { id: 'finish', label: 'WANGAN GATE', description: 'Midnight bayshore top-speed finish.', offsetM: 50000 },
    ],
  },

  // --- MIDDLE EAST (140 km Jebel Al-Noor & Empty Quarter) ---
  {
    id: 'me-full',
    regionTab: 'middleEast',
    mapId: 'middleEast',
    shortTitle: 'AL-NOOR',
    title: 'Jebel Al-Noor & Empty Quarter',
    subtitle: 'Wadi Al-Hamra → Jebel Jais → Dunes → Lit Skyline',
    startM: 2,
    endM: 139960,
    lengthKm: 140.0,
    lanesLabel: '2–4 Lanes',
    defaultTod: 'dusk',
    backdropClass: 'from-[#6b3620] via-[#9c582c] to-[#1e1512]',
    svgPath: 'M16,104 C44,102 26,76 64,74 C98,72 34,48 70,40 C102,34 86,18 106,12',
    sectors: [
      { id: 'wadi', label: 'WADI AL-HAMRA', description: 'Crimson terraced sandstone gorge with zero forest trees (0–30 km).', offsetM: 0 },
      { id: 'jais', label: 'JEBEL JAIS', description: 'Wide banked 3-lane twin-floodlit mountain climb (30–64 km).', offsetM: 30000 },
      { id: 'plateau', label: 'DUNE PLATEAU', description: 'High-speed golden sand-wisp sweepers (64–100 km).', offsetM: 64000 },
      { id: 'skyline', label: 'SKYLINE HWY', description: '4-lane desert expressway toward lit skyscrapers (100–140 km).', offsetM: 100000 },
    ],
  },
  {
    id: 'me-jais',
    regionTab: 'middleEast',
    mapId: 'middleEast',
    shortTitle: 'JEBEL JAIS',
    title: 'Jebel Jais · Floodlit Climb',
    subtitle: 'Banked 3-lane twin-lit limestone switchbacks',
    startM: 30000,
    endM: 68000,
    lengthKm: 38.0,
    lanesLabel: '3 Lanes',
    defaultTod: 'dusk',
    backdropClass: 'from-[#702a1d] via-[#b04e2a] to-[#1a100c]',
    svgPath: 'M18,98 C34,78 24,54 52,50 C80,46 62,24 98,18',
    sectors: [
      { id: 'base', label: 'CANYON ENTRY', description: 'Start of the wide banked 3-lane limestone climb.', offsetM: 0 },
      { id: 'lamps', label: 'TWIN LAMPS', description: '3000K twin-arm desert floodlights carving the ridge.', offsetM: 12000 },
      { id: 'oasis', label: 'OASIS PAVILION', description: 'Date palms & shaded Arabian desert rest canopy.', offsetM: 24000 },
      { id: 'finish', label: 'SUMMIT GATE', description: 'High desert crest descending onto the plateau.', offsetM: 36000 },
    ],
  },
  {
    id: 'me-dunes',
    regionTab: 'middleEast',
    mapId: 'middleEast',
    shortTitle: 'DUNES',
    title: 'Empty Quarter · Dune Highway',
    subtitle: '4-lane desert expressway into starry night skyline',
    startM: 72000,
    endM: 139960,
    lengthKm: 68.0,
    lanesLabel: '4 Lanes',
    defaultTod: 'night',
    backdropClass: 'from-[#281e2c] via-[#6c3f28] to-[#0f0c14]',
    svgPath: 'M14,96 C36,80 62,64 78,44 C92,28 102,22 108,14',
    sectors: [
      { id: 'plateau', label: 'SAND SWEEPERS', description: 'Golden dunes & blowing shoulder sand wisps.', offsetM: 0 },
      { id: 'highway', label: '4-LANE DUNES', description: 'Flat-out desert highway past floodlight masts.', offsetM: 28000 },
      { id: 'oasis', label: 'AL-NOOR OASIS', description: 'Date palm pocket & glowing rest pavilions.', offsetM: 48000 },
      { id: 'finish', label: 'SKYLINE SPIRE', description: 'Illuminated desert city horizon finish.', offsetM: 66000 },
    ],
  },

  // --- ENDLESS HORIZON ---
  {
    id: 'infinite-tour',
    regionTab: 'infinite',
    mapId: 'infinite',
    shortTitle: '∞ ENDLESS',
    title: 'Endless Horizon · World Tour',
    subtitle: 'Infinite procedural 1–4 lane pass + unique obstacles',
    startM: 2,
    endM: 999999,
    lengthKm: null,
    lanesLabel: '1–4 Lanes',
    defaultTod: 'dusk',
    backdropClass: 'from-[#1a2c38] via-[#4a3248] to-[#0f131b]',
    svgPath: 'M10,60 C24,22 48,22 60,60 C72,98 96,98 110,60 C96,22 72,22 60,60 C48,98 24,98 10,60',
    sectors: [
      { id: 's1', label: '0 KM · ALPINE', description: 'European mountain pass & dynamic Obstacle Director hazards.', offsetM: 0 },
      { id: 's2', label: '12 KM · JAPAN', description: 'Seamless transition into sakura touge & wet asphalt.', offsetM: 12000 },
      { id: 's3', label: '24 KM · DESERT', description: 'Dry terracotta cliffs, dunes & floodlit climbs.', offsetM: 24000 },
      { id: 's4', label: '36 KM · LOOP', description: 'Infinite loops with fresh obstacle seeds every pass.', offsetM: 36000 },
    ],
  },
];

export function getRouteById(id: string): RouteCatalogEntry {
  return ROUTE_CATALOG.find((r) => r.id === id) ?? ROUTE_CATALOG[0];
}

const svgPreviewPathCache = new Map<string, string>();

/** Returns the REAL computed 2D SVG spline silhouette from RouteEngine (`route.js`), cached once per route. */
export function getRoutePreviewSvgPath(entry: RouteCatalogEntry): string {
  const cached = svgPreviewPathCache.get(entry.id);
  if (cached) return cached;
  if (entry.mapId === 'infinite') {
    svgPreviewPathCache.set(entry.id, entry.svgPath);
    return entry.svgPath;
  }
  try {
    const computed = getPreviewPath(entry.mapId, entry.startM, entry.endM, 44) || entry.svgPath;
    svgPreviewPathCache.set(entry.id, computed);
    return computed;
  } catch {
    svgPreviewPathCache.set(entry.id, entry.svgPath);
    return entry.svgPath;
  }
}
