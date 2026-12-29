export type GamePhase =
  | 'title'
  | 'playing'
  | 'paused'
  | 'garage'
  | 'photo'
  | 'replay'
  | 'gameover';

export type MapId = 'europe' | 'japan' | 'middleeast';

export type GameModeId =
  | 'checkpoint'
  | 'infinite'
  | 'worldtour'
  | 'touge'
  | 'race'
  | 'timetrial'
  | 'freedrive';

export type CarId =
  | 'valdosta'
  | 'marchetti'
  | 'kuroda'
  | 'santoro'
  | 'aoyama'
  | 'stuttgart';

export type GraphicsTier =
  | 'potato'
  | 'performance'
  | 'high'
  | 'ultra'
  | 'apex';

export type WeatherId = 'clear' | 'overcast' | 'rain' | 'storm' | 'fog';

export type TimePresetId = 'dawn' | 'day' | 'dusk' | 'night';

export type CameraMode =
  | 'chaseFar'
  | 'chaseClose'
  | 'hood'
  | 'bumper'
  | 'cockpit'
  | 'orbit';

export type HudMode = 'clean' | 'minimal' | 'telemetry';

export type PaintFinish =
  | 'gloss'
  | 'metallic'
  | 'matte'
  | 'satin'
  | 'pearl'
  | 'chameleon';

export type BodykitPreset = 'stock' | 'street' | 'gt' | 'widebody';

export type LiveryId = 'none' | 'stripes' | 'touge' | 'heritage' | 'apex';

export type RimStyle = 0 | 1 | 2 | 3 | 4;

export type AspirationType = 'na' | 'turbo' | 'supercharger';

export type ExhaustType = 'stock' | 'sport' | 'titanium';

export type TireCompound = 'street' | 'semislick' | 'race';

export type HandlingPreset = 'touring' | 'sport' | 'pro';

export type TransmissionMode = 'auto' | 'manual' | 'clutch';

export type TrafficDensity = 'off' | 'low' | 'medium' | 'rush';

export type RadioStation = 'off' | 'alpine' | 'synthwave' | 'eurobeat';

export type SurfaceType =
  | 'asphalt'
  | 'wet'
  | 'puddle'
  | 'cobble'
  | 'gutter'
  | 'sand';

export type DamageMode = 'off' | 'cosmetic' | 'simulation';

export type MobileControlMode = 'slider' | 'wheel' | 'gyro';

export type ColorGradeId = 'raw' | 'dusk' | 'kodachrome' | 'midnight';

export interface CarSpec {
  id: CarId;
  name: string;
  brand: string;
  inspiredBy: string;
  layout: 'RR' | 'MR' | 'FMR' | 'FR';
  drivetrain: 'RWD' | 'AWD';
  engineLabel: string;
  soundType: 'flat6' | 'v8cp' | 'i6t' | 'v10' | 'rotary' | 'v8tt';
  basePowerHp: number;
  baseTorqueNm: number;
  baseWeightKg: number;
  redlineRpm: number;
  idleRpm: number;
  peakTorqueRpm: number;
  topSpeedKmh: number;
  gearRatios: number[];
  finalDrive: number;
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  trackWidth: number;
  wheelRadius: number;
  defaultColor: string;
  hasPopups?: boolean;
  defaultWing?: boolean;
  frontBias: number; // weight distribution front fraction
  aeroDownforceBase: number;
  dragCoeff: number;
  gripBase: number;
  defaultAspiration: AspirationType;
}

export interface CarCustomization {
  carId: CarId;
  paintColor: string;
  paintSecondary: string;
  paintFinish: PaintFinish;
  rimStyle: RimStyle;
  rimColor: string;
  caliperColor: string;
  windowTint: number; // 0.1 - 0.92
  carbonHood: boolean;
  carbonRoof: boolean;
  bodykit: BodykitPreset;
  wingEnabled: boolean;
  underglowEnabled: boolean;
  underglowColor: string;
  plateText: string;
  livery: LiveryId;
  liveryColor: string;
  // Upgrades
  aspiration: AspirationType;
  exhaust: ExhaustType;
  weightReduction: number; // 0 - 3
  tires: TireCompound;
  carbonBrakes: boolean;
  racingGearbox: boolean;
  // Tuning sliders
  rideHeight: number; // -0.06 to +0.06
  camber: number; // -5 to 0 deg
  stiffness: number; // 0.7 to 1.4
  brakeBias: number; // 0.50 to 0.75 front
  lsdLock: number; // 0.15 to 0.95
  aeroDownforce: number; // 0.6 to 1.6
  finalDriveScale: number; // 0.80 to 1.25
}

export interface AssistSettings {
  handling: HandlingPreset;
  abs: boolean;
  tcs: boolean;
  esc: boolean;
  driftAssist: boolean;
  transmission: TransmissionMode;
  damage: DamageMode;
}

