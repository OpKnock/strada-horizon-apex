import type {
  CarCustomization,
  CarId,
  CarSpec,
  GameModeId,
  GraphicsTier,
  GraphicsTierSpec,
  MapId,
  TimePresetId,
  WeatherId,
} from './types';

export const CAR_SPECS: Record<CarId, CarSpec> = {
  valdosta: {
    id: 'valdosta',
    name: 'Valdosta 9R GT',
    brand: 'Valdosta',
    inspiredBy: 'Rear-engine alpine track coupe',
    layout: 'RR',
    drivetrain: 'RWD',
    engineLabel: '4.0L NA Flat-6',
    soundType: 'flat6',
    basePowerHp: 518,
    baseTorqueNm: 465,
    baseWeightKg: 1450,
    redlineRpm: 9000,
    idleRpm: 950,
    peakTorqueRpm: 6100,
    topSpeedKmh: 308,
    gearRatios: [3.36, 2.08, 1.52, 1.21, 1.0, 0.85],
    finalDrive: 3.88,
    length: 4.55,
    width: 1.92,
    height: 1.27,
    wheelbase: 2.46,
    trackWidth: 1.66,
    wheelRadius: 0.34,
    defaultColor: '#d97706',
    defaultWing: true,
    frontBias: 0.4,
    aeroDownforceBase: 1.35,
    dragCoeff: 0.33,
    gripBase: 1.18,
    defaultAspiration: 'na',
  },
  marchetti: {
    id: 'marchetti',
    name: 'Marchetti F88 Competizione',
    brand: 'Marchetti',
    inspiredBy: 'Mid-engine Italian twin-turbo berlinetta',
    layout: 'MR',
    drivetrain: 'RWD',
    engineLabel: '3.9L Twin-Turbo V8',
    soundType: 'v8cp',
    basePowerHp: 710,
    baseTorqueNm: 770,
    baseWeightKg: 1385,
    redlineRpm: 8000,
    idleRpm: 900,
    peakTorqueRpm: 3800,
    topSpeedKmh: 340,
    gearRatios: [3.15, 2.12, 1.54, 1.19, 0.96, 0.78],
    finalDrive: 3.55,
    length: 4.61,
    width: 1.98,
    height: 1.21,
    wheelbase: 2.65,
    trackWidth: 1.72,
    wheelRadius: 0.345,
    defaultColor: '#dc2626',
    defaultWing: false,
    frontBias: 0.43,
    aeroDownforceBase: 1.28,
    dragCoeff: 0.31,
    gripBase: 1.16,
    defaultAspiration: 'turbo',
  },
  kuroda: {
    id: 'kuroda',
    name: 'Kuroda R-GT V-Spec',
    brand: 'Kuroda',
    inspiredBy: 'All-weather JDM twin-turbo icon',
    layout: 'FR',
    drivetrain: 'AWD',
    engineLabel: '2.8L Twin-Turbo Inline-6',
    soundType: 'i6t',
    basePowerHp: 560,
    baseTorqueNm: 610,
    baseWeightKg: 1520,
    redlineRpm: 8200,
    idleRpm: 850,
    peakTorqueRpm: 4400,
    topSpeedKmh: 305,
    gearRatios: [3.48, 2.18, 1.51, 1.17, 0.96, 0.79],
    finalDrive: 3.72,
    length: 4.6,
    width: 1.85,
    height: 1.35,
    wheelbase: 2.66,
    trackWidth: 1.6,
    wheelRadius: 0.335,
    defaultColor: '#2563eb',
    defaultWing: true,
    frontBias: 0.56,
    aeroDownforceBase: 1.05,
    dragCoeff: 0.34,
    gripBase: 1.2,
    defaultAspiration: 'turbo',
  },
  santoro: {
    id: 'santoro',
    name: 'Santoro V10 Stradale',
    brand: 'Santoro',
    inspiredBy: 'Wedge-profile naturally aspirated V10',
    layout: 'MR',
    drivetrain: 'AWD',
    engineLabel: '5.2L NA V10',
    soundType: 'v10',
    basePowerHp: 640,
    baseTorqueNm: 600,
    baseWeightKg: 1420,
    redlineRpm: 8600,
    idleRpm: 980,
    peakTorqueRpm: 6500,
    topSpeedKmh: 332,
    gearRatios: [3.22, 2.14, 1.55, 1.22, 0.99, 0.81],
    finalDrive: 3.68,
    length: 4.56,
    width: 1.99,
    height: 1.16,
    wheelbase: 2.62,
    trackWidth: 1.74,
    wheelRadius: 0.345,
    defaultColor: '#eab308',
    defaultWing: true,
    frontBias: 0.43,
    aeroDownforceBase: 1.3,
    dragCoeff: 0.3,
    gripBase: 1.22,
    defaultAspiration: 'na',
  },
  aoyama: {
    id: 'aoyama',
    name: 'Aoyama Apex-7 Spirit',
    brand: 'Aoyama',
    inspiredBy: 'Featherweight rotary touge coupe',
    layout: 'FMR',
    drivetrain: 'RWD',
    engineLabel: '1.3L Twin-Rotor Turbo',
    soundType: 'rotary',
    basePowerHp: 390,
    baseTorqueNm: 410,
    baseWeightKg: 1210,
    redlineRpm: 8800,
    idleRpm: 1050,
    peakTorqueRpm: 5000,
    topSpeedKmh: 286,
    gearRatios: [3.48, 2.02, 1.39, 1.0, 0.82, 0.72],
    finalDrive: 4.1,
    length: 4.29,
    width: 1.79,
    height: 1.23,
    wheelbase: 2.43,
    trackWidth: 1.54,
    wheelRadius: 0.32,
    defaultColor: '#f8fafc',
    hasPopups: true,
    defaultWing: true,
    frontBias: 0.5,
    aeroDownforceBase: 0.92,
    dragCoeff: 0.29,
    gripBase: 1.09,
    defaultAspiration: 'turbo',
  },
  stuttgart: {
    id: 'stuttgart',
    name: 'Stuttgart GT-Black',
    brand: 'Stuttgart',
    inspiredBy: 'Long-hood twin-turbo V8 grand tourer',
    layout: 'FMR',
    drivetrain: 'RWD',
    engineLabel: '4.0L Flat-Plane TT V8',
    soundType: 'v8tt',
    basePowerHp: 720,
    baseTorqueNm: 800,
    baseWeightKg: 1540,
    redlineRpm: 7500,
    idleRpm: 800,
    peakTorqueRpm: 3200,
    topSpeedKmh: 328,
    gearRatios: [3.28, 2.1, 1.48, 1.15, 0.93, 0.77],
    finalDrive: 3.46,
    length: 4.68,
    width: 1.98,
    height: 1.26,
    wheelbase: 2.63,
    trackWidth: 1.73,
    wheelRadius: 0.35,
    defaultColor: '#64748b',
    defaultWing: true,
    frontBias: 0.48,
    aeroDownforceBase: 1.38,
    dragCoeff: 0.33,
    gripBase: 1.15,
    defaultAspiration: 'turbo',
  },
};

