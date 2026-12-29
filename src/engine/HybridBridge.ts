import * as THREE from 'three';
import { RADIO_STATIONS } from './audio/AudioTypes';
import { MotorsportAudioEngine } from './audio/MotorsportAudioEngine';
import { BridgeRivals } from './BridgeRivals';
import { BridgeSceneFx } from './BridgeSceneFx';
import { DriftAndCrashFx } from './fx/DriftAndCrashFx';
import { InputManager } from './input/InputManager';
import type { InputMode, TouchConfig } from './input/InputTypes';
import { GhostManager, ReplayBuffer } from './replay/ReplayAndGhost';
import {
  STEER_RETURN_RATE,
  STEER_REVERSAL_RATE,
  SlicePhysics,
  applySteeringCurve,
  maxLockDegForSpeed,
  stepSteeringFilter,
} from './slicePhysics';
import {
  DEFAULT_CAR_STYLE,
  DEFAULT_STEERING_CONFIG,
  type AudioSettings,
  type CarStyleConfig,
  type ComboTelemetry,
  type HandlingPresetId,
  type PhotoGradeId,
  type PhotoModeState,
  type RaceStatusTelemetry,
  type ReplayState,
  type SliceBiomeId,
  type SliceCameraMode,
  type SliceGameMode,
  type SliceGraphicsPreset,
  type SliceHudState,
  type SliceMapId,
  type SliceMinimapPoint,
  type SliceRoadQuery,
  type SliceRoadSample,
  type SliceTimeOfDay,
  type SteeringConfig,
} from './sliceTypes';
import { getRouteById, type RouteCatalogEntry, type RouteDirection } from './routeCatalog';
import { getRosterCar, VEHICLE_ROSTER, type RosterCarId } from './vehicleRoster';
import { ObstacleDirector } from './world/ObstacleDirector';
import { acquireScreenWakeLock, releaseScreenWakeLock, triggerHaptic } from '../platform/androidBridge';
import * as ogRouteMod from '../og_strada/route.js';

export interface OgRegion {
  id: number;
  name: string;
  label: string;
  startM: number;
}

export const PASSO_AURELIA_REGIONS: OgRegion[] = [
  { id: 0, name: 'Lago di Sera', label: 'Alpine Lake & Viaducts', startM: 2 },
  { id: 1, name: 'Bosco Verde', label: 'Wet Forest & Sunbeams', startM: 4000 },
  { id: 2, name: 'San Luca', label: 'Harbour & Tight Village', startM: 8000 },
  { id: 3, name: 'Val di Rocca', label: 'High Valley & Tunnels', startM: 12000 },
  { id: 4, name: 'Passo delle Aquile', label: 'Mountain Switchbacks', startM: 16000 },
  { id: 5, name: "Costa d'Oro", label: 'Sunset Coastal Cliffs', startM: 20000 },
];

export type HybridHandlingMode = 'horizon' | 'stock';

const STEERING_STORAGE_KEY = 'strada_horizon_steering_v1';
const CAR_STYLE_STORAGE_KEY = 'strada_horizon_car_style_v1';
const CAR_ID_STORAGE_KEY = 'strada_horizon_car_id_v1';
const CRASH_STORAGE_KEY = 'strada_horizon_crash_v1';
const PRESET_STORAGE_KEY = 'strada_horizon_preset_v1';
const HUD_INTERVAL_S = 0.1; // Strict 10 Hz React HUD throttle
const GATE_SPACING_M = 1800;

const nextRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

function loadSavedPreset(): SliceGraphicsPreset | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PRESET_STORAGE_KEY);
    if (raw === 'potato' || raw === 'performance' || raw === 'high' || raw === 'ultra' || raw === 'apex') return raw;
  } catch { /* noop */ }
  return null;
}

function savePreset(preset: SliceGraphicsPreset): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(PRESET_STORAGE_KEY, preset);
  } catch { /* noop */ }
}

function detectRecommendedPreset(gl?: WebGLRenderingContext | WebGL2RenderingContext | null): SliceGraphicsPreset {
  const saved = loadSavedPreset();
  if (saved) return saved;
  const coarse = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const mem = typeof navigator !== 'undefined' ? ((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8) : 8;
  let rendererStr = '';
  try {
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
    }
  } catch { /* noop */ }
  const isSoftware = /swiftshader|llvmpipe|software|microsoft basic/.test(rendererStr);
  const isIntegrated = /intel|uhd|iris|hd graphics|vega|radeon\(tm\) graphics|mali|adreno|powervr|apple gpu/.test(rendererStr);
  if (isSoftware) return 'potato';
  if (coarse || isIntegrated || mem <= 8) return 'performance';
  return 'high';
}

