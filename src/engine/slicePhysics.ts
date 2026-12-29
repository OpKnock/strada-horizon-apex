import {
  DEFAULT_STEERING_CONFIG,
  type LatchedImpact,
  type SliceRoadQuery,
  type SliceRoadSample,
  type SteeringConfig,
  type SteeringTelemetry,
} from './sliceTypes';

export interface SliceInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 left .. +1 right
  handbrake: boolean;
  rewind?: boolean;
  shiftUp?: boolean;
  shiftDown?: boolean;
}

export interface RewindSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roadS: number;
  roadOffset: number;
  fwdVel: number;
  latVel: number;
  yawRate: number;
  rpm: number;
  gear: number;
  steerState: number;
  steerAngle: number;
  bodyRoll: number;
  bodyPitch: number;
  wheelSpin: number;
  brakeTemp: number;
}

export interface InterpolatedTransform {
  x: number;
  y: number;
  z: number;
  yaw: number;
  bodyRoll: number;
  bodyPitch: number;
  rideHeave: number;
}

export interface AckermannAngles {
  frontLeftYaw: number; // Three.js rotation.y (+ = CCW LEFT, - = CW RIGHT)
  frontRightYaw: number;
  rearLeftYaw: 0; // Permanently locked at 0°!
  rearRightYaw: 0; // Permanently locked at 0°!
}

// Vehicle geometry matching sliceCar.ts
export const SLICE_WHEELBASE = 2.6;
export const SLICE_TRACK_W = 1.68;
export const SLICE_WHEEL_R = 0.34;
const CAR_LENGTH_M = 4.48;
const CAR_WIDTH_M = 1.90;
const MASS_KG = 1450;
const GRAVITY = 9.81;
const AIR_RHO = 1.225;
const CD_A = 0.68;
const DOWNFORCE_K = 0.92;
const LF = 1.24; // CoG -> front axle (m)
const LR = SLICE_WHEELBASE - LF; // CoG -> rear axle (1.36m)
const HALF_T = SLICE_TRACK_W * 0.5;
// Heavy physical yaw moment of inertia (0.25 * m * (L^2 + W^2) * 1.18)
const IZZ = 0.25 * MASS_KG * (CAR_LENGTH_M * CAR_LENGTH_M + CAR_WIDTH_M * CAR_WIDTH_M) * 1.18;
// Pneumatic trail self-aligning torque & tire relaxation length
const CASTER_TRAIL_M = 0.048;
const SAT_K_TRAIL = 0.0024;
const TIRE_RELAX_LENGTH_M = 0.24; // crisper corner-entry bite (down from 0.38 m)
const AERO_STABILITY_K = 0.88;
const MAX_REVERSE_MS = 58 / 3.6; // -58 km/h max reverse speed
const STEER_DAMPING_ZETA = 0.82; // loosened hydraulic damping (down from 0.92)
const LANE_ASSIST_SLIP_RAD = (10.0 * Math.PI) / 180;

// Wheel contact coordinates in body frame (+X right, -Z forward => z = -LF front, +LR rear)
const WHEEL_OFFSETS_X = [-HALF_T, HALF_T, -HALF_T, HALF_T];
const WHEEL_OFFSETS_Z = [-LF, -LF, LR, LR];

// Suspension spring-damper + anti-roll bar constants
const SPRING_K = 42000;
const DAMPER_C = 4800;
const ARB_K = 14000;
const REST_COMP = (MASS_KG * GRAVITY) / (4 * SPRING_K);

// Responsive hydraulic steering input filter constants (120 Hz fixed-step)
export const STEER_RETURN_RATE = 5.8; // /s crisp caster self-centering
export const STEER_REVERSAL_RATE = 3.9; // /s responsive direction reversals
const OPTIMAL_FRONT_SLIP_RAD = (8.0 * Math.PI) / 180; // ~8° peak lateral force clamp
const ESC_SLIP_THRESHOLD_RAD = (12.0 * Math.PI) / 180; // 12° chassis slip ESC kick-in

// Pacejka baseline constants (high-grip rails-clean dry asphalt)
const PACEJKA_B = 10.5;
const PACEJKA_C = 1.45;
const PACEJKA_E = 0.35;
const MU_DRY_ASPHALT = 1.25;
const MU_COBBLE = 1.04;
const HANDBRAKE_REAR_MU_SCALE = 0.45; // 55% reduction on rear mu when handbrake held

// Wall-slide resolution constants
const WALL_RESTITUTION = 0.08;
const WALL_IMPACT_TANGENT_SCRUB = 0.88; // 12% tangential speed scrub on impact
const WALL_MARGIN_M = 0.05;

// Powertrain
const GEAR_RATIOS = [3.4, 2.15, 1.54, 1.2, 0.96, 0.78];
const FINAL_DRIVE = 3.72;
const IDLE_RPM = 900;
const REDLINE_RPM = 8400;
const TOP_SPEED_MS = 262 / 3.6;

// Rewind ring buffer: 10s @ 30 Hz
const REWIND_CAPACITY = 300;
const REWIND_INTERVAL = 1 / 30;
const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function damp(cur: number, target: number, lambda: number, dt: number): number {
  return lerp(cur, target, 1 - Math.exp(-lambda * dt));
}