export const CAR_ORDER: CarId[] = [
  'valdosta',
  'marchetti',
  'kuroda',
  'santoro',
  'aoyama',
  'stuttgart',
];

export const PAINT_SWATCHES = [
  { name: 'Alpine Amber', hex: '#d97706' },
  { name: 'Rosso Corsa', hex: '#dc2626' },
  { name: 'Bayside Blue', hex: '#2563eb' },
  { name: 'Giallo Modena', hex: '#eab308' },
  { name: 'Championship White', hex: '#f4f4f5' },
  { name: 'Obsidian Slate', hex: '#1e293b' },
  { name: 'Selenite Grey', hex: '#64748b' },
  { name: 'British Emerald', hex: '#065f46' },
  { name: 'Midnight Plum', hex: '#581c87' },
  { name: 'Desert Bronze', hex: '#92400e' },
];

export const CALIPER_SWATCHES = [
  '#ef4444',
  '#f59e0b',
  '#eab308',
  '#06b6d4',
  '#22c55e',
  '#f8fafc',
];

export const RIM_STYLES = [
  'Split 5-Spoke',
  'Mesh Motorsport',
  'Center-Lock 10',
  'Deep-Dish Forged',
  'Aero Turbofan',
];

export const TUNING_PRESETS: Record<
  string,
  {
    label: string;
    values: Pick<
      CarCustomization,
      | 'rideHeight'
      | 'camber'
      | 'stiffness'
      | 'brakeBias'
      | 'lsdLock'
      | 'aeroDownforce'
      | 'finalDriveScale'
    >;
  }