const PHOTO_GRADE_INDEX: Record<PhotoGradeId, number> = {
  dusk: 1,
  kodachrome: 2,
  midnight: 3,
  raw: 4,
};

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function loadJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}
function saveJson(key: string, val: unknown): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(val));
  } catch { /* noop */ }
}
function purgeStaleFallbackFlags(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem('strada_horizon_hybrid_v1');
    localStorage.removeItem('strada_horizon_hybrid_v2');
  } catch { /* noop */ }
}
function loadInitialCarId(): RosterCarId {
  try {
    if (typeof localStorage === 'undefined') return 'valdosta';
    const raw = localStorage.getItem(CAR_ID_STORAGE_KEY) as RosterCarId | null;
    if (raw && VEHICLE_ROSTER.some((c) => c.id === raw)) return raw;
  } catch { /* noop */ }
  return 'valdosta';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function createOgRouteAdapter(route: any): SliceRoadQuery {
  const tmp = new THREE.Vector3();

  return {
    get routeLengthM(): number { return route.LENGTH ?? 24000; },
    get isInfinite(): boolean { return Boolean(route.isInfiniteMode?.()); },
    sampleInto(s: number, out: SliceRoadSample): SliceRoadSample {
      const len = route.LENGTH ?? 24000;
      const d = route.isInfiniteMode?.() ? Math.max(0, s) : clamp(s, 0, len);
      route.roadPoint(d, 0, 0, tmp);
      const hdg = route.heading(d);
      const g = route.grade(d);
      const b = route.bank(d);
      const k = route.curve(d);
      const hw = typeof route.roadHalfWidthAt === 'function' ? route.roadHalfWidthAt(d) : (route.RAIL ?? 4.68) - 0.43;
      const railHalf = hw + 0.43;
      const lm = typeof route.laneConfigAt === 'function' ? route.laneConfigAt(d) : 1;
      const lanes = clamp(lm + 1, 1, 4) as 1 | 2 | 3 | 4;
      const biome = typeof route.activeBiomeAt === 'function' ? route.activeBiomeAt(d) : null;
      const biomeId = (biome?.id ?? 'europe') as SliceBiomeId;
      const village = Boolean(route.ranges?.(d, route.towns));
      const tunnel = Boolean(route.ranges?.(d, route.tunnels));
      const bridge = Boolean(route.ranges?.(d, route.bridges));
      const tx = Math.sin(hdg);
      const tz = -Math.cos(hdg);
      const rx = Math.cos(hdg);
      const rz = Math.sin(hdg);

      out.s = d;
      out.x = tmp.x; out.y = tmp.y; out.z = tmp.z;
      out.tx = tx; out.ty = g; out.tz = tz;
      out.rx = rx; out.ry = b; out.rz = rz;
      out.ux = -tx * g - rx * b; out.uy = 1; out.uz = -tz * g - rz * b;
      out.yaw = -hdg;
      out.pitch = Math.atan(g);
      out.bank = Math.atan(b);
      out.curvature = k;
      out.width = railHalf * 2;
      out.lanes = lanes;
      out.surface = village && biomeId === 'europe' ? 'cobble' : 'asphalt';
      out.tunnel = tunnel; out.viaduct = bridge; out.village = village;
      out.coastal = biomeId !== 'middleEast' && d > 16500;
      out.lake = biomeId === 'europe' && d < 4000;
      out.gutter = biomeId === 'japan' && lanes <= 2 ? -1 : 0;
      out.landmark = 'none';
      out.biome = biomeId;
      out.zoneA = biomeId === 'middleEast' ? 'sandDunes' : 'alpineCrag';
      out.zoneB = out.zoneA;
      out.zoneBlend = 0;
      const secs = route.sections ?? PASSO_AURELIA_REGIONS;
      const sec = clamp(route.stageAt ? route.stageAt(d) : 0, 0, Math.max(0, secs.length - 1));
      out.zoneName = secs[sec]?.label ?? 'Pass';
      out.sectionName = secs[sec]?.name ?? 'Passo Aurelia';
      return out;
    },
    projectXZ(x: number, z: number, hintS = 0): { s: number; offset: number } {
      const len = route.LENGTH ?? 24000;
      const isInf = Boolean(route.isInfiniteMode?.());
      const clampS = (v: number) => (isInf ? Math.max(0, v) : clamp(v, 0, len));
      let bestS = clampS(hintS);
      let bestD2 = Infinity;
      const lo = clampS(bestS - 18);
      const hi = isInf ? bestS + 18 : Math.min(len, bestS + 18);
      for (let d = lo; d <= hi; d += 1.5) {
        route.roadPoint(d, 0, 0, tmp);
        const d2 = (x - tmp.x) ** 2 + (z - tmp.z) ** 2;
        if (d2 < bestD2) { bestD2 = d2; bestS = d; }
      }
      for (const step of [0.5, 0.15, 0.04]) {
        const c1 = clampS(bestS - step);
        const c2 = clampS(bestS + step);
        route.roadPoint(c1, 0, 0, tmp);
        const d1 = (x - tmp.x) ** 2 + (z - tmp.z) ** 2;
        route.roadPoint(c2, 0, 0, tmp);
        const d2 = (x - tmp.x) ** 2 + (z - tmp.z) ** 2;
        if (d1 < bestD2) { bestD2 = d1; bestS = c1; }
        if (d2 < bestD2) { bestD2 = d2; bestS = c2; }
      }
      route.roadPoint(bestS, 0, 0, tmp);
      const hdg = route.heading(bestS);
      return { s: bestS, offset: (x - tmp.x) * Math.cos(hdg) + (z - tmp.z) * Math.sin(hdg) };
    },
  };
}

/**
 * Unified Photorealistic WebGL2 Engine Bridge (Pass B).
 * Runs exclusively on `src/og_strada/` across Europe, Japan, Middle East, and Infinite Horizon,
 * delegating car kits/overlays to `BridgeSceneFx` and AI/collisions to `BridgeRivals`.
 */
export class HybridBridge {
  private readonly container: HTMLElement;
  private readonly onHud: (state: SliceHudState) => void;
  private readonly onError?: (message: string) => void;

  public handlingMode: HybridHandlingMode = 'horizon';
  public steeringConfig: SteeringConfig = loadJson(STEERING_STORAGE_KEY, DEFAULT_STEERING_CONFIG);
  public carStyle: CarStyleConfig = loadJson(CAR_STYLE_STORAGE_KEY, DEFAULT_CAR_STYLE);
  public carId: RosterCarId = loadInitialCarId();
  public handlingPreset: HandlingPresetId = 'sport';
  public manualTransmission = false;
  public lightsOn = true;
  public garageShowcase = false;
  public activeRegionIdx = 0;
  public activeMap: SliceMapId = 'europe';
  public activeRouteId = 'eu-full';
  public routeDirection: RouteDirection = 'forward';
  public worldTour = true;
  public infiniteLoop = true;
  public loopIndex = 0;
  public laneAssistEnabled = true;
  private boostCharge = 0.25;
  private travelDir: 1 | -1 = 1;
  private reversingRoute = false;
  private hazardAlert: string | null = null;
  private lastOriginX = 0;
  private lastOriginZ = 0;
  public readonly input = new InputManager();

  private audio: MotorsportAudioEngine | null = null;
  private carLoadToken = 0;
  private readonly sceneFx = new BridgeSceneFx();
  private readonly rivalMgr = new BridgeRivals();
  private obstacleDir: ObstacleDirector | null = null;
  private driftFx: DriftAndCrashFx | null = null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private ogRenderer: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private ogDrive: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private ogRoute: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private ogFidelityMod: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private ogResMod: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private ogClimateFn: ((s: any, w: number, d: number) => void) | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private ogWorkTimer: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private ogResPlan: any = null;
  private ogAutoScale = 0.88;
  private ogScaleCooldown = 0;
  private ogSteadyStats = { start: 0, count: 0, steady: 0, seconds: 0, lag: 0, fast: 0 };

  private ogCanvas: HTMLCanvasElement | null = null;
  private ogFrameId = 0;
  private ogLastTime = 0;
  private ogSimTime = 0;
  private ogAccum = 0;
  private ogHudAccum = 0;
  private ogDisposed = false;
  private ogStarted = false;
  private ogTimerPaused = false;
  private lifecyclePaused = false;
  private inputGateActive = true;
  private contextLost = false;

  private ogGameMode: SliceGameMode = 'checkpointRush';
  private ogPreset: SliceGraphicsPreset = loadSavedPreset() ?? 'performance';
  private ogTimeOfDay: SliceTimeOfDay = 'dusk';
  private ogCameraMode: SliceCameraMode = 'chaseClose';
  private ogDrsEnabled = true;
  private contextReloadTimer = 0;
  private needleListener: ((rpm: number, redline: number, boost: number) => void) | null = null;

  private hzPhysics = new SlicePhysics();
  private ogRouteAdapter: SliceRoadQuery | null = null;
  private prevThrottle = 0;
  private prevGear = 1;
  private backfireTimer = 0;
  private backfirePower = 0;

  public crashPhysicsEnabled = (() => {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(CRASH_STORAGE_KEY) !== '0' : true;
    } catch { return true; }
  })();
  private smoothFov = 54;
  private smoothPullZ = 0;
  private smoothDropY = 0;
  private smoothPitchKick = 0;
  private smoothDriftCamLag = 0;
  private camTrauma = 0;
  private impactFlash = 0;
  private hitStopTimer = 0;
  private lastWallImpactMs = 0;
  private smoothedAccel = 0;
  private prevFwdVel = 0;

  private ogGateIdx = 1;
  private ogTimerS = 60.0;
  private ogSectorStartS = 0;
  private ogSplitDeltaS: number | null = null;
  private ogSplitBannerTimer = 0;
  private ogBonusEarnedS = 0;
  private ogMedal: 'Gold' | 'Silver' | 'Bronze' | null = null;
  private ogFailed = false;

  private readonly replayBuf = new ReplayBuffer();
  private readonly ghostMgr = new GhostManager();
  private readonly _ghostSample = { d: 0, l: 0, yaw: 0 };
  private ghostDeltaS: number | null = null;

  private photoMode: PhotoModeState = { active: false, fov: 46, rollDeg: 0, grade: 'dusk', hideUi: false, aperture: 0, focus: 0 };
  private readonly photoOrbit = { azimuth: 0.65, pitch: 0.16, radius: 5.4, fov: 46, height: 0.72, garage: false, aperture: 0, focus: 0 };
  private replayState: ReplayState = { active: false, playing: true, cursor: 0, speed: 1, durationS: 0, camera: 'chase' };
  private garageOrbitAz = 0.55;

  private comboScore = 0;
  private comboMult = 1;
  private comboLabel = '';
  private comboTimer = 0;
  private comboActive = false;
  private nearMissCooldown = 0;
  private readonly passedTrafficSet = new WeakSet<object>();

  private radioToast: string | null = null;
  private radioToastTimer = 0;
  private pendingDebugToggle = false;
  private pendingPauseToggle = false;

  private steerState = 0;
  private curvedInput = 0;
  private maxLockDeg = 28;
  private lastCmdAngleDeg = 0;

  private readonly frameTimes: number[] = [];
  private avgMs = 16.6;
  private readonly _minimap: SliceMinimapPoint[] = [];
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _hzInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, rewind: false, shiftUp: false, shiftDown: false };

  private readonly _onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    if (this.ogFrameId) { cancelAnimationFrame(this.ogFrameId); this.ogFrameId = 0; }
    savePreset('potato');
    this.ogPreset = 'potato';
    this.audio?.suspend();
    this.input.zeroAll();
    this.pushOgHud();
    if (!this.contextReloadTimer) {
      this.contextReloadTimer = window.setTimeout(() => {
        this.contextReloadTimer = 0;
        if (!this.ogDisposed && this.contextLost) window.location.reload();
      }, 2200);
    }
  };
  private readonly _onContextRestored = () => {
    if (this.contextReloadTimer) { clearTimeout(this.contextReloadTimer); this.contextReloadTimer = 0; }
    this.contextLost = false;
    if (this.ogRenderer) {
      this.ogResPlan = null;
      this.applyOgFidelity();
      this.ogRenderer.force = true;
      this.ogRenderer.resize?.();
    }
    this.ogLastTime = performance.now();
    this.pushOgHud();
    if (!this.ogDisposed && !this.ogFrameId) this.ogFrameId = requestAnimationFrame(this.ogTick);
  };
  private readonly _onResize = () => {
    if (this.ogRenderer && this.ogCanvas) { this.ogResPlan = null; this.applyOgFidelity(); this.ogRenderer.resize?.(); }
  };
  private readonly _onPointerDown = () => {
    this.audio?.unlock();
    if (!this.lifecyclePaused && !this.ogTimerPaused) void acquireScreenWakeLock();
  };

  constructor(container: HTMLElement, onHud: (state: SliceHudState) => void, onError?: (message: string) => void) {
    purgeStaleFallbackFlags();
    this.container = container;
    this.onHud = onHud;
    this.onError = onError;
    this.ghostMgr.loadForMap('europe');
    this.applyCarSpecToPhysics();
    this.hzPhysics.setSteeringConfig(this.steeringConfig);
    this.input.mount(() => this.audio?.unlock());
    void this.mountPhotorealEngine();
  }

  public retryMount(): void {
    this.ogDisposed = true;
    if (this.ogFrameId) { cancelAnimationFrame(this.ogFrameId); this.ogFrameId = 0; }
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointerdown', this._onPointerDown);
    this.disposeOgRenderer();
    void this.mountPhotorealEngine();
  }

  public subscribeNeedles(cb: ((rpm: number, redline: number, boost: number) => void) | null): void {
    this.needleListener = cb;
  }

  private presetToOgQuality(p: SliceGraphicsPreset): number {
    if (p === 'potato') return 1;      // Low: 320m, mirror=0, shadow=0
    if (p === 'performance') return 0; // Auto / Balanced: 480m, mirror=0, shadow=0
    if (p === 'high') return 2;        // Medium: crisp 1.0x balanced
    if (p === 'ultra') return 3;       // High
    return 4;                          // X-High
  }
  private presetToMaxDpr(p: SliceGraphicsPreset): number {
    if (p === 'potato') return 0.75;
    if (p === 'performance') return 1.0;
    if (p === 'high') return 1.25;
    return 1.5;
  }
  private applyOgFidelity(): void {
    const g = this.ogRenderer, fid = this.ogFidelityMod, res = this.ogResMod;
    if (!g || !fid || !res) return;
    const q = this.presetToOgQuality(this.ogPreset);
    const w = Math.max(2, this.ogCanvas?.clientWidth || this.container.clientWidth || window.innerWidth);
    const h = Math.max(2, this.ogCanvas?.clientHeight || this.container.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.presetToMaxDpr(this.ogPreset));
    if (!this.ogResPlan || this.ogResPlan.profile !== q) {
      g.images?.select?.(q);
      this.ogResPlan = res.resolutionPlan(fid.profiles[q], w, h, dpr, 60);
      this.ogResPlan.profile = q;
      this.ogAutoScale = this.ogResPlan.initial;
      this.ogScaleCooldown = 0;
    }
    const dynamic = this.ogDrsEnabled || q === 0;
    const { view, scale, mirrorScale, driving } = fid.pixelBudget(q, this.ogAutoScale, false, dynamic);
    if (g.view !== view || g.scale !== scale || g.mirrorScale !== mirrorScale || g.adaptive !== driving) {
      this.ogWorkTimer?.reset?.();
      g.setFidelity(view, scale, mirrorScale, driving);
    }
  }
  private applyOgSky(): void {
    if (!this.ogRenderer?.rig) return;
    this.ogRenderer.rig.style = this.ogTimeOfDay === 'dawn' || this.ogTimeOfDay === 'noon' ? 'afternoon' : 'sunset';
    this.ogRenderer.force = true;
  }
  private applyOgCarStyle(): void {
    const car = this.ogRenderer?.car;
    if (!car) return;
    car.setPaint?.(this.carStyle.paintColor);
    car.setDesign?.([0, this.carStyle.finish, this.carStyle.rimColor]);
    this.ogRenderer?.reflector?.setPaint?.(this.carStyle.paintColor);
    this.ogRenderer?.reflector?.setDesign?.([0, this.carStyle.finish, this.carStyle.rimColor]);
    this.sceneFx.updatePlateText(this.carStyle.plateText);
  }
  private applyCarSpecToPhysics(): void {
    const spec = getRosterCar(this.carId);
    this.hzPhysics.powerMult = spec.accelMult;
    this.hzPhysics.gripMult = spec.gripMult;
    this.hzPhysics.topSpeedMs = spec.topSpeedKmh / 3.6;
    this.hzPhysics.redlineRpm = spec.redlineRpm;
    this.hzPhysics.manualTransmission = this.manualTransmission;
    this.hzPhysics.crashPhysicsEnabled = this.crashPhysicsEnabled;
    if (this.audio) this.audio.updateSettings({ engineArch: spec.engineArch });
  }
  private applyOgOpticsGrade(): void {
    const gm = this.ogRenderer?.optics?.u?.gradeMode;
    if (!gm) return;
    gm.value = this.photoMode.active ? PHOTO_GRADE_INDEX[this.photoMode.grade] : 0;
  }
  private applyOgCameraMode(): void {
    if (!this.ogRenderer) return;
    const map: Record<SliceCameraMode, number> = { chaseClose: 0, chaseFar: 1, hood: 2, cockpit: 4 };
    this.ogRenderer.camIndex = map[this.ogCameraMode] ?? 0;
  }
  private applyOgSteeringHook(): void {
    if (!this.ogDrive) return;
    if (this.handlingMode === 'stock') { this.ogDrive.steeringFilter = null; return; }
    this.ogDrive.steeringFilter = (rawTurn: number, speedMs: number, dt: number): number => {
      const rampRate = 1.0 / Math.max(0.2, this.steeringConfig.rampTimeS);
      this.steerState = stepSteeringFilter(this.steerState, rawTurn, dt, rampRate, STEER_RETURN_RATE, STEER_REVERSAL_RATE);
      this.curvedInput = applySteeringCurve(this.steerState, this.steeringConfig.curveExponent);
      this.maxLockDeg = maxLockDegForSpeed(speedMs, this.steeringConfig.highSpeedAttenuation);
      const out = this.curvedInput * Math.max(0.28, this.maxLockDeg / 28.0);
      this.lastCmdAngleDeg = out * 28.0;
      return out;
    };
  }

  private triggerOgVisualDamage(speedKmh: number, side: number, traffic: boolean, nx: number, nz: number, deltaV: number): void {
    const crashes = this.ogRenderer?.crashes;
    if (!crashes?.impact || !this.ogDrive) return;
    const mass = getRosterCar(this.carId).weightKg;
    const force = clamp(0.18 + deltaV / 12.3, 0.18, 1.0);
    // crash-fx.js transforms hit.normal by car.shell.matrixWorld -> convert world normal to car-local (+X right, +Z rear)
    const a = (this.ogRoute?.heading(this.ogDrive.d ?? 0) ?? 0) + (this.ogDrive.yaw ?? 0);
    const rx = Math.cos(a), rz = Math.sin(a), fx = Math.sin(a), fz = -Math.cos(a);
    let lnx = nx * rx + nz * rz;
    let lnz = -(nx * fx + nz * fz);
    const nLen = Math.hypot(lnx, lnz);
    if (nLen > 1e-4) { lnx /= nLen; lnz /= nLen; } else { lnx = side >= 0 ? -1 : 1; lnz = traffic ? 1 : 0; }
    crashes.impact({
      force, side: side >= 0 ? 1 : -1, traffic,
      point: [side * 0.96, 0.54, traffic ? -1.8 : -0.35],
      normal: [lnx, 0, lnz],
      energyJ: 0.5 * mass * deltaV * deltaV,
      normalImpulse: mass * deltaV,
      tangentImpulse: mass * deltaV * 0.35,
      slipSpeed: Math.abs(this.hzPhysics.latVel),
      speed: this.hzPhysics.fwdVel, deltaV,
      other: null, otherPoint: null, otherNormal: null, otherDeltaV: 0,
      scrape: speedKmh < 45, closing: deltaV, critical: speedKmh >= 110,
    });
  }

  private async mountPhotorealEngine(): Promise<void> {
    this.ogDisposed = false;
    this.container.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.className = 'touch-surface';
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block';
    this.container.appendChild(canvas);
    this.ogCanvas = canvas;
    canvas.addEventListener('webglcontextlost', this._onContextLost);
    canvas.addEventListener('webglcontextrestored', this._onContextRestored);

    try {
      const [{ Renderer }, { Drive }, fidelityMod, resMod, { warmDevice }, { climate }] = await Promise.all([
        import('../og_strada/renderer.js'),
        import('../og_strada/drive.js'),
        import('../og_strada/fidelity.js'),
        import('../og_strada/driving-resolution.js'),
        import('../og_strada/warmup.js'),
        import('../og_strada/climate.js'),
      ]);
      if (this.ogDisposed) return;

      this.ogRoute = ogRouteMod;
      this.ogFidelityMod = fidelityMod;
      this.ogResMod = resMod;
      this.ogClimateFn = climate;
      this.ogRouteAdapter = createOgRouteAdapter(ogRouteMod);

      const drive = new Drive();
      this.ogDrive = drive;
      this.applyOgSteeringHook();

      const renderer = new Renderer(canvas, () => {});
      this.ogRenderer = renderer;
      if (!loadSavedPreset()) {
        this.ogPreset = detectRecommendedPreset(renderer.r?.getContext?.());
      }
      const qIdx = this.presetToOgQuality(this.ogPreset);

      await renderer.prepare(qIdx, () => { if (this.ogRenderer) this.ogRenderer.force = true; });
      if (this.ogDisposed) { this.disposeOgRenderer(); return; }
      await nextRaf();

      const spec = getRosterCar(this.carId);
      if (spec.ogModelSlot !== 0) {
        await renderer.changeCar(spec.ogModelSlot, this.carStyle.paintColor);
        await nextRaf();
      }

      this.applyOgSky();
      if (renderer.rig) renderer.rig.weather = 0;
      drive.weather = 0;
      climate(drive, 0, 0);
      const startD = PASSO_AURELIA_REGIONS[this.activeRegionIdx].startM;
      drive.reset(startD, 'drive');

      this.applyOgFidelity();
      this.applyOgCameraMode();
      this.ogWorkTimer = new resMod.WorkTimer(renderer.r.getContext());

      this.sceneFx.attachCarRebrandAndFx(renderer, this.carId, this.carStyle);
      this.applyOgCarStyle();
      this.sceneFx.attachSceneOverlays(renderer);
      if (!this.driftFx) this.driftFx = new DriftAndCrashFx(renderer.scene, 7);
      if (!this.obstacleDir) this.obstacleDir = new ObstacleDirector(renderer.scene);
      this.hzPhysics.laneAssistEnabled = this.laneAssistEnabled;
      this.applyCarSpecToPhysics();

      this.hzPhysics.setSteeringConfig(this.steeringConfig);
      this.hzPhysics.resetToRoad(this.ogRouteAdapter, startD);
      this.syncHorizonPhysicsToOgState(0, 0, 0, false);
      this.rivalMgr.spawnForMode(this.ogGameMode, startD);
      await nextRaf();

      await warmDevice(renderer, () => {}, this.ogCameraMode === 'cockpit');
      if (this.ogDisposed) { this.disposeOgRenderer(); return; }
      await nextRaf();
      renderer.draw(drive, 0, null, true);

      this.audio = new MotorsportAudioEngine();
      this.audio.updateSettings({ engineArch: spec.engineArch });
      this.ogGateIdx = Math.floor(startD / GATE_SPACING_M) + 1;
      this.ogTimerS = 60.0; this.ogSectorStartS = 0; this.ogSplitDeltaS = null;
      this.ogSplitBannerTimer = 0; this.ogBonusEarnedS = 0; this.ogMedal = null;
      this.ogFailed = false; this.ogStarted = false; this.ogSimTime = 0; this.ogAccum = 0; this.ogHudAccum = 0;
      this.replayBuf.clear();
      this.ghostMgr.resetRecording();

      window.addEventListener('resize', this._onResize);
      window.addEventListener('pointerdown', this._onPointerDown);
      this.ogLastTime = performance.now();
      this.pushOgHud();
      this.ogFrameId = requestAnimationFrame(this.ogTick);
    } catch (err) {
      if (this.ogDisposed) return;
      console.error('[HybridBridge] mountPhotorealEngine failed:', err);
      this.disposeOgRenderer();
      const message = err instanceof Error ? err.message : String(err);
      this.onError?.(message || 'Unexpected error while initializing the 3D engine.');
    }
  }

  private syncHorizonPhysicsToOgState(throttle: number, dt: number, lookX: number, lookBack: boolean): void {
    const s = this.ogDrive, p = this.hzPhysics, route = this.ogRoute;
    if (!s || !route) return;
    const isInf = Boolean(route.isInfiniteMode?.());
    const len = route.LENGTH ?? 24000;
    const d = isInf ? Math.max(0, p.roadS) : clamp(p.roadS, 0, len);
    const hdg = route.heading(d);
    const ogYaw = wrapAngle(-p.yaw - hdg);
    const spec = getRosterCar(this.carId);
    // Compute car travel direction along the spline for bidirectional chunk streaming (+d or -d)
    const carDirDot = Math.cos(ogYaw);
    this.travelDir = carDirDot >= 0 ? 1 : -1;
    const expectedDir = this.routeDirection === 'reverse' ? -1 : 1;
    this.reversingRoute = (this.ogGameMode === 'checkpointRush' || this.ogGameMode === 'roadRace' || this.ogGameMode === 'tougeDuel') &&
      this.travelDir !== expectedDir && p.speedKmh > 12;

    s.d = d; s.l = p.roadOffset; s.yaw = ogYaw; s.travelDir = this.travelDir;
    s.camYaw = ogYaw + (lookBack ? Math.PI : lookX * 0.72);
    s.camRoll = p.bodyRoll * 0.22;
    s.vel = p.fwdVel; s.lat = p.latVel; s.sideVel = p.latVel;
    s.steer = p.steerAngle; s.wheel = s.rearWheel = s.frontWheel = p.wheelSpin;
    s.pitch = p.bodyPitch; s.roll = p.bodyRoll;
    s.heave = p.rideHeave + spec.aeroProfile.rideDrop;
    s.rpm = p.rpm; s.gear = p.gear;
    s.throttle = p.smoothThrottle; s.brake = p.smoothBrake;
    s.brakeLight = p.smoothBrake > 0.05 || (p.gear === -1 && p.smoothThrottle > 0.05) ? Math.max(p.smoothBrake, 0.35) : 0;
    s.reverseLight = p.gear === -1 ? 1 : 0;
    s.lamps = this.lightsOn ? 1 : 0;
    s.peak = Math.max(s.peak ?? 0, p.topSpeedKmh);
    s.started = this.ogStarted;
    s.scrape = p.wallScrape ? 0.85 : 0;
    s.time = this.ogSimTime;
    if (this.ogStarted && !this.ogTimerPaused && !this.lifecyclePaused) s.runTime = (s.runTime ?? 0) + dt;
    s.finished = !isInf && d >= len - 10;
    if (s.finished && this.ogGameMode === 'timeTrial') this.ghostMgr.saveIfBest(s.runTime ?? 0);

    if (s.ride?.wheels) {
      for (let i = 0; i < 4; i++) if (s.ride.wheels[i]) s.ride.wheels[i].travel = clamp((0.085 - p.wheelComp[i]) * 0.35, -0.05, 0.05);
    }

    const liftedHard = this.prevThrottle > 0.55 && throttle < 0.25 && p.rpm > 4100;
    const shifted = p.gear !== this.prevGear && p.speedKmh > 30;
    if (liftedHard || shifted) {
      this.backfireTimer = liftedHard ? 0.22 : 0.14;
      this.backfirePower = liftedHard ? 1.0 : 0.72;
      this.camTrauma = Math.min(1, this.camTrauma + 0.16);
      this.audio?.triggerBackfire();
      if (shifted) triggerHaptic('light', this.input.touch.config.haptics && this.input.mode === 'touch');
    }
    this.prevThrottle = throttle; this.prevGear = p.gear;

    const accel = dt > 1e-4 ? (p.fwdVel - this.prevFwdVel) / dt : 0;
    this.prevFwdVel = p.fwdVel;
    this.smoothedAccel += (clamp(accel, -14, 14) - this.smoothedAccel) * Math.min(1, dt * 8);
    const speedRatio = clamp(p.speedKmh / 270, 0, 1);
    this.smoothFov += (54 + 28 * Math.pow(speedRatio, 1.35) - this.smoothFov) * Math.min(1, dt * 6.5);
    const accelNorm = clamp(this.smoothedAccel / 10, -1, 1);
    this.smoothPullZ += (Math.max(0, accelNorm) * 0.65 + speedRatio * 0.28 - this.smoothPullZ) * Math.min(1, dt * 6);
    this.smoothDropY += (Math.max(0, accelNorm) * -0.18 - this.smoothDropY) * Math.min(1, dt * 6);
    this.smoothPitchKick += (Math.min(0, accelNorm) * 0.032 - this.smoothPitchKick) * Math.min(1, dt * 8);
    const slipDeg = (p.chassisSlipRad * 180) / Math.PI;
    const targetLag = Math.abs(slipDeg) > 12 && p.speedKmh > 30 ? clamp(-p.chassisSlipRad * 0.52, -0.26, 0.26) : 0;
    this.smoothDriftCamLag += (targetLag - this.smoothDriftCamLag) * Math.min(1, dt * 4.5);
    this.camTrauma = Math.max(0, this.camTrauma - dt * 1.65);
    const roadVib = Math.pow(clamp(p.speedKmh / 240, 0, 1.2), 2) * 0.022;
    const traumaAmp = this.camTrauma * this.camTrauma * 0.24;
    s.fovOverride = this.smoothFov;
    s.camPullZ = this.smoothPullZ; s.camDropY = this.smoothDropY; s.camPitchKick = this.smoothPitchKick;
    s.camYaw = s.camYaw + this.smoothDriftCamLag;
    s.shake = Math.cos(this.ogSimTime * 49) * (roadVib + traumaAmp);
    s.shakeX = Math.sin(this.ogSimTime * 57) * (roadVib * 0.8 + traumaAmp);
  }

  private updateCarFxAndOverlays(dt: number): void {
    const fx = this.sceneFx;
    if (this.backfireTimer > 0) {
      this.backfireTimer = Math.max(0, this.backfireTimer - dt);
      const pulse = (0.55 + Math.random() * 0.45) * (this.backfireTimer / 0.22) * this.backfirePower;
      const isBlue = this.backfireTimer > 0.12;
      for (let i = 0; i < fx.flameMeshes.length; i++) {
        fx.flameMeshes[i].visible = true;
        fx.flameMeshes[i].scale.set(0.8 + pulse * 0.55, 0.8 + pulse * 0.55, 0.6 + pulse * 1.1);
        fx.flameMats[i].color.setHex(isBlue ? 0x62b2ff : 0xff7b1f);
        fx.flameMats[i].opacity = clamp(pulse * 0.95, 0, 0.92);
      }
    } else {
      for (let i = 0; i < fx.flameMeshes.length; i++) fx.flameMeshes[i].visible = false;
    }

    const temp = this.handlingMode === 'horizon' ? this.hzPhysics.brakeTemp : ((this.ogDrive?.brake ?? 0) > 0.4 ? 520 : 120);
    const glow = clamp((temp - 240) / 520, 0, 1);
    for (let i = 0; i < fx.rotorMeshes.length; i++) {
      if (glow > 0.04) {
        fx.rotorMeshes[i].visible = true;
        fx.rotorMats[i].opacity = glow * 0.68;
        fx.rotorMats[i].color.setRGB(1.0, 0.18 + glow * 0.34, 0.04);
      } else {
        fx.rotorMeshes[i].visible = false;
      }
    }

    if (fx.cpArchGroup && this.ogRoute) {
      const showArch = this.ogGameMode === 'checkpointRush' && !this.ogFailed && !this.ogDrive?.finished;
      fx.cpArchGroup.visible = showArch;
      if (showArch) {
        const gateD = this.getActiveCheckpointD();
        this.ogRoute.roadPoint(gateD, 0, 0, this._tmpPos);
        fx.cpArchGroup.position.copy(this._tmpPos);
        fx.cpArchGroup.rotation.set(0, -this.ogRoute.heading(gateD), 0);
        const hw = typeof this.ogRoute.roadHalfWidthAt === 'function' ? this.ogRoute.roadHalfWidthAt(gateD) : 4.25;
        fx.cpArchGroup.scale.set(Math.max(0.85, (hw + 1.1) / 5.4), 1, 1);
      }
    }

    if (fx.ghostCarGroup && this.ogRoute) {
      const showGhost = this.ogGameMode === 'timeTrial' && this.ogStarted && this.ghostMgr.sampleBestAt(this.ogDrive?.runTime ?? 0, this._ghostSample);
      fx.ghostCarGroup.visible = Boolean(showGhost);
      if (showGhost) {
        this.ogRoute.roadPoint(this._ghostSample.d, this._ghostSample.l, 0, this._tmpPos);
        fx.ghostCarGroup.position.copy(this._tmpPos);
        fx.ghostCarGroup.rotation.set(0, -(this.ogRoute.heading(this._ghostSample.d) + this._ghostSample.yaw), 0);
        this.ghostDeltaS = Math.round(((this.ogDrive?.d ?? 0) - this._ghostSample.d) * -0.025 * 100) / 100;
      } else {
        this.ghostDeltaS = null;
      }
    }
  }

  private updateComboCounter(dt: number): void {
    const speedKmh = this.handlingMode === 'horizon' ? this.hzPhysics.speedKmh : (this.ogDrive?.kmh ?? 0);
    const slipRad = this.handlingMode === 'horizon'
      ? Math.abs(this.hzPhysics.chassisSlipRad)
      : Math.abs(Math.atan2(this.ogDrive?.lat ?? 0, Math.max(2, Math.abs(this.ogDrive?.vel ?? 0))));
    const driftDeg = (slipRad * 180) / Math.PI;
    if (driftDeg > 12 && speedKmh > 30) {
      this.comboActive = true; this.comboLabel = 'DRIFT';
      this.comboScore += Math.round(driftDeg * speedKmh * 0.16 * dt);
      this.comboMult = clamp(1 + Math.floor(this.comboScore / 1500) * 0.5, 1, 10);
      this.comboTimer = 1.65;
    } else if (speedKmh > 195) {
      this.comboActive = true; this.comboLabel = 'HIGH SPEED';
      this.comboScore += Math.round(speedKmh * 0.7 * dt);
      this.comboTimer = 1.25;
    }
    if (this.nearMissCooldown > 0) this.nearMissCooldown = Math.max(0, this.nearMissCooldown - dt);
    if (speedKmh > 120 && this.ogDrive?.nearby && this.nearMissCooldown <= 0) {
      const pd = this.ogDrive.d ?? 0, pl = this.ogDrive.l ?? 0;
      for (const other of this.ogDrive.nearby) {
        if (!other || !other.active) continue;
        const dd = (other.d ?? 0) - pd, dl = Math.abs((other.l ?? 0) - pl);
        if (dd > 5 && dd < 26 && dl < 1.35 && speedKmh > 130) {
          this.comboActive = true; this.comboLabel = 'DRAFTING';
          this.comboScore += Math.round(speedKmh * 0.55 * dt); this.comboTimer = 1.2;
        }
        if (Math.abs(dd) < 3.6 && dl > 1.35 && dl < 3.35 && !this.passedTrafficSet.has(other)) {
          this.passedTrafficSet.add(other); this.comboActive = true; this.comboLabel = 'NEAR MISS';
          this.comboScore += Math.round(speedKmh * 4.5); this.comboMult = clamp(this.comboMult + 0.5, 1, 10);
          this.comboTimer = 2.0; this.nearMissCooldown = 0.55;
          triggerHaptic('light', this.input.touch.config.haptics && this.input.mode === 'touch');
          break;
        }
      }
    }
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) { this.comboActive = false; this.comboScore = 0; this.comboMult = 1; this.comboLabel = ''; }
    }
  }

  private ogTick = (): void => {
    if (this.ogDisposed || !this.ogDrive || !this.ogRenderer) return;
    const now = performance.now();
    const dt = Math.min((now - this.ogLastTime) / 1000, 0.05);
    this.ogLastTime = now;
    if (this.contextLost) { this.ogFrameId = requestAnimationFrame(this.ogTick); return; }

    const ctrl = this.input.poll();

    // Determine paused state early so hotkeys can gate on it.
    const paused = this.ogTimerPaused || this.lifecyclePaused || this.inputGateActive ||
      this.photoMode.active || this.replayState.active;

    // Hotkeys are only processed when the engine is not in a UI-blocked state.
    // This prevents accidental mode changes, teleports, radio jumps, etc. while
    // the launcher, pause menu, tactical map, or photo mode is open.
    if (!paused) {
      if (ctrl.cameraNext) this.cycleCamera();
      if (ctrl.radioNext) this.cycleRadioStation();
      if (ctrl.lights) this.lightsOn = !this.lightsOn;
      if (ctrl.telemetry) this.pendingDebugToggle = true;
      if (ctrl.pause) this.pendingPauseToggle = true;
      this.audio?.setHorn(ctrl.horn);
      if (ctrl.photo) this.togglePhotoMode();
      if (ctrl.reset && !this.ogTimerPaused) this.resetCar();
    }

    // Even when paused, consume the edges so they don't accumulate and fire
    // immediately after resume.  We still gate the actual side-effects on !paused
    // above, but we clear the latches here so the next unpause feels clean.
    if (ctrl.cameraNext || ctrl.radioNext || ctrl.lights || ctrl.telemetry ||
        ctrl.pause || ctrl.photo || (ctrl.reset && !this.ogTimerPaused)) {
      // Edges already consumed/cleared below per each flag
    }
    this.applyOgOpticsGrade();

    if (this.replayState.active && this.replayBuf.durationS > 0.1) {
      if (this.replayState.playing) {
        const nextCur = this.replayState.cursor + (dt * this.replayState.speed) / this.replayBuf.durationS;
        if (nextCur >= 1) this.replayState = { ...this.replayState, cursor: 1, playing: false };
        else this.replayState = { ...this.replayState, cursor: nextCur };
      }
      const rf = this.replayBuf.sampleAt(this.replayState.cursor);
      if (rf) {
        this.ogDrive.d = rf.d; this.ogDrive.l = rf.l; this.ogDrive.yaw = rf.yaw;
        this.ogDrive.pitch = rf.pitch; this.ogDrive.roll = rf.roll; this.ogDrive.steer = rf.steer;
        this.ogDrive.rpm = rf.rpm; this.ogDrive.gear = rf.gear; this.ogDrive.brakeLight = rf.brakeLight;
        this.ogDrive.wheel = this.ogDrive.rearWheel = this.ogDrive.frontWheel = rf.wheelSpin;
        this.ogSimTime += dt * this.replayState.speed;
      }
      const repOrbit = this.replayState.camera === 'heli'
        ? { azimuth: Math.sin(this.ogSimTime * 0.25) * 0.9, pitch: 0.48, radius: 14, fov: 46, height: 1.2, garage: false }
        : this.replayState.camera === 'trackside'
          ? { azimuth: 1.15, pitch: 0.14, radius: 9.5, fov: 36, height: 0.9, garage: false }
          : null;
      this.ogRenderer.camIndex = this.replayState.camera === 'hood' ? 2 : 0;
      this.ogRenderer.draw(this.ogDrive, this.ogSimTime, repOrbit, false);
      this.ogHudAccum += dt;
      if (this.ogHudAccum >= HUD_INTERVAL_S) { this.ogHudAccum = 0; this.pushOgHud(); }
      this.ogFrameId = requestAnimationFrame(this.ogTick);
      return;
    }

    if (this.photoMode.active || this.garageShowcase || (paused && !this.lifecyclePaused)) {
      this.ogSimTime += dt * 0.5;
      if (this.garageShowcase || this.inputGateActive) this.garageOrbitAz += dt * 0.18;
      this.photoOrbit.fov = this.photoMode.fov;
      this.photoOrbit.aperture = this.photoMode.aperture ?? 0;
      this.photoOrbit.focus = this.photoMode.focus ?? 0;
      const orbit = this.photoMode.active
        ? { ...this.photoOrbit, garage: false }
        : this.garageShowcase
          ? { azimuth: this.garageOrbitAz, pitch: 0.14, radius: 5.0, fov: 44, height: 0.65, garage: true }
          : null;
      if (!this.lifecyclePaused) this.ogRenderer.draw(this.ogDrive, this.ogSimTime, orbit, false);
      this.ogHudAccum += dt;
      if (this.ogHudAccum >= HUD_INTERVAL_S) { this.ogHudAccum = 0; this.pushOgHud(); }
      this.ogFrameId = requestAnimationFrame(this.ogTick);
      return;
    }

    if (paused) { this.ogFrameId = requestAnimationFrame(this.ogTick); return; }

    this.ogSimTime += dt;
    this.frameTimes.push(dt * 1000);
    if (this.frameTimes.length > 20) this.frameTimes.shift();
    let sum = 0; for (let i = 0; i < this.frameTimes.length; i++) sum += this.frameTimes[i];
    this.avgMs = sum / Math.max(1, this.frameTimes.length);

    const st = this.ogSteadyStats;
    if (!st.start) st.start = now;
    st.count++;
    if (dt > 0 && dt < 0.157) {
      st.steady++; st.seconds += dt;
      if (dt * 60 > 1.32) st.lag++;
      if (dt * 60 < 1.08) st.fast++;
    }
    if (this.ogDrsEnabled && this.ogResMod && this.ogResPlan && now - st.start >= 1160) {
      if (now > this.ogScaleCooldown && st.seconds > 0.59) {
        const next = this.ogResMod.nextScale(this.ogAutoScale, this.ogResPlan, st, 60, this.ogWorkTimer?.cost?.() ?? 0);
        if (next !== this.ogAutoScale) {
          this.ogScaleCooldown = now + (next > this.ogAutoScale ? 3200 : 1000);
          this.ogAutoScale = next; this.applyOgFidelity();
        }
      }
      st.start = now; st.count = 0; st.steady = 0; st.seconds = 0; st.lag = 0; st.fast = 0;
    }

    if (this.radioToastTimer > 0) {
      this.radioToastTimer = Math.max(0, this.radioToastTimer - dt);
      if (this.radioToastTimer === 0) this.radioToast = null;
    }
    if (this.ogSplitBannerTimer > 0) this.ogSplitBannerTimer = Math.max(0, this.ogSplitBannerTimer - dt);
    if (!this.ogStarted && (ctrl.throttle > 0.05 || ctrl.brake > 0.05 || Math.abs(ctrl.steer) > 0.12)) this.ogStarted = true;

    const FIXED = 1 / 120;
    this.ogAccum += dt;
    let steps = 0;
    while (this.ogAccum >= FIXED && steps < 8) {
      if (this.handlingMode === 'horizon' && this.ogRouteAdapter) {
        this._hzInput.throttle = this.ogFailed ? 0 : ctrl.throttle;
        this._hzInput.brake = this.ogFailed ? 1 : ctrl.brake;
        this._hzInput.steer = this.ogFailed ? 0 : ctrl.steer;
        this._hzInput.handbrake = ctrl.handbrake > 0.3;
        this._hzInput.rewind = ctrl.rewind;
        this._hzInput.shiftUp = ctrl.shiftUp;
        this._hzInput.shiftDown = ctrl.shiftDown;
        ctrl.shiftUp = false; ctrl.shiftDown = false;

        this.hzPhysics.step(FIXED, this._hzInput, this.ogRouteAdapter);
        this.rivalMgr.resolveCollisions(this.hzPhysics, this.ogDrive, this.ogRoute, this.crashPhysicsEnabled, this._tmpPos);
        const obsRes = this.obstacleDir?.checkSubstep(this.hzPhysics, this.ogRoute, this.crashPhysicsEnabled, this.travelDir);
        if (obsRes?.dodgedLabel) {
          this.comboActive = true;
          this.comboLabel = obsRes.dodgedLabel;
          this.comboScore += Math.round(this.hzPhysics.speedKmh * 3.8);
          this.comboMult = clamp(this.comboMult + 0.5, 1, 10);
          this.comboTimer = 2.0;
        }
        this.syncHorizonPhysicsToOgState(ctrl.throttle, FIXED, ctrl.lookX, ctrl.lookBack);
        if (this.ogGameMode === 'roadRace' || this.ogGameMode === 'tougeDuel') {
          this.rivalMgr.step(FIXED, this.ogGameMode, this.ogDrive.d ?? 0, this.ogRoute);
          this.ogDrive.nearby = this.rivalMgr.rivals;
        } else {
          this.ogDrive.updateTraffic?.(FIXED);
        }
      } else {
        this.ogDrive.tick(
          this.ogFailed ? { throttle: 0, brake: 1, turn: 0, hand: 0 } : { throttle: ctrl.throttle, brake: ctrl.brake, turn: ctrl.steer, hand: ctrl.handbrake },
          FIXED,
        );
      }
      this.ogAccum -= FIXED; steps++;
    }

    this.replayBuf.record(
      dt, this.ogSimTime, this.ogDrive.d ?? 0, this.ogDrive.l ?? 0,
      this.hzPhysics.x, this.hzPhysics.y, this.hzPhysics.z,
      this.ogDrive.yaw ?? 0, this.ogDrive.pitch ?? 0, this.ogDrive.roll ?? 0,
      this.ogDrive.steer ?? 0, this.hzPhysics.speedKmh, this.hzPhysics.rpm,
      this.hzPhysics.gear, this.ogDrive.brakeLight ?? 0, this.hzPhysics.wheelSpin,
    );
    if (this.ogGameMode === 'timeTrial' && this.ogStarted && !this.ogDrive.finished) {
      this.ghostMgr.record(dt, this.ogDrive.runTime ?? 0, this.ogDrive.d ?? 0, this.ogDrive.l ?? 0, this.ogDrive.yaw ?? 0);
    }

    this.ogClimateFn?.(this.ogDrive, this.ogRenderer.rig?.weather ?? 0, this.ogDrive.d ?? 0);

    if (this.ogGameMode === 'checkpointRush' && this.ogStarted && !this.ogFailed && !this.ogDrive.finished) {
      this.ogTimerS -= dt;
      if (this.ogTimerS <= 0) { this.ogTimerS = 0; this.ogFailed = true; }
      const gateD = this.getActiveCheckpointD();
      const crossed = this.routeDirection === 'reverse'
        ? (this.ogDrive.d ?? 0) <= gateD
        : (this.ogDrive.d ?? 0) >= gateD;
      if (crossed) {
        const sectorTime = (this.ogDrive.runTime ?? 0) - this.ogSectorStartS;
        const delta = sectorTime - 28.0;
        const bonus = this.hzPhysics.speedKmh > 150 ? 29 : 25;
        this.ogTimerS = Math.min(90, this.ogTimerS + bonus);
        this.ogBonusEarnedS += bonus; this.ogSplitDeltaS = delta; this.ogSplitBannerTimer = 2.6;
        this.ogMedal = delta <= -2 ? 'Gold' : delta <= 2.5 ? 'Silver' : 'Bronze';
        this.ogSectorStartS = this.ogDrive.runTime ?? 0; this.ogGateIdx++;
        this.audio?.triggerCheckpointChime(delta <= 0);
        this.input.rumble(0.45, 0.25, 110);
      }
    }

    this.updateCarFxAndOverlays(dt);
    this.updateComboCounter(dt);
    if (this.impactFlash > 0) this.impactFlash = Math.max(0, this.impactFlash - dt * 3.4);

    const hit = this.hzPhysics.consumeLatchedImpact();
    const nowMs = performance.now();
    if (this.crashPhysicsEnabled && hit && this.ogRenderer) {
      this.driftFx?.spawnSparks(hit.contactX, hit.contactY, hit.contactZ, hit.normalX, hit.normalZ, hit.heavy ? 24 : 8, hit.heavy ? 1.45 : 0.9);
      if (hit.speedKmh >= 22 && nowMs - this.lastWallImpactMs > (hit.heavy ? 220 : 95)) {
        this.lastWallImpactMs = nowMs;
        this.triggerOgVisualDamage(hit.speedKmh, hit.side, hit.traffic, hit.normalX, hit.normalZ, hit.deltaV);
        if (hit.heavy) {
          this.camTrauma = 1.0; this.impactFlash = 0.92; this.hitStopTimer = 0.12;
          this.audio?.triggerCrashImpact(clamp(hit.speedKmh / 110, 0.45, 1.0));
          this.input.rumble(0.85, 1.0, 190);
          triggerHaptic('heavy', this.input.touch.config.haptics && this.input.mode === 'touch');
        } else {
          this.camTrauma = Math.min(1, this.camTrauma + 0.3);
          this.audio?.triggerCrashImpact(0.28);
          this.input.rumble(0.45, 0.35, 70);
        }
      }
    }

    if (this.driftFx && this.ogRenderer?.camera && this.ogRenderer?.car) {
      const cp = this.ogRenderer.car.position;
      const a = (this.ogRoute?.heading(this.ogDrive.d ?? 0) ?? 0) + (this.ogDrive.yaw ?? 0);
      const fx = Math.sin(a), fz = -Math.cos(a), rx = Math.cos(a), rz = Math.sin(a);
      const driftDeg = Math.abs((this.hzPhysics.chassisSlipRad * 180) / Math.PI);
      const isDriftingFx = this.hzPhysics.speedKmh > 30 && (driftDeg > 12 || this.hzPhysics.drifting);
      const heavyBrake = this.hzPhysics.smoothBrake > 0.7 && this.hzPhysics.speedKmh > 45 && !this.hzPhysics.absEnabled;
      const slipInten = clamp(Math.max(driftDeg / 38, this.hzPhysics.drifting ? 0.72 : 0), 0, 1);
      this.driftFx.update(dt, this.ogRenderer.camera, cp.x, cp.y, cp.z, fx, fz, rx, rz, isDriftingFx, heavyBrake, slipInten, this.crashPhysicsEnabled && this.hzPhysics.hoodDamaged);
      const curBiome = this.ogRoute?.activeBiomeAt?.(this.ogDrive.d ?? 0)?.id ?? 'europe';
      this.sceneFx.updateSakura(dt, curBiome === 'japan', cp.x, cp.y, cp.z);
      this.sceneFx.updateSandWisps(dt, curBiome === 'middleEast', cp.x, cp.y, cp.z);
      if (this.obstacleDir) {
        this.hazardAlert = this.obstacleDir.update(dt, this.ogDrive.d ?? 0, this.activeMap, this.loopIndex, this.ogRoute, this.travelDir);
      }
      // Seamless Infinite Loop continuation when crossing finish of any 132–140 km map!
      const lenNow = this.ogRoute?.LENGTH ?? 132000;
      if (this.infiniteLoop && !this.ogRoute?.isInfiniteMode?.() && (this.ogDrive.d ?? 0) >= lenNow - 40 && this.travelDir > 0) {
        this.loopIndex++;
        this.obstacleDir?.clear();
        if (this.worldTour) {
          const nextMap = this.activeMap === 'europe' ? 'japan' : this.activeMap === 'japan' ? 'middleEast' : 'europe';
          this.setMap(nextMap);
        } else {
          this.jumpToRouteOffset(2);
        }
      }
      // Charge drift/boost energy bar smoothly during drifts or high-speed runs
      if (isDriftingFx) this.boostCharge = Math.min(1, this.boostCharge + dt * 0.28);
      else if (this.hzPhysics.speedKmh > 180) this.boostCharge = Math.min(1, this.boostCharge + dt * 0.08);
      else this.boostCharge = Math.max(0.12, this.boostCharge - dt * 0.05);
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this.ogRenderer.draw(this.ogDrive, this.ogSimTime, null, false);
      this.ogFrameId = requestAnimationFrame(this.ogTick);
      return;
    }

    const measure = this.ogDrsEnabled && Boolean(this.ogWorkTimer?.begin?.());
    try { this.ogRenderer.draw(this.ogDrive, this.ogSimTime, null, false); } finally { if (measure) this.ogWorkTimer?.end?.(); }
    // Sync SlicePhysics world XZ coordinates whenever Floating-Origin rebases (every 3,000 m)!
    const curOx = this.ogRoute?.activeRoute?.originX ?? 0;
    const curOz = this.ogRoute?.activeRoute?.originZ ?? 0;
    if (curOx !== this.lastOriginX || curOz !== this.lastOriginZ) {
      this.hzPhysics.shiftWorldOrigin(-(curOx - this.lastOriginX), -(curOz - this.lastOriginZ));
      this.lastOriginX = curOx;
      this.lastOriginZ = curOz;
    }

    const spec = getRosterCar(this.carId);
    const rpm = this.handlingMode === 'horizon' ? this.hzPhysics.rpm : (this.ogDrive.rpm ?? 950);
    const speedKmh = this.handlingMode === 'horizon' ? this.hzPhysics.speedKmh : (this.ogDrive.kmh ?? 0);
    const lat = this.handlingMode === 'horizon' ? this.hzPhysics.latVel : (this.ogDrive.lat ?? 0);
    const scrape = this.handlingMode === 'horizon' ? this.hzPhysics.wallScrape : (this.ogDrive.scrape ?? 0) > 0.2;
    this.audio?.update(dt, rpm, spec.redlineRpm, speedKmh, ctrl.throttle, Math.min(1, Math.abs(lat) / 10), Boolean(this.ogRoute?.ranges?.(this.ogDrive.d ?? 0, this.ogRoute?.tunnels)), this.ogCameraMode === 'cockpit', scrape);

    this.ogHudAccum += dt;
    if (this.needleListener) {
      this.needleListener(rpm, spec.redlineRpm, this.boostCharge);
    }
    if (this.ogHudAccum >= HUD_INTERVAL_S) { this.ogHudAccum = 0; this.pushOgHud(); }
    this.ogFrameId = requestAnimationFrame(this.ogTick);
  };

  private pushOgHud(): void {
    if (!this.ogDrive || !this.ogRoute) return;
    const d = this.ogDrive.d ?? 0;
    const isInf = Boolean(this.ogRoute.isInfiniteMode?.());
    const len = this.ogRoute.LENGTH ?? 24000;
    const info = this.ogRenderer?.r?.info?.render;
    const pt = this.ogRoute.roadPoint(d);
    const hdg = this.ogRoute.heading(d);
    const spec = getRosterCar(this.carId);
    const secs = this.ogRoute.sections ?? PASSO_AURELIA_REGIONS;
    const secIdx = clamp(this.ogRoute.stageAt ? this.ogRoute.stageAt(d) : 0, 0, Math.max(0, secs.length - 1));
    const hw = typeof this.ogRoute.roadHalfWidthAt === 'function' ? this.ogRoute.roadHalfWidthAt(d) : 4.25;
    const lanes = typeof this.ogRoute.laneConfigAt === 'function' ? clamp(this.ogRoute.laneConfigAt(d) + 1, 1, 4) : 2;
    const biome = typeof this.ogRoute.activeBiomeAt === 'function' ? this.ogRoute.activeBiomeAt(d) : null;
    const biomeId = (biome?.id ?? 'europe') as SliceBiomeId;

    this._minimap.length = 0;
    for (let ds = -80; ds <= 448; ds += 12) {
      const rawSd = d + ds * this.travelDir;
      const sd = isInf ? Math.max(0, rawSd) : Math.max(0, Math.min(len, rawSd));
      const p = this.ogRoute.roadPoint(sd);
      const sw = typeof this.ogRoute.roadHalfWidthAt === 'function' ? this.ogRoute.roadHalfWidthAt(sd) * 2 : 10.4;
      this._minimap.push({ x: p.x, z: p.z, width: sw, severity: Math.min(1, Math.abs(this.ogRoute.curve?.(sd) ?? 0) * 45) });
    }

    const activeRoute = getRouteById(this.activeRouteId);
    const totalGates = isInf ? null : Math.max(1, Math.floor((activeRoute.endM - activeRoute.startM) / GATE_SPACING_M));
    const gateD = this.getActiveCheckpointD();
    const nextDist = Math.abs(gateD - d);
    const useHz = this.handlingMode === 'horizon';
    const steering = useHz
      ? this.hzPhysics.getSteeringTelemetry()
      : {
          steerState: this.steerState, curvedInput: this.curvedInput, maxLockDeg: this.maxLockDeg,
          centerAngleDeg: this.lastCmdAngleDeg, frontLeftDeg: -this.lastCmdAngleDeg * 0.92,
          frontRightDeg: -this.lastCmdAngleDeg * 1.08, rearLeftDeg: 0 as const, rearRightDeg: 0 as const,
          frontSlipDeg: 0,
          chassisSlipDeg: Math.round(((Math.atan2(this.ogDrive.lat ?? 0, Math.max(2, Math.abs(this.ogDrive.vel ?? 0))) * 180) / Math.PI) * 10) / 10,
          escActive: false,
        };

    const dbgReq = this.pendingDebugToggle; this.pendingDebugToggle = false;
    const pauseReq = this.pendingPauseToggle; this.pendingPauseToggle = false;
    const combo: ComboTelemetry = { active: this.comboActive, label: this.comboLabel, score: this.comboScore, multiplier: this.comboMult, driftDeg: Math.abs(steering.chassisSlipDeg) };
    const raceStatus: RaceStatusTelemetry = { position: this.rivalMgr.position, totalCars: this.rivalMgr.totalCars, gapMeters: this.rivalMgr.gapMeters, ghostDeltaS: this.ghostDeltaS, bestTimeS: this.ghostMgr.bestTimeS };

    this.onHud({
      speedKmh: useHz ? this.hzPhysics.speedKmh : (this.ogDrive.kmh ?? 0),
      rpm: useHz ? this.hzPhysics.rpm : (this.ogDrive.rpm ?? 950),
      redlineRpm: spec.redlineRpm,
      gear: useHz ? this.hzPhysics.gear : (this.ogDrive.gear ?? 1),
      distanceKm: d / 1000,
      totalKm: isInf ? null : len / 1000,
      lanes,
      sectionName: secs[secIdx]?.name ?? PASSO_AURELIA_REGIONS[0].name,
      zoneName: secs[secIdx]?.label ?? `${Math.round(hw * 2)}m road`,
      biomeId,
      mapId: this.activeMap,
      worldTour: this.worldTour,
      gameMode: this.ogGameMode,
      gutterHooked: biomeId === 'japan' && lanes <= 2 && Math.abs(this.hzPhysics.roadOffset) > hw - 0.8,
      fps: Math.round(1000 / Math.max(1, this.avgMs)),
      frameTimeMs: this.avgMs,
      activeChunks: this.ogRenderer?.chunks?.size ?? 0,
      drawCalls: info?.calls ?? 0,
      triangles: info?.triangles ?? 0,
      drsScale: this.ogAutoScale,
      drsEnabled: this.ogDrsEnabled,
      originShifts: this.ogRoute?.activeRoute?.originShifts ?? 0,
      inTunnel: Boolean(this.ogRoute.ranges?.(d, this.ogRoute.tunnels)),
      drifting: useHz ? this.hzPhysics.drifting : (Math.abs(this.ogDrive.lat ?? 0) > 2.2 && (this.ogDrive.kmh ?? 0) > 35),
      heading: hdg, playerX: pt.x, playerZ: pt.z, minimap: this._minimap,
      cameraMode: this.ogCameraMode, timeOfDay: this.ogTimeOfDay, preset: this.ogPreset,
      started: this.ogStarted, finished: Boolean(this.ogDrive.finished),
      elapsedS: this.ogDrive.runTime ?? 0,
      topSpeedKmh: Math.round(useHz ? this.hzPhysics.topSpeedKmh : (this.ogDrive.peak ?? 0)),
      steeringConfig: { ...this.steeringConfig }, steering,
      checkpoint: {
        active: this.ogGameMode === 'checkpointRush', finished: Boolean(this.ogDrive.finished), failed: this.ogFailed,
        timerS: this.ogTimerS, splitDeltaS: this.ogSplitDeltaS, splitBannerTimer: this.ogSplitBannerTimer,
        nextCheckpointDistM: Math.round(nextDist), gateIndex: this.ogGateIdx, totalGates,
        medal: this.ogMedal, bonusEarnedS: this.ogBonusEarnedS,
      },
      audio: this.audio ? { ...this.audio.settings } : { master: 0.78, music: 0.62, engine: 0.72, sfx: 0.7, station: 'sera', engineArch: spec.engineArch },
      radioToast: this.radioToast, combo, carStyle: { ...this.carStyle }, carId: this.carId,
      handlingPreset: this.handlingPreset, manualTransmission: this.manualTransmission, lightsOn: this.lightsOn,
      inputMode: this.input.mode, gamepadStatus: this.input.getGamepadStatus(),
      touchConfig: { ...this.input.touch.config }, raceStatus,
      photoMode: { ...this.photoMode }, replay: { ...this.replayState, durationS: this.replayBuf.durationS },
      contextLost: this.contextLost, toggleDebugRequested: dbgReq, pauseRequested: pauseReq,
      crashPhysicsEnabled: this.crashPhysicsEnabled, wrecked: this.hzPhysics.wrecked,
      impactFlash: this.impactFlash, driftAngleDeg: Math.round(Math.abs(steering.chassisSlipDeg)),
      routeId: this.activeRouteId,
      routeTitle: activeRoute.title,
      routeDirection: this.routeDirection,
      reversingRoute: this.reversingRoute,
      boostCharge: this.boostCharge,
      laneAssistEnabled: this.laneAssistEnabled,
      loopIndex: this.loopIndex,
      infiniteLoop: this.infiniteLoop,
      hazardAlert: this.hazardAlert,
    });
  }

  private getActiveCheckpointD(): number {
    const isInf = Boolean(this.ogRoute?.isInfiniteMode?.());
    const route = getRouteById(this.activeRouteId);
    if (isInf) return this.ogGateIdx * GATE_SPACING_M;
    if (this.routeDirection === 'reverse') {
      return Math.max(route.startM + 20, route.endM - this.ogGateIdx * GATE_SPACING_M);
    }
    return Math.min(route.endM - 20, route.startM + this.ogGateIdx * GATE_SPACING_M);
  }

  private disposeOgRenderer(): void {
    const g = this.ogRenderer;
    if (!g) return;
    try {
      this.ogCanvas?.removeEventListener('webglcontextlost', this._onContextLost);
      this.ogCanvas?.removeEventListener('webglcontextrestored', this._onContextRestored);
      g.landscape?.worker?.terminate?.();
      this.sceneFx.dispose();
      this.obstacleDir?.dispose(); this.obstacleDir = null;
      this.driftFx?.dispose(); this.driftFx = null;
      g.mainTarget?.dispose?.(); g.mirrorTex?.dispose?.(); g.cubeTarget?.dispose?.();
      if (Array.isArray(g.sunCache?.maps)) for (const m of g.sunCache.maps) m?.dispose?.();
      g.optics?.previous?.dispose?.(); g.optics?.current?.dispose?.();
      g.optics?.localAir?.dispose?.(); g.optics?.previousAir?.dispose?.();
      g.optics?.light?.dispose?.(); g.optics?.scatter?.dispose?.();
      g.r?.dispose?.(); g.r?.forceContextLoss?.();
    } catch { /* safe teardown */ }
    this.ogRenderer = null; this.ogDrive = null; this.ogCanvas = null;
    this.ogWorkTimer = null; this.ogResPlan = null; this.ogRouteAdapter = null;
  }

  // --- Public API ---
  public setInputMode(mode: InputMode, closeGate = false): void {
    this.input.setMode(mode, true);
    if (closeGate) {
      this.inputGateActive = false; this.garageShowcase = false;
      this.audio?.unlock(); this.audio?.resume(); void acquireScreenWakeLock();
    }
    if (this.ogDrive) this.pushOgHud();
  }
  public setTouchConfig(partial: Partial<TouchConfig>): void {
    this.input.setTouchConfig(partial); if (this.ogDrive) this.pushOgHud();
  }
  public setLifecyclePaused(paused: boolean): void {
    this.lifecyclePaused = paused;
    if (paused) { this.input.zeroAll(); this.audio?.suspend(); void releaseScreenWakeLock(); }
    else { this.ogLastTime = performance.now(); this.audio?.resume(); }
  }
  public setGarageShowcase(active: boolean): void {
    this.garageShowcase = active; if (this.ogDrive) this.pushOgHud();
  }

  /** Sets any of the 9 curated routes + Endless Horizon and optional FORWARD/REVERSE direction! */
  public setRoute(routeId: string, direction?: RouteDirection): void {
    const spec: RouteCatalogEntry = getRouteById(routeId);
    this.activeRouteId = spec.id;
    if (direction) this.routeDirection = direction;
    const isRev = !spec.mapId.startsWith('inf') && this.routeDirection === 'reverse';
    const startD = isRev ? Math.max(40, spec.endM - 40) : Math.max(2, spec.startM);
    const mapChanged = this.activeMap !== spec.mapId;
    this.activeMap = spec.mapId;
    // Do not unconditionally overwrite ogTimeOfDay here; let the user's TOD choice persist
    // across route changes. The pause‑menu TOD chips can always reset it explicitly.
    this.ghostMgr.loadForMap(spec.mapId);
    if (!this.ogRenderer || !this.ogDrive || !this.ogRouteAdapter) return;
    this.driftFx?.clear();
    this.obstacleDir?.clear();
    if (mapChanged) {
      this.lastOriginX = 0;
      this.lastOriginZ = 0;
      this.ogRenderer.setMap?.(spec.mapId, { worldTour: this.worldTour }, startD);
    } else {
      this.ogRenderer.crashes?.reset?.(this.ogDrive);
      this.ogRenderer.stream?.(startD, true, isRev ? -1 : 1);
      this.ogRenderer.force = true;
    }
    this.applyOgSky();
    this.hzPhysics.resetToRoad(this.ogRouteAdapter, startD, isRev);
    this.ogDrive.reset?.(startD, 'drive');
    this.syncHorizonPhysicsToOgState(0, 0, 0, false);
    this.rivalMgr.spawnForMode(this.ogGameMode, startD);
    this.ogGateIdx = 1;
    this.ogTimerS = 60.0; this.ogFailed = false; this.ogStarted = false;
    this.camTrauma = 0; this.impactFlash = 0;
    this.replayBuf.clear();
    this.ghostMgr.resetRecording();
    this.pushOgHud();
  }

  public setRouteDirection(direction: RouteDirection): void {
    this.routeDirection = direction;
    this.setRoute(this.activeRouteId, direction);
  }

  public jumpToRouteOffset(offsetM: number): void {
    const spec = getRouteById(this.activeRouteId);
    const isInf = spec.mapId === 'infinite';
    const targetD = isInf ? Math.max(2, offsetM) : clamp(spec.startM + offsetM, spec.startM + 2, spec.endM - 20);
    const isRev = !isInf && this.routeDirection === 'reverse';
    if (!this.ogRenderer || !this.ogDrive || !this.ogRouteAdapter) return;
    this.driftFx?.clear();
    this.obstacleDir?.clear();
    this.ogRenderer.crashes?.reset?.(this.ogDrive);
    this.ogRenderer.stream?.(targetD, true, isRev ? -1 : 1);
    this.ogRenderer.force = true;
    this.hzPhysics.resetToRoad(this.ogRouteAdapter, targetD, isRev);
    this.ogDrive.reset?.(targetD, 'drive');
    this.syncHorizonPhysicsToOgState(0, 0, 0, false);
    this.rivalMgr.spawnForMode(this.ogGameMode, targetD);
    this.ogGateIdx = Math.max(1, Math.floor(Math.abs(targetD - (isRev ? spec.endM : spec.startM)) / GATE_SPACING_M) + 1);
    this.ogTimerS = 60.0; this.ogFailed = false; this.ogStarted = false;
    this.camTrauma = 0; this.impactFlash = 0;
    this.pushOgHud();
  }

  /** Instant teleport to any of the 6 regions on the active map! */
  public jumpToRegion(regionId: number): void {
    const idx = clamp(Math.floor(regionId), 0, PASSO_AURELIA_REGIONS.length - 1);
    this.activeRegionIdx = idx;
    this.jumpToRouteOffset(idx === 0 ? 0 : idx * 4000);
  }

  /** Live-switches Europe / Japan / Middle East / Infinite Horizon on the unified WebGL2 renderer! */
  public setMap(mapId: SliceMapId): void {
    const defaultForMap = mapId === 'japan' ? 'jp-touge' : mapId === 'middleEast' ? 'me-climb' : mapId === 'infinite' ? 'infinite-tour' : 'eu-full';
    this.setRoute(defaultForMap);
  }

  public setWorldTour(enabled: boolean): void {
    this.worldTour = enabled;
    if (this.activeMap === 'infinite') {
      this.setMap('infinite');
    } else if (this.ogDrive) {
      this.pushOgHud();
    }
  }

  public async setCarId(id: RosterCarId): Promise<void> {
    const token = ++this.carLoadToken;
    this.carId = id;
    try { localStorage.setItem(CAR_ID_STORAGE_KEY, id); } catch { /* noop */ }
    const spec = getRosterCar(id);
    this.carStyle = { ...this.carStyle, paintColor: spec.defaultColor, finish: spec.aeroProfile.defaultFinish, rimColor: spec.aeroProfile.defaultRimColor };
    saveJson(CAR_STYLE_STORAGE_KEY, this.carStyle);
    this.applyCarSpecToPhysics();
    if (this.ogRenderer?.changeCar) {
      await this.ogRenderer.changeCar(spec.ogModelSlot, this.carStyle.paintColor);
      if (token !== this.carLoadToken || this.ogDisposed) return;
      this.sceneFx.attachCarRebrandAndFx(this.ogRenderer, this.carId, this.carStyle);
      this.applyOgCarStyle();
      this.ogRenderer.force = true;
    }
    if (this.ogDrive) this.pushOgHud();
  }

  public setHandlingPreset(preset: HandlingPresetId): void {
    this.handlingPreset = preset;
    if (preset === 'touring') {
      this.hzPhysics.absEnabled = true; this.hzPhysics.tcsEnabled = true; this.hzPhysics.escEnabled = true;
      this.setSteeringConfig({ rampTimeS: 0.56, curveExponent: 2.0, highSpeedAttenuation: 1.75, slipAngleClamp: true });
    } else if (preset === 'sport') {
      this.hzPhysics.absEnabled = true; this.hzPhysics.tcsEnabled = true; this.hzPhysics.escEnabled = true;
      this.setSteeringConfig(DEFAULT_STEERING_CONFIG);
    } else if (preset === 'proSim') {
      this.hzPhysics.absEnabled = false; this.hzPhysics.tcsEnabled = false; this.hzPhysics.escEnabled = false;
      this.setSteeringConfig({ rampTimeS: 0.38, curveExponent: 1.45, highSpeedAttenuation: 1.35, slipAngleClamp: false });
    } else {
      this.hzPhysics.absEnabled = true; this.hzPhysics.tcsEnabled = false; this.hzPhysics.escEnabled = false;
      this.setSteeringConfig({ rampTimeS: 0.36, curveExponent: 1.5, highSpeedAttenuation: 1.45, slipAngleClamp: false });
    }
    if (this.ogDrive) this.pushOgHud();
  }
  public setManualTransmission(manual: boolean): void { this.manualTransmission = manual; this.applyCarSpecToPhysics(); if (this.ogDrive) this.pushOgHud(); }
  public setLaneAssist(enabled: boolean): void {
    this.laneAssistEnabled = enabled;
    this.hzPhysics.laneAssistEnabled = enabled;
    if (this.ogDrive) this.pushOgHud();
  }
  public setInfiniteLoop(enabled: boolean): void {
    this.infiniteLoop = enabled;
    if (this.ogDrive) this.pushOgHud();
  }
  public setCrashPhysics(enabled: boolean): void {
    this.crashPhysicsEnabled = enabled; this.hzPhysics.crashPhysicsEnabled = enabled;
    if (!enabled) { this.hzPhysics.wrecked = false; this.hzPhysics.hoodDamaged = false; this.ogRenderer?.crashes?.reset?.(this.ogDrive); }
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(CRASH_STORAGE_KEY, enabled ? '1' : '0'); } catch { /* noop */ }
    if (this.ogDrive) this.pushOgHud();
  }
  public togglePhotoMode(force?: boolean): void {
    const next = force ?? !this.photoMode.active;
    this.photoMode = { ...this.photoMode, active: next };
    if (next) this.replayState = { ...this.replayState, active: false };
    this.applyOgOpticsGrade();
    if (this.ogDrive) this.pushOgHud();
  }
  public updatePhotoMode(partial: Partial<PhotoModeState>): void {
    this.photoMode = { ...this.photoMode, ...partial };
    this.applyOgOpticsGrade();
    if (this.ogDrive) this.pushOgHud();
  }
  public adjustPhotoOrbit(dAz: number, dPitch: number, dRadius = 0): void {
    this.photoOrbit.azimuth += dAz;
    this.photoOrbit.pitch = clamp(this.photoOrbit.pitch + dPitch, 0.04, 1.15);
    this.photoOrbit.radius = clamp(this.photoOrbit.radius + dRadius, 2.8, 12);
  }
  public exportPhotoPng(): void {
    const c = this.ogCanvas || this.container.querySelector('canvas');
    if (!c) return;
    c.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `Strada-Horizon-${Date.now()}.png`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2500);
    }, 'image/png');
  }
  public toggleReplay(force?: boolean): void {
    const next = force ?? !this.replayState.active;
    this.replayState = { ...this.replayState, active: next, playing: next, cursor: 0 };
    if (next) this.photoMode = { ...this.photoMode, active: false };
    if (this.ogDrive) this.pushOgHud();
  }
  public updateReplay(partial: Partial<ReplayState>): void { this.replayState = { ...this.replayState, ...partial }; if (this.ogDrive) this.pushOgHud(); }
  public setHandlingMode(handlingMode: HybridHandlingMode): void {
    this.handlingMode = handlingMode; this.applyOgSteeringHook();
    if (handlingMode === 'horizon' && this.ogRouteAdapter && this.ogDrive) {
      this.hzPhysics.resetToRoad(this.ogRouteAdapter, this.ogDrive.d ?? 2);
      this.syncHorizonPhysicsToOgState(0, 0, 0, false);
    }
    if (this.ogDrive) this.pushOgHud();
  }
  public setCarStyle(partial: Partial<CarStyleConfig>): void {
    this.carStyle = { ...this.carStyle, ...partial, plateText: typeof partial.plateText === 'string' ? partial.plateText.toUpperCase().slice(0, 10) : this.carStyle.plateText };
    saveJson(CAR_STYLE_STORAGE_KEY, this.carStyle); this.applyOgCarStyle();
    if (this.ogDrive) this.pushOgHud();
  }
  public setPreset(preset: SliceGraphicsPreset): void { this.ogPreset = preset; savePreset(preset); if (this.ogRenderer) { this.ogResPlan = null; this.applyOgFidelity(); this.pushOgHud(); } }
  public setDrsEnabled(enabled: boolean): void { this.ogDrsEnabled = enabled; if (this.ogRenderer) { this.applyOgFidelity(); this.pushOgHud(); } }
  public setTimeOfDay(tod: SliceTimeOfDay): void { this.ogTimeOfDay = tod; if (this.ogRenderer) { this.applyOgSky(); this.pushOgHud(); } }
  public setCameraMode(mode: SliceCameraMode): void { this.ogCameraMode = mode; this.applyOgCameraMode(); if (this.ogDrive) this.pushOgHud(); }
  public cycleCamera(): void {
    const order: SliceCameraMode[] = ['chaseClose', 'chaseFar', 'hood', 'cockpit'];
    this.setCameraMode(order[(order.indexOf(this.ogCameraMode) + 1) % order.length]);
  }
  public setSteeringConfig(partial: Partial<SteeringConfig>): void {
    this.steeringConfig = { ...this.steeringConfig, ...partial };
    saveJson(STEERING_STORAGE_KEY, this.steeringConfig);
    this.hzPhysics.setSteeringConfig(this.steeringConfig);
    if (this.ogDrive) this.pushOgHud();
  }
  public resetSteeringConfig(): void { this.setSteeringConfig(DEFAULT_STEERING_CONFIG); }
  public setAudioSettings(partial: Partial<AudioSettings>): void {
    this.audio?.unlock(); this.audio?.updateSettings(partial);
    if (partial.station) {
      const info = RADIO_STATIONS.find((s) => s.id === partial.station);
      this.radioToast = info && info.id !== 'off' ? `NOW PLAYING · ${info.name.toUpperCase()} (${info.bpm} BPM)` : 'RADIO OFF · PURE ENGINE';
      this.radioToastTimer = 3.0;
    }
    this.pushOgHud();
  }
  public cycleRadioStation(): void {
    if (!this.audio) return;
    const idx = RADIO_STATIONS.findIndex((s) => s.id === this.audio!.settings.station);
    this.setAudioSettings({ station: RADIO_STATIONS[(idx + 1) % RADIO_STATIONS.length].id });
  }
  public setGameMode(mode: SliceGameMode): void {
    this.ogGameMode = mode;
    if (this.ogDrive) {
      this.ogGateIdx = Math.floor((this.ogDrive.d ?? 0) / GATE_SPACING_M) + 1;
      this.ogTimerS = 60.0; this.ogFailed = false;
      this.rivalMgr.spawnForMode(mode, this.ogDrive.d ?? 0);
      this.ghostMgr.resetRecording();
      this.pushOgHud();
    }
  }
  public setTimerPaused(paused: boolean): void { this.ogTimerPaused = paused; if (paused) this.input.zeroAll(); }
  public resetCar(): void {
    this.hzPhysics.wrecked = false; this.hzPhysics.hoodDamaged = false;
    this.camTrauma = 0; this.impactFlash = 0; this.hitStopTimer = 0;
    this.ogRenderer?.crashes?.reset?.(this.ogDrive);
    if (this.ogRouteAdapter) {
      this.hzPhysics.resetToRoad(this.ogRouteAdapter, this.ogDrive?.d ?? 2);
      this.syncHorizonPhysicsToOgState(0, 0, 0, false);
    } else this.ogDrive?.recover?.();
  }
  public restartStage(): void {
    this.jumpToRegion(this.activeRegionIdx);
    this.comboActive = false; this.comboScore = 0; this.comboMult = 1;
    this.ghostMgr.resetRecording(); this.replayBuf.clear();
  }
  public dispose(): void {
    this.ogDisposed = true;
    this.needleListener = null;
    if (this.contextReloadTimer) { clearTimeout(this.contextReloadTimer); this.contextReloadTimer = 0; }
    if (this.ogFrameId) { cancelAnimationFrame(this.ogFrameId); this.ogFrameId = 0; }
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointerdown', this._onPointerDown);
    this.input.dispose();
    this.audio?.dispose(); this.audio = null;
    this.disposeOgRenderer();
    void releaseScreenWakeLock();
  }
}
