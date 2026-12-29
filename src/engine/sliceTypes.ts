import type { RosterCarId } from './vehicleRoster';
import type { GamepadStatus, InputMode, TouchConfig } from './input/InputTypes';

export type SliceGraphicsPreset = 'potato' | 'performance' | 'high' | 'ultra' | 'apex';
export type SliceTimeOfDay = 'dawn' | 'noon' | 'dusk' | 'twilight' | 'night';
export type SliceCameraMode = 'chaseFar' | 'chaseClose' | 'hood' | 'cockpit';

export type SliceMapId = 'europe' | 'japan' | 'middleEast' | 'infinite';
export type SliceBiomeId = 'europe' | 'japan' | 'middleEast';
export type SliceGameMode = 'checkpointRush' | 'freeDrive' | 'timeTrial' | 'roadRace' | 'tougeDuel';
export type HandlingPresetId = 'touring' | 'sport' | 'proSim' | 'tougeDrift';
export type PhotoGradeId = 'dusk' | 'kodachrome' | 'midnight' | 'raw';
export type ReplayCameraId = 'chase' | 'heli' | 'trackside' | 'hood';

export interface RaceStatusTelemetry {
  position: number;
  totalCars: number;
  gapMeters: number; // Touge Lead (+) / Chase (-) gap OR race gap
  ghostDeltaS: number | null;
  bestTimeS: number | null;
}

export interface PhotoModeState {
  active: boolean;
  fov: number;
  rollDeg: number;
  grade: PhotoGradeId;
  hideUi: boolean;
  aperture?: 0 | 1 | 2; // 0 Deep focus, 1 f/2.8, 2 f/1.4
  focus?: 0 | 1; // 0 Car, 1 Landscape
}

export interface ReplayState {
  active: boolean;
  playing: boolean;
  cursor: number; // 0..1
  speed: 0.25 | 0.5 | 1;
  durationS: number;
  camera: ReplayCameraId;
}

export interface SliceRoadSample {
  s: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  ry: number;
  rz: number;
  ux: number;
  uy: number;
  uz: number;
  yaw: number;
  pitch: number;
  bank: number;
  curvature: number;
  width: number;
  lanes: 1 | 2 | 3 | 4;
  surface: 'asphalt' | 'cobble';
  tunnel: boolean;
  viaduct: boolean;
  village: boolean;
  coastal: boolean;
  lake: boolean;
  gutter: -1 | 0 | 1;
  landmark: 'none' | 'lighthouse' | 'torii' | 'cableBridge' | 'tollPlaza' | 'desertPavilion';
  biome: SliceBiomeId;
  zoneA: GeoZoneType;
  zoneB: GeoZoneType;
  zoneBlend: number;
  zoneName: string;
  sectionName: string;
}

export interface SliceRoadQuery {
  readonly routeLengthM: number;
  readonly isInfinite: boolean;
  sampleInto(s: number, out: SliceRoadSample): SliceRoadSample;
  projectXZ(x: number, z: number, hintS?: number): { s: number; offset: number };
}

export interface LatchedImpact {
  active: boolean;
  speedKmh: number;
  heavy: boolean;
  severe: boolean;
  traffic: boolean;
  side: number;
  contactX: number;
  contactY: number;
  contactZ: number;
  normalX: number;
  normalZ: number;
  deltaV: number;
}

export type GeoZoneType =
  | 'glacialBasin'
  | 'alpineCrag'
  | 'limestoneCanyon'
  | 'timberSwitchbacks'
  | 'coastalCliff'
  | 'sandDunes';

export type RadioStationId = 'sera' | 'bayshore' | 'touge' | 'alnoor' | 'off';
export type EngineArchId = 'flat6' | 'v8' | 'i6' | 'v10' | 'rotary';

export interface AudioSettings {
  master: number; // 0..1
  music: number; // 0..1
  engine: number; // 0..1
  sfx: number; // 0..1
  station: RadioStationId;
  engineArch: EngineArchId;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: 0.78,
  music: 0.62,
  engine: 0.72,
  sfx: 0.7,
  station: 'sera',
  engineArch: 'flat6',
};

export interface CheckpointTelemetry {
  active: boolean;
  finished: boolean;
  failed: boolean;
  timerS: number;
  splitDeltaS: number | null;
  splitBannerTimer: number;
  nextCheckpointDistM: number;
  gateIndex: number;
  totalGates: number | null; // null in Infinite Horizon
  medal: 'Gold' | 'Silver' | 'Bronze' | null;
  bonusEarnedS: number;
}

export interface SliceMinimapPoint {
  x: number;
  z: number;
  width: number;
  severity: number; // 0 straight .. 1 hairpin
}

export interface SteeringConfig {
  /** Ramp time in seconds to travel from 0 -> 1 full lock (default ~0.53s => 1.9/s) */
  rampTimeS: number;
  /** Non-linear response power exponent (default 1.9) */
  curveExponent: number;
  /** High-speed lock attenuation exponent in 28/(1+(v/16)^attenuation) (default 1.65) */
  highSpeedAttenuation: number;
  /** Front slip-angle saturation clamping (~8 deg peak grip, default ON) */
  slipAngleClamp: boolean;
}

export const DEFAULT_STEERING_CONFIG: SteeringConfig = {
  rampTimeS: 0.426, // 1 / 2.35 / s responsive keyboard turn-in
  curveExponent: 1.65,
  highSpeedAttenuation: 1.55,
  slipAngleClamp: true,
};