> = {
  grip: {
    label: 'Grip Track',
    values: {
      rideHeight: -0.04,
      camber: -3.2,
      stiffness: 1.32,
      brakeBias: 0.64,
      lsdLock: 0.52,
      aeroDownforce: 1.48,
      finalDriveScale: 1.04,
    },
  },
  balanced: {
    label: 'Mountain Balanced',
    values: {
      rideHeight: -0.01,
      camber: -1.8,
      stiffness: 1.0,
      brakeBias: 0.62,
      lsdLock: 0.45,
      aeroDownforce: 1.05,
      finalDriveScale: 1.0,
    },
  },
  drift: {
    label: 'Touge Drift',
    values: {
      rideHeight: -0.02,
      camber: -4.2,
      stiffness: 1.15,
      brakeBias: 0.54,
      lsdLock: 0.88,
      aeroDownforce: 0.72,
      finalDriveScale: 1.14,
    },
  },
  topspeed: {
    label: 'Top Speed',
    values: {
      rideHeight: -0.05,
      camber: -1.2,
      stiffness: 1.2,
      brakeBias: 0.66,
      lsdLock: 0.38,
      aeroDownforce: 0.64,
      finalDriveScale: 0.84,
    },
  },
};

export function createDefaultCustomization(carId: CarId): CarCustomization {
  const spec = CAR_SPECS[carId];
  return {
    carId,
    paintColor: spec.defaultColor,
    paintSecondary: '#0f172a',
    paintFinish: 'metallic',
    rimStyle: carId === 'aoyama' ? 3 : carId === 'kuroda' ? 1 : 2,
    rimColor: carId === 'aoyama' ? '#eab308' : '#d4d4d8',
    caliperColor: carId === 'valdosta' ? '#f59e0b' : '#ef4444',
    windowTint: 0.55,
    carbonHood: false,
    carbonRoof: carId === 'valdosta' || carId === 'stuttgart',
    bodykit: 'street',
    wingEnabled: spec.defaultWing ?? false,
    underglowEnabled: false,
    underglowColor: '#f59e0b',
    plateText:
      carId === 'aoyama'
        ? 'APEX 7'
        : carId === 'kuroda'
          ? 'RGT 34'
          : carId === 'valdosta'
            ? '9R GT3'
            : carId === 'marchetti'
              ? 'F88 CO'
              : carId === 'santoro'
                ? 'V10 ST'
                : 'GT BLK',
    livery: carId === 'valdosta' ? 'stripes' : carId === 'aoyama' ? 'touge' : 'none',
    liveryColor: '#f8fafc',
    aspiration: spec.defaultAspiration,
    exhaust: 'sport',
    weightReduction: 0,
    tires: 'semislick',
    carbonBrakes: true,
    racingGearbox: false,
    rideHeight: -0.01,
    camber: -1.8,
    stiffness: 1.0,
    brakeBias: 0.62,
    lsdLock: 0.48,
    aeroDownforce: 1.05,
    finalDriveScale: 1.0,
  };
}

export interface MapSpec {
  id: MapId;
  name: string;
  region: string;
  subtitle: string;
  lengthM: number;
  defaultTime: number;
  defaultWeather: WeatherId;
  accentHex: string;
  bossName: string;
  bossCar: CarId;
}