function moveToward(cur: number, target: number, maxDelta: number): number {
  const diff = target - cur;
  if (Math.abs(diff) <= maxDelta) return target;
  return cur + Math.sign(diff) * maxDelta;
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function lerpAngle(a: number, b: number, t: number): number {
  return wrapAngle(a + wrapAngle(b - a) * t);
}

/** Exact Pacejka Magic Formula lateral tire force */
export function pacejkaLateralForce(
  slipAngle: number,
  fz: number,
  mu = MU_DRY_ASPHALT,
  B = PACEJKA_B,
  C = PACEJKA_C,
  E = PACEJKA_E,
): number {
  const D = mu * fz;
  const bx = B * slipAngle;
  return -D * Math.sin(C * Math.atan(bx - E * (bx - Math.atan(bx))));
}

/** Canonical Three.js right-handed basis (-Z forward, +Y up, +X right) */
export function worldForwardFromYaw(yaw: number): { fx: number; fz: number } {
  return { fx: -Math.sin(yaw), fz: -Math.cos(yaw) };
}

export function worldRightFromYaw(yaw: number): { rx: number; rz: number } {
  return { rx: Math.cos(yaw), rz: -Math.sin(yaw) };
}

/**
 * Speed-weighted Ackermann rack lock curve (in degrees):
 * maxLockDeg(v) = clamp(32.0 / (1.0 + (v / 18.0)^attenuation), 3.2, 32.0)
 */
export function maxLockDegForSpeed(speedMs: number, attenuation = 1.55): number {
  const v = Math.max(0, speedMs);
  return clamp(32.0 / (1.0 + Math.pow(v / 18.0, attenuation)), 3.2, 32.0);
}

/** Legacy helper returning speed-sensitive max lock in radians */
export function speedSensitiveMaxSteerRad(speedKmh: number, attenuation = 1.55): number {
  return maxLockDegForSpeed(speedKmh / 3.6, attenuation) * DEG_TO_RAD;
}

/** Non-linear asymmetric steering input filter transfer curve */
export function applySteeringCurve(steerState: number, exponent = 1.65): number {
  const s = clamp(steerState, -1, 1);
  return Math.sign(s) * Math.pow(Math.abs(s), exponent);
}

/**
 * Step internal damped steering state steerState ∈ [-1, 1] inside fixed 120 Hz step.
 */
export function stepSteeringFilter(
  currentState: number,
  rawInput: number,
  dt: number,
  rampUpRate = 2.35,
  returnRate = STEER_RETURN_RATE,
  reversalRate = STEER_REVERSAL_RATE,
): number {
  const target = clamp(rawInput, -1, 1);
  if (Math.abs(target) < 0.02) {
    // Asymmetric caster self-centering snap-to-center
    return moveToward(currentState, 0, returnRate * dt);
  }
  if (Math.abs(currentState) > 1e-4 && Math.sign(target) !== Math.sign(currentState)) {
    // Direction-reversal damping prevents pendulum whip
    return moveToward(currentState, target, reversalRate * dt);
  }
  if (Math.abs(target) > Math.abs(currentState)) {
    // Progressive ramp-in rate (default 1.9/s => ~0.52s to full lock)
    return moveToward(currentState, target, rampUpRate * dt);
  }
  // Easing analog stick back toward center
  return moveToward(currentState, target, returnRate * dt);
}

/**
 * Ackermann Steering Geometry strictly on front axle (FL, FR).
 * Rear wheels (RL, RR) are permanently locked at 0° steering yaw.
 * @param steerAngleRad Signed center angle (+ = RIGHT, - = LEFT)
 * @returns Three.js rotation.y angles (+ = CCW LEFT, - = CW RIGHT)
 */
export function computeAckermannAngles(
  steerAngleRad: number,
  wheelbase = SLICE_WHEELBASE,
  trackWidth = SLICE_TRACK_W,
): AckermannAngles {
  if (Math.abs(steerAngleRad) < 1e-5) {
    return { frontLeftYaw: 0, frontRightYaw: 0, rearLeftYaw: 0, rearRightYaw: 0 };
  }
  const absDelta = Math.abs(steerAngleRad);
  const R = wheelbase / Math.tan(absDelta);
  const halfW = trackWidth * 0.5;
  const inner = Math.atan(wheelbase / Math.max(0.5, R - halfW));
  const outer = Math.atan(wheelbase / (R + halfW));

  if (steerAngleRad > 0) {
    // RIGHT turn (+steer): FR is inner (sharper), Three.js yaw is NEGATIVE
    return { frontLeftYaw: -outer, frontRightYaw: -inner, rearLeftYaw: 0, rearRightYaw: 0 };
  }
  // LEFT turn (-steer): FL is inner (sharper), Three.js yaw is POSITIVE
  return { frontLeftYaw: inner, frontRightYaw: outer, rearLeftYaw: 0, rearRightYaw: 0 };
}

/**
 * Rigid-Body Steering Kinematics & Planted High-Grip 120 Hz Vehicle Dynamics Solver
 */
export class SlicePhysics {
  public x = 0;
  public y = 220;
  public z = 0;
  public yaw = 0;
  public roadS = 24;
  public roadOffset = 0;

  private prevX = 0;
  private prevY = 220;
  private prevZ = 0;
  private prevYaw = 0;
  private prevRoll = 0;
  private prevPitch = 0;
  private prevHeave = 0;

  public fwdVel = 0;
  public latVel = 0;
  public yawRate = 0; // Three.js (+ = CCW LEFT, - = CW RIGHT)
  public speedKmh = 0;
  public rpm = IDLE_RPM;
  public gear = 1;

  // Steering filter & Ackermann state (2nd-order hydraulic steering rack ODE)
  public steeringConfig: SteeringConfig = { ...DEFAULT_STEERING_CONFIG };
  public steerState = 0; // internal damped [-1, 1]
  public curvedInput = 0; // power-mapped [-1, 1]
  public maxLockDeg = 30.0;
  public steerAngle = 0; // integrated rack center angle delta (+ = RIGHT, - = LEFT)
  private steerRackVel = 0; // deltaDot (rad/s)
  private lastFrontFy = 0; // sum of front lateral tire forces for SAT
  private readonly alphaEff = new Float32Array(4); // Tire relaxation length filtered slip angles
  public ackermann: AckermannAngles = {
    frontLeftYaw: 0, frontRightYaw: 0, rearLeftYaw: 0, rearRightYaw: 0,
  };

  public smoothThrottle = 0;
  public smoothBrake = 0;
  public bodyRoll = 0;
  public bodyPitch = 0;
  public rideHeave = 0;
  public wheelSpin = 0;
  public drifting = false;
  public brakeTemp = 80;
  public topSpeedKmh = 0;
  public shiftCooldown = 0;
  public wallScrape = false;
  public gutterHooked = false;
  public rewinding = false;
  public crashPhysicsEnabled = true;
  public wrecked = false;
  public hoodDamaged = false;
  public impactActive = false;
  public impactSpeedKmh = 0;
  public impactHeavy = false;
  public impactNormalX = 0;
  public impactNormalZ = 0;
  public impactContactX = 0;
  public impactContactY = 0;
  public impactContactZ = 0;

  // Peak impact latched across all 120 Hz substeps inside one render frame!
  private readonly _latched: LatchedImpact = {
    active: false, speedKmh: 0, heavy: false, severe: false, traffic: false,
    side: 1, contactX: 0, contactY: 0, contactZ: 0, normalX: 0, normalZ: 0, deltaV: 0,
  };
  private readonly _consumed: LatchedImpact = {
    active: false, speedKmh: 0, heavy: false, severe: false, traffic: false,
    side: 1, contactX: 0, contactY: 0, contactZ: 0, normalX: 0, normalZ: 0, deltaV: 0,
  };

  // 4-wheel suspension compression & load [FL, FR, RL, RR]
  public readonly wheelComp = new Float32Array([REST_COMP, REST_COMP, REST_COMP, REST_COMP]);
  public readonly wheelCompPrev = new Float32Array([REST_COMP, REST_COMP, REST_COMP, REST_COMP]);
  public readonly wheelLoadN = new Float32Array([3530, 3530, 3530, 3530]);
  private heaveVel = 0;

  // Assists enabled by default
  public absEnabled = true;
  public tcsEnabled = true;
  public escEnabled = true;
  public laneAssistEnabled = true;
  public surfaceGripMult = 1.0; // Localized puddle/sand-drift grip modifier from ObstacleDirector
  private laneAssistWeight = 0; // Fades smoothly to 0 over 0.15s on player A/D input
  public manualTransmission = false;
  // Per-vehicle tuning multipliers (default 1.0 preserves exact baseline behavior!)
  public powerMult = 1.0;
  public gripMult = 1.0;
  public topSpeedMs = TOP_SPEED_MS;
  public redlineRpm = REDLINE_RPM;

  // Diagnostics & telemetry
  public gLat = 0;
  public gLong = 0;
  public absActive = false;
  public tcsActive = false;
  public escActive = false;
  public slipAngleFront = 0;
  public slipAngleRear = 0;
  public chassisSlipRad = 0;

  // 10s Rewind ring buffer (Zero-GC)
  private readonly rewindBuf: RewindSnapshot[] = [];
  private rewindHead = 0;
  private rewindCount = 0;
  private rewindAccum = 0;

  private readonly _s: SliceRoadSample = {
    s: 0, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: -1, rx: 1, ry: 0, rz: 0,
    ux: 0, uy: 1, uz: 0, yaw: 0, pitch: 0, bank: 0, curvature: 0,
    width: 10.4, lanes: 2, surface: 'asphalt', tunnel: false, viaduct: false,
    village: false, coastal: false, lake: false, gutter: 0, landmark: 'none',
    biome: 'europe', zoneA: 'glacialBasin', zoneB: 'glacialBasin', zoneBlend: 0,
    zoneName: 'Glacial Valley Basin', sectionName: '',
  };

  constructor() {
    for (let i = 0; i < REWIND_CAPACITY; i++) {
      this.rewindBuf.push({
        x: 0, y: 220, z: 0, yaw: 0, roadS: 24, roadOffset: 0,
        fwdVel: 0, latVel: 0, yawRate: 0, rpm: IDLE_RPM, gear: 1,
        steerState: 0, steerAngle: 0, bodyRoll: 0, bodyPitch: 0,
        wheelSpin: 0, brakeTemp: 80,
      });
    }
  }

  public setSteeringConfig(partial: Partial<SteeringConfig>): void {
    this.steeringConfig = {
      rampTimeS: clamp(partial.rampTimeS ?? this.steeringConfig.rampTimeS, 0.2, 1.2),
      curveExponent: clamp(partial.curveExponent ?? this.steeringConfig.curveExponent, 1.0, 3.0),
      highSpeedAttenuation: clamp(
        partial.highSpeedAttenuation ?? this.steeringConfig.highSpeedAttenuation,
        1.1,
        2.4,
      ),
      slipAngleClamp: partial.slipAngleClamp ?? this.steeringConfig.slipAngleClamp,
    };
  }

  public getSteeringTelemetry(): SteeringTelemetry {
    return {
      steerState: this.steerState,
      curvedInput: this.curvedInput,
      maxLockDeg: this.maxLockDeg,
      centerAngleDeg: this.steerAngle * RAD_TO_DEG,
      frontLeftDeg: this.ackermann.frontLeftYaw * RAD_TO_DEG,
      frontRightDeg: this.ackermann.frontRightYaw * RAD_TO_DEG,
      rearLeftDeg: 0,
      rearRightDeg: 0,
      frontSlipDeg: this.slipAngleFront * RAD_TO_DEG,
      chassisSlipDeg: this.chassisSlipRad * RAD_TO_DEG,
      escActive: this.escActive,
    };
  }

  /** Shifts world XZ coordinates during Floating-Origin rebasing with zero velocity disruption. */
  public shiftWorldOrigin(dx: number, dz: number): void {
    this.x += dx;
    this.z += dz;
    this.prevX += dx;
    this.prevZ += dz;
    for (let i = 0; i < this.rewindCount; i++) {
      const idx = (this.rewindHead - 1 - i + REWIND_CAPACITY) % REWIND_CAPACITY;
      this.rewindBuf[idx].x += dx;
      this.rewindBuf[idx].z += dz;
    }
  }

  public resetToRoad(road: SliceRoadQuery, s = 24, reverseRoute = false): void {
    const r = road.sampleInto(s, this._s);
    this.roadS = r.s;
    this.roadOffset = 0;
    this.x = r.x;
    this.y = r.y;
    this.z = r.z;
    this.yaw = reverseRoute ? wrapAngle(r.yaw + Math.PI) : r.yaw;
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevYaw = this.yaw;
    this.fwdVel = 0;
    this.latVel = 0;
    this.yawRate = 0;
    this.speedKmh = 0;
    this.rpm = IDLE_RPM;
    this.gear = 1;
    this.steerState = 0;
    this.curvedInput = 0;
    this.maxLockDeg = 30.0;
    this.steerAngle = 0;
    this.steerRackVel = 0;
    this.lastFrontFy = 0;
    this.laneAssistWeight = 0;
    this.surfaceGripMult = 1.0;
    this.alphaEff.fill(0);
    this.ackermann = { frontLeftYaw: 0, frontRightYaw: 0, rearLeftYaw: 0, rearRightYaw: 0 };
    this.smoothThrottle = 0;
    this.smoothBrake = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.prevRoll = 0;
    this.prevPitch = 0;
    this.rideHeave = 0;
    this.prevHeave = 0;
    this.heaveVel = 0;
    this.wheelSpin = 0;
    this.drifting = false;
    this.brakeTemp = 80;
    this.wallScrape = false;
    this.gutterHooked = false;
    this.rewinding = false;
    this.wrecked = false;
    this.hoodDamaged = false;
    this.impactActive = false;
    this.impactSpeedKmh = 0;
    this.impactHeavy = false;
    this._latched.active = false;
    this._latched.speedKmh = 0;
    this._latched.heavy = false;
    this._latched.severe = false;
    this._latched.traffic = false;
    this.gLat = 0;
    this.gLong = 0;
    this.absActive = false;
    this.tcsActive = false;
    this.escActive = false;
    this.slipAngleFront = 0;
    this.slipAngleRear = 0;
    this.chassisSlipRad = 0;
    for (let i = 0; i < 4; i++) {
      this.wheelComp[i] = REST_COMP;
      this.wheelCompPrev[i] = REST_COMP;
      this.wheelLoadN[i] = MASS_KG * GRAVITY * 0.25;
    }
    this.rewindHead = 0;
    this.rewindCount = 0;
    this.rewindAccum = 0;
  }

  public writeInterpolatedTransform(alpha: number, out: InterpolatedTransform): InterpolatedTransform {
    const t = clamp(alpha, 0, 1);
    out.x = lerp(this.prevX, this.x, t);
    out.y = lerp(this.prevY, this.y, t);
    out.z = lerp(this.prevZ, this.z, t);
    out.yaw = lerpAngle(this.prevYaw, this.yaw, t);
    out.bodyRoll = lerp(this.prevRoll, this.bodyRoll, t);
    out.bodyPitch = lerp(this.prevPitch, this.bodyPitch, t);
    out.rideHeave = lerp(this.prevHeave, this.rideHeave, t);
    return out;
  }

  private pushRewindSnapshot(): void {
    const snap = this.rewindBuf[this.rewindHead];
    snap.x = this.x; snap.y = this.y; snap.z = this.z; snap.yaw = this.yaw;
    snap.roadS = this.roadS; snap.roadOffset = this.roadOffset;
    snap.fwdVel = this.fwdVel; snap.latVel = this.latVel; snap.yawRate = this.yawRate;
    snap.rpm = this.rpm; snap.gear = this.gear;
    snap.steerState = this.steerState; snap.steerAngle = this.steerAngle;
    snap.bodyRoll = this.bodyRoll; snap.bodyPitch = this.bodyPitch;
    snap.wheelSpin = this.wheelSpin; snap.brakeTemp = this.brakeTemp;
    this.rewindHead = (this.rewindHead + 1) % REWIND_CAPACITY;
    if (this.rewindCount < REWIND_CAPACITY) this.rewindCount++;
  }

  public stepRewind(): boolean {
    if (this.rewindCount <= 1) return false;
    this.rewindHead = (this.rewindHead - 1 + REWIND_CAPACITY) % REWIND_CAPACITY;
    this.rewindCount--;
    const snap = this.rewindBuf[this.rewindHead];
    this.x = snap.x; this.y = snap.y; this.z = snap.z; this.yaw = snap.yaw;
    this.prevX = snap.x; this.prevY = snap.y; this.prevZ = snap.z; this.prevYaw = snap.yaw;
    this.roadS = snap.roadS; this.roadOffset = snap.roadOffset;
    this.fwdVel = snap.fwdVel; this.latVel = snap.latVel; this.yawRate = snap.yawRate;
    this.speedKmh = Math.hypot(snap.fwdVel, snap.latVel) * 3.6;
    this.rpm = snap.rpm; this.gear = snap.gear;
    this.steerState = snap.steerState;
    this.curvedInput = applySteeringCurve(this.steerState, this.steeringConfig.curveExponent);
    this.steerAngle = snap.steerAngle;
    this.ackermann = computeAckermannAngles(this.steerAngle);
    this.bodyRoll = snap.bodyRoll; this.bodyPitch = snap.bodyPitch;
    this.prevRoll = snap.bodyRoll; this.prevPitch = snap.bodyPitch;
    this.wheelSpin = snap.wheelSpin; this.brakeTemp = snap.brakeTemp;
    return true;
  }

  /** Records the strongest impact across multiple 120 Hz substeps without wiping earlier hits. */
  public recordImpact(
    speedKmh: number,
    heavy: boolean,
    severe: boolean,
    traffic: boolean,
    side: number,
    cx: number, cy: number, cz: number,
    nx: number, nz: number,
    deltaV: number,
  ): void {
    if (!this._latched.active || speedKmh >= this._latched.speedKmh) {
      this._latched.active = true;
      this._latched.speedKmh = speedKmh;
      this._latched.heavy = heavy;
      this._latched.severe = severe;
      this._latched.traffic = traffic;
      this._latched.side = side;
      this._latched.contactX = cx;
      this._latched.contactY = cy;
      this._latched.contactZ = cz;
      this._latched.normalX = nx;
      this._latched.normalZ = nz;
      this._latched.deltaV = deltaV;
    }
  }

  /** Consumes and resets the latched peak impact exactly once per render frame (Zero-GC). */
  public consumeLatchedImpact(): LatchedImpact | null {
    if (!this._latched.active) return null;
    const out = this._consumed;
    out.active = true;
    out.speedKmh = this._latched.speedKmh;
    out.heavy = this._latched.heavy;
    out.severe = this._latched.severe;
    out.traffic = this._latched.traffic;
    out.side = this._latched.side;
    out.contactX = this._latched.contactX;
    out.contactY = this._latched.contactY;
    out.contactZ = this._latched.contactZ;
    out.normalX = this._latched.normalX;
    out.normalZ = this._latched.normalZ;
    out.deltaV = this._latched.deltaV;
    this._latched.active = false;
    this._latched.speedKmh = 0;
    this._latched.heavy = false;
    this._latched.severe = false;
    this._latched.traffic = false;
    return out;
  }

  public step(dt: number, input: SliceInput, road: SliceRoadQuery): void {
    // Save previous tick state for frame interpolation
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevYaw = this.yaw;
    this.prevRoll = this.bodyRoll;
    this.prevPitch = this.bodyPitch;
    this.prevHeave = this.rideHeave;

    // Instant Rewind override
    if (input.rewind) {
      this.rewinding = this.stepRewind();
      return;
    }
    this.rewinding = false;

    this.rewindAccum += dt;
    if (this.rewindAccum >= REWIND_INTERVAL) {
      this.rewindAccum = 0;
      this.pushRewindSnapshot();
    }

    this.wallScrape = false;
    this.gutterHooked = false;
    this.impactActive = false;
    this.impactHeavy = false;
    this.impactSpeedKmh = 0;
    const proj = road.projectXZ(this.x, this.z, this.roadS);
    this.roadS = proj.s;
    this.roadOffset = proj.offset;
    const r = road.sampleInto(this.roadS, this._s);
    const halfW = r.width * 0.5;

    // 1. Loosened 2nd-Order Steering Rack ODE + SAT + Optional Basic Lane Assist
    const rampUpRate = 1.0 / Math.max(0.18, this.steeringConfig.rampTimeS);
    this.steerState = stepSteeringFilter(
      this.steerState,
      input.steer,
      dt,
      rampUpRate,
      STEER_RETURN_RATE,
      STEER_REVERSAL_RATE,
    );
    this.curvedInput = applySteeringCurve(this.steerState, this.steeringConfig.curveExponent);

    const speedAbsLong = Math.max(0, Math.abs(this.fwdVel));
    const speedKmhNow = speedAbsLong * 3.6;

    // Basic non-intrusive Lane Assist (fades to 0 over 0.15s the instant player steers A/D!)
    const playerSteering = Math.abs(input.steer) >= 0.05;
    const assistAllowed =
      this.laneAssistEnabled &&
      speedKmhNow > 35 &&
      !input.handbrake &&
      this.gear !== -1 &&
      Math.abs(this.chassisSlipRad) < LANE_ASSIST_SLIP_RAD &&
      !playerSteering;
    const fadeRate = dt / 0.15;
    this.laneAssistWeight = assistAllowed
      ? Math.min(1, this.laneAssistWeight + fadeRate * 0.65)
      : Math.max(0, this.laneAssistWeight - fadeRate);

    let laneAssistSteer = 0;
    if (this.laneAssistWeight > 0.005) {
      const { fx: cfx, fz: cfz } = worldForwardFromYaw(this.yaw);
      const travelSign = (cfx * r.tx + cfz * r.tz) >= 0 ? 1 : -1;
      const routeYawAlong = travelSign >= 0 ? r.yaw : wrapAngle(r.yaw + Math.PI);
      const headingErr = wrapAngle(routeYawAlong - this.yaw);
      // Nearest valid lane center offset for 1 / 2 / 3 / 4-lane roads
      const laneW = r.lanes === 1 ? 0 : (r.width - 1.2) / r.lanes;
      const targetLane =
        r.lanes === 1
          ? 0
          : clamp(
              Math.round((this.roadOffset - 0.5 * laneW) / Math.max(2.6, laneW)) * laneW + 0.5 * laneW,
              -(halfW - 1.8),
              halfW - 1.8,
            );
      const laneErr = targetLane - this.roadOffset;
      // Right-handed signs: negative headingErr => car points LEFT => steer RIGHT (+); negative laneErr while FWD => steer LEFT (-)
      const rawAssist = clamp(-headingErr * 0.36 + laneErr * travelSign * 0.045, -0.14, 0.14);
      laneAssistSteer = rawAssist * this.laneAssistWeight;
    }

    const effectiveInput = clamp(this.curvedInput + laneAssistSteer, -1, 1);
    this.maxLockDeg = maxLockDegForSpeed(speedAbsLong, this.steeringConfig.highSpeedAttenuation);
    let deltaTarget = effectiveInput * (this.maxLockDeg * DEG_TO_RAD);

    // Front Slip-Angle Saturation Clamping (~8° peak grip window, assist ON by default!)
    const omegaRightPrev = -this.yawRate;
    if (this.steeringConfig.slipAngleClamp && speedAbsLong > 4.5 && !input.handbrake) {
      const signFwd = this.fwdVel >= 0 ? 1 : -1;
      const frontVelHeading = Math.atan2(this.latVel + omegaRightPrev * LF, Math.max(speedAbsLong, 2.0));
      const maxDelta = frontVelHeading * signFwd + OPTIMAL_FRONT_SLIP_RAD;
      const minDelta = frontVelHeading * signFwd - OPTIMAL_FRONT_SLIP_RAD;
      deltaTarget = clamp(deltaTarget, minDelta, maxDelta);
    }

    // Loosened 2nd-order mechanical spring-damper ODE (crisp, responsive turn-in with zero twitch)
    const omegaN = lerp(9.4, 5.4, clamp(speedKmhNow / 220, 0, 1));
    // Pneumatic Trail Self-Aligning Torque (SAT) pulls front wheels back toward velocity vector when released
    const satPull = Math.abs(input.steer) < 0.05
      ? -SAT_K_TRAIL * this.lastFrontFy * CASTER_TRAIL_M
      : -SAT_K_TRAIL * this.lastFrontFy * CASTER_TRAIL_M * 0.25;
    const deltaAcc = omegaN * omegaN * (deltaTarget - this.steerAngle) - 2.0 * STEER_DAMPING_ZETA * omegaN * this.steerRackVel + satPull;
    this.steerRackVel += deltaAcc * dt;
    const maxLockRad = this.maxLockDeg * DEG_TO_RAD;
    this.steerAngle = clamp(this.steerAngle + this.steerRackVel * dt, -maxLockRad, maxLockRad);
    if (Math.abs(this.steerAngle) >= maxLockRad && Math.sign(this.steerRackVel) === Math.sign(this.steerAngle)) {
      this.steerRackVel = 0;
    }
    this.ackermann = computeAckermannAngles(this.steerAngle);

    // Smooth pedals
    this.smoothThrottle = damp(this.smoothThrottle, input.throttle, 14, dt);
    this.smoothBrake = damp(this.smoothBrake, input.brake, 16, dt);

    // Real Reverse Gear (R, ratio -3.4, max -58 km/h) when speed <= 2.5 km/h
    let reverse = this.gear === -1;
    let thr = this.smoothThrottle;
    let brk = this.smoothBrake;
    if (input.brake > 0.1 && speedKmhNow <= 2.5 && !reverse) {
      this.gear = -1;
      reverse = true;
    } else if (input.throttle > 0.1 && this.fwdVel > -0.7 && reverse) {
      this.gear = 1;
      reverse = false;
    }
    if (reverse) {
      thr = this.smoothBrake;
      brk = this.smoothThrottle;
    }

    // 2. Longitudinal Forces & 4-Wheel Spring-Damper + Anti-Roll Bar Loads
    const speedRatio = clamp(speedAbsLong / this.topSpeedMs, 0, 1.05);
    const driveAccel = (reverse ? 8.2 : lerp(11.4, 3.6, speedRatio ** 0.78)) * thr * this.powerMult;
    let driveForce = driveAccel * MASS_KG;

    const downforceN = 0.5 * AIR_RHO * DOWNFORCE_K * (this.fwdVel * this.fwdVel);
    const totalNormalN = MASS_KG * GRAVITY + downforceN;
    const muBase = (r.surface === 'cobble' ? MU_COBBLE : MU_DRY_ASPHALT) * this.gripMult * clamp(this.surfaceGripMult, 0.5, 1.1);

    const longFracFront = clamp(LR / SLICE_WHEELBASE - this.gLong * 0.14, 0.30, 0.72);
    const longFracRear = 1 - longFracFront;
    const rollShift = clamp(this.gLat * 0.14, -0.26, 0.26);

    const arbFront = ARB_K * (this.wheelComp[0] - this.wheelComp[1]);
    const arbRear = ARB_K * (this.wheelComp[2] - this.wheelComp[3]);
    const rawLoads = [
      totalNormalN * longFracFront * (0.5 - rollShift) + arbFront * 0.12,
      totalNormalN * longFracFront * (0.5 + rollShift) - arbFront * 0.12,
      totalNormalN * longFracRear * (0.5 - rollShift) + arbRear * 0.12,
      totalNormalN * longFracRear * (0.5 + rollShift) - arbRear * 0.12,
    ];
    for (let i = 0; i < 4; i++) {
      this.wheelCompPrev[i] = this.wheelComp[i];
      const targetComp = clamp(rawLoads[i] / SPRING_K, 0.01, 0.22);
      const springForce = SPRING_K * (targetComp - this.wheelComp[i]);
      const compRate = (this.wheelComp[i] - this.wheelCompPrev[i]) / dt;
      this.wheelComp[i] = clamp(
        this.wheelComp[i] + ((springForce - DAMPER_C * compRate) / (MASS_KG * 0.25)) * dt * dt * 28,
        0.01,
        0.22,
      );
      this.wheelLoadN[i] = Math.max(400, rawLoads[i]);
    }

    const rearMu = input.handbrake ? muBase * HANDBRAKE_REAR_MU_SCALE : muBase;
    const fzRearTotal = this.wheelLoadN[2] + this.wheelLoadN[3];

    // Traction Control System (caps torque spikes unless drifting/handbraking)
    this.tcsActive = false;
    const driveCap = fzRearTotal * rearMu * 1.48;
    if (this.tcsEnabled && Math.abs(driveForce) > driveCap && !input.handbrake) {
      this.tcsActive = true;
      driveForce = Math.sign(driveForce) * lerp(Math.abs(driveForce), driveCap, 0.55);
    }

    // Braking + ABS pulsation
    let brakeForce = brk * MASS_KG * 15.8 * muBase;
    this.absActive = false;
    if (this.absEnabled && brk > 0.78 && speedAbsLong > 5) {
      this.absActive = true;
      brakeForce *= 0.94 + Math.sin(this.wheelSpin * 6) * 0.04;
    }
    if (input.handbrake) {
      brakeForce += MASS_KG * 7.8 * rearMu;
    }

    // Aero drag + realistic rolling resistance + engine braking on lift-off
    const aeroDragN = 0.5 * AIR_RHO * CD_A * this.fwdVel * Math.abs(this.fwdVel);
    const rollingResN = MASS_KG * (0.015 * this.fwdVel);
    const engineBrakeN = thr < 0.08 && speedAbsLong > 2 ? MASS_KG * 0.95 * Math.sign(this.fwdVel) : 0;
    const gradeN = -MASS_KG * GRAVITY * Math.sin(r.pitch) * 0.16;

    const signV = this.fwdVel >= 0 ? 1 : -1;
    let longForceN = (reverse ? -driveForce : driveForce) + gradeN - aeroDragN - rollingResN - engineBrakeN;
    if (speedAbsLong > 0.25) {
      longForceN -= brakeForce * signV;
    } else if (thr < 0.05) {
      this.fwdVel = 0;
      longForceN = 0;
    }

    const ax = longForceN / MASS_KG;
    this.fwdVel = clamp(this.fwdVel + ax * dt, -MAX_REVERSE_MS, this.topSpeedMs);

    // Auto / Manual 6-speed gearbox & RPM curve
    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);
    if (this.manualTransmission && !reverse && this.shiftCooldown <= 0) {
      if (input.shiftUp && this.gear < 6) {
        this.gear++;
        this.shiftCooldown = 0.12;
      } else if (input.shiftDown && this.gear > 1) {
        this.gear--;
        this.shiftCooldown = 0.12;
      }
    }
    const activeG = clamp(Math.abs(this.gear) - 1, 0, GEAR_RATIOS.length - 1);
    const ratio = this.gear === -1 ? 3.5 : GEAR_RATIOS[activeG];
    const drivenRpm = (Math.abs(this.fwdVel) / SLICE_WHEEL_R) * ratio * FINAL_DRIVE * (60 / (Math.PI * 2));
    this.rpm = damp(this.rpm, clamp(Math.max(IDLE_RPM + thr * 950, drivenRpm), IDLE_RPM, this.redlineRpm), 16, dt);

    if (!this.manualTransmission && !reverse && this.shiftCooldown <= 0) {
      if (this.rpm > this.redlineRpm * 0.94 && this.gear < 6) {
        this.gear++;
        this.shiftCooldown = 0.16;
      } else if (this.rpm < this.redlineRpm * 0.45 && this.gear > 1) {
        this.gear--;
        this.shiftCooldown = 0.18;
      }
    }

    // 3. Per-Wheel High-Grip Pacejka Tire Solver, Yaw Angular Damping & ESC
    this.escActive = false;
    const speedDenom = Math.max(Math.abs(this.fwdVel), 2.0);
    const signFwd = this.fwdVel >= 0 ? 1 : -1;
    const omegaRight = -this.yawRate; // positive = turning RIGHT

    if (Math.abs(this.fwdVel) < 3.5) {
      // Pure kinematic Ackermann bicycle steering at low speed (zero sliding/skating)
      const kinOmegaRight = (this.fwdVel / SLICE_WHEELBASE) * Math.tan(this.steerAngle);
      this.yawRate = -kinOmegaRight;
      this.latVel = damp(this.latVel, 0, 26, dt);
      this.slipAngleFront = 0;
      this.slipAngleRear = 0;
      this.chassisSlipRad = 0;
      this.lastFrontFy = 0;
      this.alphaEff.fill(0);
    } else {
      // Per-wheel contact-patch velocity decomposition (FL, FR, RL, RR)
      const wheelSteerRight = [
        -this.ackermann.frontLeftYaw, // Three.js CCW (-) => Right steer (+)
        -this.ackermann.frontRightYaw,
        0, // RL strictly locked 0°
        0, // RR strictly locked 0°
      ];
      let totalLatN = 0;
      let frontFySum = 0;
      let yawTorqueRight = 0;
      const fxPerRearWheel = Math.abs(driveForce) * 0.5;

      for (let i = 0; i < 4; i++) {
        const wx = WHEEL_OFFSETS_X[i];
        const wz = WHEEL_OFFSETS_Z[i]; // -LF (front), +LR (rear)
        const vLongW = this.fwdVel + omegaRight * wx;
        const vLatW = this.latVel - omegaRight * wz;
        const alphaRaw = Math.atan2(vLatW, Math.max(Math.abs(vLongW), 2.0)) - wheelSteerRight[i] * signFwd;
        // First-order tire relaxation length (L_relax = 0.38 m) eliminates instantaneous force spikes
        const relaxStep = clamp((Math.max(Math.abs(vLongW), 4.0) * dt) / TIRE_RELAX_LENGTH_M, 0, 1);
        const alpha = this.alphaEff[i] + (alphaRaw - this.alphaEff[i]) * relaxStep;
        this.alphaEff[i] = alpha;

        if (i === 0) this.slipAngleFront = alpha;
        else if (i === 1 && Math.abs(alpha) > Math.abs(this.slipAngleFront)) this.slipAngleFront = alpha;
        if (i === 2) this.slipAngleRear = alpha;

        const isRear = i >= 2;
        const muWheel = isRear ? rearMu : muBase;
        let fy = pacejkaLateralForce(alpha, this.wheelLoadN[i], muWheel);

        // Friction-circle capacity check on rear driven tires
        if (isRear) {
          const cap = muWheel * this.wheelLoadN[i];
          const combined = Math.hypot(fxPerRearWheel, fy);
          if (combined > cap && combined > 1e-4) {
            fy *= cap / combined;
          }
        } else {
          frontFySum += fy;
        }

        totalLatN += fy;
        yawTorqueRight += fy * -wz;
      }
      this.lastFrontFy = frontFySum;

      // Gentle camber aid from banked road
      totalLatN -= Math.sin(r.bank) * MASS_KG * GRAVITY * 0.2;

      // Speed-scaled opposing yaw angular damping + Aero Directional Stability Torque (tau_aero = -k_aero * v^2 * beta)
      const kYawBase = IZZ * (1.4 + 0.095 * Math.abs(this.fwdVel));
      const kYaw = input.handbrake ? kYawBase * 0.45 : kYawBase;
      yawTorqueRight -= kYaw * omegaRight;
      this.chassisSlipRad = Math.atan2(this.latVel, speedDenom);
      if (this.fwdVel > 4) {
        yawTorqueRight -= AERO_STABILITY_K * this.fwdVel * this.fwdVel * this.chassisSlipRad;
      }
      if (this.escEnabled && !input.handbrake) {
        const desiredOmegaRight = (this.fwdVel / SLICE_WHEELBASE) * Math.tan(this.steerAngle) * 0.94;
        yawTorqueRight -= (omegaRight - desiredOmegaRight) * IZZ * 7.2;

        if (Math.abs(this.chassisSlipRad) > ESC_SLIP_THRESHOLD_RAD) {
          this.escActive = true;
          const excess = Math.abs(this.chassisSlipRad) - ESC_SLIP_THRESHOLD_RAD;
          yawTorqueRight -= Math.sign(omegaRight || this.chassisSlipRad) * IZZ * (3.2 + excess * 12.0);
        }
      }

      // Integrate body-frame lateral velocity & yaw rate
      const ay = totalLatN / MASS_KG;
      this.latVel += (ay - omegaRight * this.fwdVel) * dt;
      const nextOmegaRight = omegaRight + (yawTorqueRight / IZZ) * dt;
      this.yawRate = -clamp(nextOmegaRight, -2.2, 2.2);

      // Extra rails-clean lateral settling when handbrake is released (zero ice-sliding!)
      if (!input.handbrake) {
        this.latVel = damp(this.latVel, 0, r.surface === 'cobble' ? 8.0 : 12.0, dt);
      } else {
        this.latVel = clamp(this.latVel, -18, 18);
      }
    }

    // Integrate world position in canonical -Z forward basis
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt);
    const { fx, fz } = worldForwardFromYaw(this.yaw);
    const { rx, rz } = worldRightFromYaw(this.yaw);

    this.x += (fx * this.fwdVel + rx * this.latVel) * dt;
    this.z += (fz * this.fwdVel + rz * this.latVel) * dt;

    // Smooth vertical road-plane following + cobble suspension chatter + Japan gutter drop
    const inGutter =
      r.gutter !== 0 &&
      Math.abs(this.roadOffset - r.gutter * (halfW - 0.52)) < 0.72;
    this.gutterHooked = inGutter;
    if (inGutter && speedAbsLong > 6) {
      // Initial D functional inside drainage gutter: subtle 0.18m recessed channel containment force!
      const gutterTarget = r.gutter * (halfW - 0.52);
      const err = gutterTarget - this.roadOffset;
      this.latVel += err * 3.8 * dt;
    }
    const bumpTarget =
      r.surface === 'cobble'
        ? Math.sin(this.roadS * 5.2) * 0.018
        : inGutter
          ? -0.09
          : 0;
    this.heaveVel += ((bumpTarget - this.rideHeave) * 110 - this.heaveVel * 16) * dt;
    this.rideHeave += this.heaveVel * dt;
    this.y = damp(this.y, r.y + Math.sin(r.bank) * this.roadOffset * 0.5, 22, dt);

    // 4. Continuous Tangential Wall Resolution:
    //    v_out = v_in - (1 + e) * dot(v_in, n) * n  (e = 0.08, 12% tangential scrub on impact, +0.05m margin)
    const pAfter = road.projectXZ(this.x, this.z, this.roadS);
    this.roadS = pAfter.s;
    this.roadOffset = pAfter.offset;
    const nr = road.sampleInto(this.roadS, this._s);
    const nearestTangentYaw = (fx * nr.tx + fz * nr.tz) >= 0 ? nr.yaw : wrapAngle(nr.yaw + Math.PI);
    const headingMisalign = Math.abs(Math.sin(wrapAngle(this.yaw - nr.yaw)));
    const wallLimit = Math.max(1.2, halfW - (1.05 + headingMisalign * 0.9));

    if (Math.abs(this.roadOffset) > wallLimit) {
      const side = Math.sign(this.roadOffset);
      // Inward wall normal n pointing toward road centerline
      const nx = -side * nr.rx;
      const nz = -side * nr.rz;

      // Push chassis cleanly out along n by penetration depth + 0.05m margin
      const clampedOffset = side * (wallLimit - WALL_MARGIN_M);
      this.x = nr.x + nr.rx * clampedOffset;
      this.z = nr.z + nr.rz * clampedOffset;
      this.roadOffset = clampedOffset;

      // Convert velocity to world XZ and apply exact restitution formula
      const vxIn = fx * this.fwdVel + rx * this.latVel;
      const vzIn = fz * this.fwdVel + rz * this.latVel;
      const vn = vxIn * nx + vzIn * nz;
      const vImpactKmh = Math.abs(Math.min(0, vn)) * 3.6;

      let vxOut = vxIn;
      let vzOut = vzIn;

      if (!this.crashPhysicsEnabled) {
        // Forgiving No-Crash Chill lane-cushion deflection (aligns to nearest travel direction, NEVER snaps reversed cars!)
        if (vn < 0) {
          vxOut = vxIn - 1.05 * vn * nx;
          vzOut = vzIn - 1.05 * vn * nz;
        }
        this.yaw = lerpAngle(this.yaw, nearestTangentYaw, Math.min(1, 14 * dt));
        const { fx: nfx, fz: nfz } = worldForwardFromYaw(this.yaw);
        const { rx: nrx, rz: nrz } = worldRightFromYaw(this.yaw);
        this.fwdVel = vxOut * nfx + vzOut * nfz;
        this.latVel = (vxOut * nrx + vzOut * nrz) * 0.5;
        this.yawRate *= 0.35;
      } else {
        const isHeavy = vImpactKmh >= 45;
        const e = isHeavy ? 0.28 : WALL_RESTITUTION;
        if (vn < 0) {
          vxOut = vxIn - (1 + e) * vn * nx;
          vzOut = vzIn - (1 + e) * vn * nz;
          const scrub = isHeavy ? 0.72 : vn < -0.6 ? WALL_IMPACT_TANGENT_SCRUB : Math.max(0.95, 1 - 0.18 * dt);
          const vtDot = vxOut * nr.tx + vzOut * nr.tz;
          vxOut -= nr.tx * vtDot * (1 - scrub);
          vzOut -= nr.tz * vtDot * (1 - scrub);
        } else {
          vxOut *= Math.max(0.96, 1 - 0.16 * dt);
          vzOut *= Math.max(0.96, 1 - 0.16 * dt);
        }

        if (isHeavy) {
          // Heavy crash rebound + angular yaw spinout torque
          this.yawRate += side * (1.2 + Math.min(2.4, vImpactKmh / 48));
          this.hoodDamaged = true;
          if (vImpactKmh >= 110) {
            this.wrecked = true;
            vxOut *= 0.38;
            vzOut *= 0.38;
          }
        } else {
          this.yaw = lerpAngle(this.yaw, nearestTangentYaw, Math.min(1, 12 * dt));
          this.yawRate *= 0.45;
        }

        const { fx: nfx, fz: nfz } = worldForwardFromYaw(this.yaw);
        const { rx: nrx, rz: nrz } = worldRightFromYaw(this.yaw);
        this.fwdVel = vxOut * nfx + vzOut * nfz;
        this.latVel = vxOut * nrx + vzOut * nrz;
        this.wallScrape = true;
        this.impactActive = true;
        this.impactHeavy = isHeavy;
        this.impactSpeedKmh = vImpactKmh;
        this.impactNormalX = nx;
        this.impactNormalZ = nz;
        this.impactContactX = this.x - nx * 0.92;
        this.impactContactY = this.y + 0.52;
        this.impactContactZ = this.z - nz * 0.92;
        this.recordImpact(
          vImpactKmh,
          isHeavy,
          vImpactKmh >= 110,
          false,
          side,
          this.impactContactX, this.impactContactY, this.impactContactZ,
          nx, nz,
          Math.max(0.5, vImpactKmh / 3.6),
        );
      }
    }

    const speedMs = Math.hypot(this.fwdVel, this.latVel);
    this.speedKmh = speedMs * 3.6;
    if (this.speedKmh > this.topSpeedKmh) this.topSpeedKmh = this.speedKmh;
    this.wheelSpin += (this.fwdVel / SLICE_WHEEL_R) * dt;

    // Drift detection
    const slipAbs = speedAbsLong > 8 ? Math.abs(this.chassisSlipRad) : 0;
    this.drifting = this.speedKmh > 35 && (input.handbrake || slipAbs > 0.18);

    // Body attitude (dive under braking, squat under launch, roll in corners)
    const gLatNow = clamp((-this.yawRate * this.fwdVel) / GRAVITY, -2.0, 2.0);
    const gLongNow = clamp(ax / GRAVITY, -1.6, 1.4);
    this.gLat = damp(this.gLat, gLatNow, 12, dt);
    this.gLong = damp(this.gLong, gLongNow, 12, dt);
    this.bodyRoll = damp(this.bodyRoll, clamp(this.gLat * 0.044, -0.075, 0.075), 10, dt);
    this.bodyPitch = damp(this.bodyPitch, clamp(this.gLong * 0.032, -0.055, 0.055), 11, dt);

    // Brake rotor thermal model
    const heat = brk * speedMs * 18;
    const cool = (this.brakeTemp - 75) * (0.09 + speedMs * 0.008);
    this.brakeTemp = clamp(this.brakeTemp + (heat - cool) * dt, 75, 920);
  }
}