export interface SteeringTelemetry {
  steerState: number; // -1..1 internal damped state
  curvedInput: number; // after power curve
  maxLockDeg: number; // velocity-attenuated center lock limit
  centerAngleDeg: number; // clamped commanded delta_c
  frontLeftDeg: number; // Ackermann FL yaw (Three.js deg)
  frontRightDeg: number; // Ackermann FR yaw (Three.js deg)
  rearLeftDeg: 0; // Strictly locked 0°
  rearRightDeg: 0; // Strictly locked 0°
  frontSlipDeg: number; // peak front tire slip angle
  chassisSlipDeg: number; // body slip angle
  escActive: boolean;
}

export interface ComboTelemetry {
  active: boolean;
  label: string;
  score: number;
  multiplier: number;
  driftDeg: number;
}

export interface CarStyleConfig {
  paintColor: string;
  finish: 0 | 1 | 2; // 0 Gloss, 1 Satin, 2 Pearl
  rimColor: 0 | 1 | 2 | 3; // 0 Factory, 1 Silver, 2 Bronze, 3 Graphite
  plateText: string;
}

export const DEFAULT_CAR_STYLE: CarStyleConfig = {
  paintColor: '#7f1420', // Horizon Satin Crimson
  finish: 1, // Satin
  rimColor: 2, // Satin Bronze
  plateText: 'HZ 001 APX',
};

export interface SliceHudState {
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gear: number; // -1 R, 1..6
  distanceKm: number;
  totalKm: number | null; // null in Infinite Horizon
  lanes: number;
  sectionName: string;
  zoneName: string;
  biomeId: SliceBiomeId;
  mapId: SliceMapId;
  worldTour: boolean;
  gameMode: SliceGameMode;
  gutterHooked: boolean;
  fps: number;
  frameTimeMs: number;
  activeChunks: number;
  drawCalls: number;
  triangles: number;
  drsScale: number;
  drsEnabled: boolean;
  originShifts: number;
  inTunnel: boolean;
  drifting: boolean;
  heading: number;
  playerX: number;
  playerZ: number;
  minimap: SliceMinimapPoint[];
  cameraMode: SliceCameraMode;
  timeOfDay: SliceTimeOfDay;
  preset: SliceGraphicsPreset;
  started: boolean;
  finished: boolean;
  elapsedS: number;
  topSpeedKmh: number;
  steeringConfig: SteeringConfig;
  steering: SteeringTelemetry;
  checkpoint: CheckpointTelemetry;
  audio: AudioSettings;
  radioToast: string | null;
  combo?: ComboTelemetry;
  carStyle?: CarStyleConfig;
  carId?: RosterCarId;
  handlingPreset?: HandlingPresetId;
  manualTransmission?: boolean;
  lightsOn?: boolean;
  inputMode?: InputMode;
  gamepadStatus?: GamepadStatus;
  touchConfig?: TouchConfig;
  raceStatus?: RaceStatusTelemetry;
  photoMode?: PhotoModeState;
  replay?: ReplayState;
  contextLost?: boolean;
  toggleDebugRequested?: boolean;
  pauseRequested?: boolean;
  crashPhysicsEnabled?: boolean;
  wrecked?: boolean;
  impactFlash?: number; // 0..1 chromatic flash decay on heavy crash
  driftAngleDeg?: number;
  routeId?: string;
  routeTitle?: string;
  routeDirection?: 'forward' | 'reverse';
  reversingRoute?: boolean;
  boostCharge?: number; // 0..1 drift/boost energy gauge
  laneAssistEnabled?: boolean;
  loopIndex?: number;
  infiniteLoop?: boolean;
  hazardAlert?: string | null;
}

export interface SlicePresetConfig {
  id: SliceGraphicsPreset;
  label: string;
  detail: string;
  maxDpr: number;
  shadows: boolean;
  shadowMapSize: number;
  planarReflections: boolean;
  bloom: boolean;
  /** Load-ahead arc-length radius (m) for the 160m chunk streamer */
  drawAhead: number;
  /** Unload-behind arc-length radius (m) */
  keepBehind: number;
  foliageScale: number;
}

export const SLICE_PRESETS: Record<SliceGraphicsPreset, SlicePresetConfig> = {
  potato: {
    id: 'potato',
    label: 'Potato',
    detail: '0.65× DPR · 320m chunks',
    maxDpr: 0.65,
    shadows: false,
    shadowMapSize: 512,
    planarReflections: false,
    bloom: false,
    drawAhead: 320,
    keepBehind: 160,
    foliageScale: 0.42,
  },
  performance: {
    id: 'performance',
    label: 'Performance',
    detail: '0.85× DPR · 480m chunks',
    maxDpr: 0.85,
    shadows: true,
    shadowMapSize: 1024,
    planarReflections: false,
    bloom: false,
    drawAhead: 480,
    keepBehind: 160,
    foliageScale: 0.72,
  },
  high: {
    id: 'high',
    label: 'High',
    detail: '1.0× DPR · 640m · Planar',
    maxDpr: 1.0,
    shadows: true,
    shadowMapSize: 1024,
    planarReflections: true,
    bloom: true,
    drawAhead: 640,
    keepBehind: 160,
    foliageScale: 1.0,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    detail: '1.5× DPR · 960m · 2K Shadow',
    maxDpr: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    planarReflections: true,
    bloom: true,
    drawAhead: 960,
    keepBehind: 160,
    foliageScale: 1.35,
  },
  apex: {
    id: 'apex',
    label: 'APEX',
    detail: '2.0× SSAA · 960m · Max LOD',
    maxDpr: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    planarReflections: true,
    bloom: true,
    drawAhead: 960,
    keepBehind: 160,
    foliageScale: 1.65,
  },
};