export const MAP_SPECS: Record<MapId, MapSpec> = {
  europe: {
    id: 'europe',
    name: 'Passo Aurelia',
    region: 'Europe',
    subtitle: 'Alpine hairpins, stone viaducts, rock tunnels & cliffside coast',
    lengthM: 30000,
    defaultTime: 17.65, // radiant golden-indigo alpine dusk
    defaultWeather: 'clear',
    accentHex: '#f59e0b',
    bossName: 'L. Bellini',
    bossCar: 'marchetti',
  },
  japan: {
    id: 'japan',
    name: 'Kurokaze Touge & Bayshore',
    region: 'Japan',
    subtitle: 'Cedar switchbacks, gutter hooks, sakura canopies & neon expressway',
    lengthM: 30000,
    defaultTime: 18.25, // twilight violet-rose touge
    defaultWeather: 'rain',
    accentHex: '#e11d48',
    bossName: 'K. Takahashi',
    bossCar: 'aoyama',
  },
  middleeast: {
    id: 'middleeast',
    name: 'Jebel Al-Noor',
    region: 'Middle East',
    subtitle: 'Crimson canyon, banked amber mountain climb & 4-lane desert highway',
    lengthM: 30000,
    defaultTime: 17.35, // glowing Arabian sunset
    defaultWeather: 'clear',
    accentHex: '#fb923c',
    bossName: 'T. Al-Mansoor',
    bossCar: 'santoro',
  },
};

export const MODE_SPECS: Record<
  GameModeId,
  { id: GameModeId; label: string; summary: string }
> = {
  checkpoint: {
    id: 'checkpoint',
    label: 'Checkpoint Rush',
    summary: 'OutRun arches, split deltas, forks & countdown clock',
  },
  infinite: {
    id: 'infinite',
    label: 'Infinite Horizon',
    summary: 'Endless procedural road with evolving sky & weather',
  },
  worldtour: {
    id: 'worldtour',
    label: 'World Tour',
    summary: 'Seamless Europe → Japan → Middle East transitions every 15 km',
  },
  touge: {
    id: 'touge',
    label: 'Touge 1v1 Duel',
    summary: 'Cat-and-mouse downhill duel with live lead/chase gap bar',
  },
  race: {
    id: 'race',
    label: 'Road Race',
    summary: 'Pack battle against 5 lane-aware AI rivals',
  },
  timetrial: {
    id: 'timetrial',
    label: 'Time Trial',
    summary: 'Clean sector splits against your saved Ghost Car',
  },
  freedrive: {
    id: 'freedrive',
    label: 'Free Drive',
    summary: 'Open pass with live weather, time-of-day & Photo Mode',
  },
};

export const GRAPHICS_TIERS: Record<GraphicsTier, GraphicsTierSpec> = {
  potato: {
    id: 'potato',
    label: 'Ultra Mobile / Potato',
    maxDpr: 0.65,
    shadows: false,
    shadowMapSize: 512,
    drawDistance: 260,
    foliageDensity: 0.45,
    maxTraffic: 4,
    rainCount: 160,
    dynamicLights: 2,
    wetReflections: true,
    godRays: false,
  },
  performance: {
    id: 'performance',
    label: 'Performance',
    maxDpr: 0.85,
    shadows: true,
    shadowMapSize: 1024,
    drawDistance: 360,
    foliageDensity: 0.7,
    maxTraffic: 8,
    rainCount: 280,
    dynamicLights: 2,
    wetReflections: true,
    godRays: false,
  },
  high: {
    id: 'high',
    label: 'High',
    maxDpr: 1.0,
    shadows: true,
    shadowMapSize: 1024,
    drawDistance: 460,
    foliageDensity: 1.0,
    maxTraffic: 12,
    rainCount: 450,
    dynamicLights: 3,
    wetReflections: true,
    godRays: true,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    maxDpr: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    drawDistance: 580,
    foliageDensity: 1.25,
    maxTraffic: 16,
    rainCount: 650,
    dynamicLights: 4,
    wetReflections: true,
    godRays: true,
  },
  apex: {
    id: 'apex',
    label: 'APEX / Overdrive',
    maxDpr: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    drawDistance: 720,
    foliageDensity: 1.5,
    maxTraffic: 20,
    rainCount: 850,
    dynamicLights: 4,
    wetReflections: true,
    godRays: true,
  },
};

export const TIME_PRESETS: Record<TimePresetId, { label: string; hour: number }> = {
  dawn: { label: 'Dawn', hour: 6.2 },
  day: { label: 'Day', hour: 13.0 },
  dusk: { label: 'Dusk', hour: 19.25 },
  night: { label: 'Night', hour: 22.5 },
};

export const WEATHER_LABELS: Record<WeatherId, string> = {
  clear: 'Clear',
  overcast: 'Overcast',
  rain: 'Rain',
  storm: 'Thunderstorm',
  fog: 'Alpine Fog',
};