export interface GameSettings {
  graphicsTier: GraphicsTier;
  autoDrs: boolean;
  speedLines: boolean;
  traffic: TrafficDensity;
  weather: WeatherId;
  timeOfDay: number; // 0 - 24 hours
  dynamicWeather: boolean;
  timeScale: number; // 0.25 - 1.0
  hudMode: HudMode;
  radioStation: RadioStation;
  masterVolume: number;
  engineVolume: number;
  radioVolume: number;
  cameraMode: CameraMode;
  mobileControlMode: MobileControlMode;
  aiDifficulty: 'casual' | 'pro' | 'legend';
  assists: AssistSettings;
  headlightsOn: boolean;
  highBeams: boolean;
}

export interface WheelTelemetry {
  slipAngle: number;
  slipRatio: number;
  temp: number; // 20 - 140 C
  wear: number; // 0 - 1 (1 fresh)
  compression: number; // 0 - 1
  load: number; // normalized
  brakeTemp: number; // 20 - 950 C
  surface: SurfaceType;
}

export interface SkillEvent {
  label: string;
  points: number;
  timeLeft: number;
}

export interface MinimapSample {
  x: number;
  z: number;
  width: number;
  severity: number; // 0 straight - 1 hairpin
}

export interface HazardAlert {
  label: string;
  distanceM: number;
  severity: 'info' | 'warn' | 'critical';
}

export interface HudSnapshot {
  phase: GamePhase;
  mapId: MapId;
  modeId: GameModeId;
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gear: number; // -1 R, 0 N, 1..6
  throttle: number;
  brake: number;
  clutch: number;
  steer: number;
  handbrake: boolean;
  turboBoost: number; // 0 - 1
  absActive: boolean;
  tcsActive: boolean;
  airbrakeActive: boolean;
  drafting: boolean;
  gutterHook: boolean;
  headlightsOn: boolean;
  highBeams: boolean;
  signal: 'off' | 'left' | 'right' | 'hazard';
  surface: SurfaceType;
  inTunnel: boolean;
  damagePct: number;
  gLat: number;
  gLong: number;
  wheels: [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry];
  // Progression & Modes
  distanceM: number;
  routeLengthM: number;
  elapsedS: number;
  checkpointTimerS: number;
  checkpointIndex: number;
  lastSplitDeltaS: number | null;
  checkpointFlash: number;
  // Skill chain
  skillActivePoints: number;
  skillMultiplier: number;
  skillTimerFrac: number;
  skillLabel: string;
  skillFrenzy: boolean;
  bankedScore: number;
  credits: number;
  xp: number;
  // Zones & traps
  zoneToast: string | null;
  zoneToastSub: string | null;
  // Fork prompt
  forkUpcoming: boolean;
  forkChoice: 'left' | 'right';
  forkLeftLabel: string;
  forkRightLabel: string;
  // Race / Touge
  racePosition: number;
  raceTotal: number;
  tougeGapM: number; // positive = player ahead
  tougeLeader: 'player' | 'boss';
  tougeBossName: string;
  // Rewind & Replay
  rewinding: boolean;
  rewindAvailFrac: number;
  replayTimeS: number;
  replayDurationS: number;
  replayPlaying: boolean;
  replaySpeed: number;
  replayCam: string;
  // Performance profiler
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  drsScale: number;
  activeTier: GraphicsTier;
  // Navigation
  hazard: HazardAlert | null;
  minimapPoints: MinimapSample[];
  minimapPlayerX: number;
  minimapPlayerZ: number;
  minimapHeading: number;
  // Weather/time
  weather: WeatherId;
  timeOfDay: number;
  cameraMode: CameraMode;
  radioStation: RadioStation;
  // WorldTour transition banner
  tourRegionName: string | null;
}

export interface RaceResultSnapshot {
  modeId: GameModeId;
  mapId: MapId;
  finishTimeS: number;
  distanceM: number;
  score: number;
  creditsEarned: number;
  xpEarned: number;
  medal: 'Gold' | 'Silver' | 'Bronze' | 'Complete';
  position: number;
  totalRacers: number;
  topSpeedKmh: number;
  maxChain: number;
  victory: boolean;
  reason: string;
}

export interface PhotoSettings {
  fov: number;
  exposure: number;
  roll: number;
  dofBlur: number;
  shutterBlur: number;
  colorGrade: ColorGradeId;
  hideUi: boolean;
}

export interface GhostSample {
  t: number;
  s: number;
  offset: number;
  yaw: number;
}

export interface SavedData {
  credits: number;
  xp: number;
  selectedCarId: CarId;
  customizations: Record<CarId, CarCustomization>;
  bestTimes: Record<string, number>;
  speedTrapStars: Record<string, number>;
  ghosts: Record<string, GhostSample[]>;
  settings: GameSettings;
}

export interface GraphicsTierSpec {
  id: GraphicsTier;
  label: string;
  maxDpr: number;
  shadows: boolean;
  shadowMapSize: number;
  drawDistance: number;
  foliageDensity: number;
  maxTraffic: number;
  rainCount: number;
  dynamicLights: number;
  wetReflections: boolean;
  godRays: boolean;
}
