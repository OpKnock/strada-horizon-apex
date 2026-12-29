import type {
  CarCustomization,
  CarSpec,
  GraphicsTier,
  SurfaceType,
} from './types';

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

export function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/** Deterministic Mulberry32 PRNG */
export function createRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fast deterministic hash for terrain/props (zero allocation) */
export function hash2D(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

export function fbm2D(x: number, y: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, y * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

/** Pacejka Magic Formula simplified for tactile real-time browser sim */
export function pacejkaForce(
  slip: number,
  B: number,
  C: number,
  D: number,
  E: number,
): number {
  const bx = B * slip;
  return D * Math.sin(C * Math.atan(bx - E * (bx - Math.atan(bx))));
}

/** Dynamic tire temperature grip multiplier (optimal window 75-105°C) */
export function tireTempGripFactor(tempC: number): number {
  if (tempC < 75) {
    return lerp(0.84, 1.0, clamp((tempC - 20) / 55, 0, 1));
  }
  if (tempC <= 105) {
    return 1.03;
  }
  return lerp(1.03, 0.85, clamp((tempC - 105) / 55, 0, 1));
}

export function surfaceFriction(surface: SurfaceType, wetness: number): number {
  switch (surface) {
    case 'gutter':
      return 1.18; // Initial D gutter-hook bonus!
    case 'cobble':
      return lerp(0.84, 0.66, wetness);
    case 'puddle':
      return 0.56;
    case 'sand':
      return 0.62;
    case 'wet':
      return lerp(0.86, 0.72, wetness);
    case 'asphalt':
    default:
      return lerp(1.0, 0.78, wetness * 0.7);
  }
}

export interface ComputedCarStats {
  powerHp: number;
  torqueNm: number;
  weightKg: number;
  grip: number;
  aero: number;
  braking: number;
  finalDrive: number;
  topSpeedKmh: number;
  rating: number;
}

/** Compute effective vehicle performance from base spec + garage upgrades/tuning */
export function computeCarStats(
  spec: CarSpec,
  custom: CarCustomization,
): ComputedCarStats {
  let powerMult = 1.0;
  let torqueMult = 1.0;
  if (custom.aspiration === 'turbo' && spec.defaultAspiration !== 'turbo') {
    powerMult *= 1.24;
    torqueMult *= 1.3;
  } else if (custom.aspiration === 'supercharger') {
    powerMult *= spec.defaultAspiration === 'turbo' ? 1.04 : 1.18;
    torqueMult *= spec.defaultAspiration === 'turbo' ? 1.12 : 1.26;
  }
  if (custom.exhaust === 'sport') {
    powerMult *= 1.04;
    torqueMult *= 1.03;
  } else if (custom.exhaust === 'titanium') {
    powerMult *= 1.08;
    torqueMult *= 1.06;
  }

  const weightKg = Math.round(spec.baseWeightKg * (1 - custom.weightReduction * 0.045));
  const tireBonus =
    custom.tires === 'race' ? 1.16 : custom.tires === 'semislick' ? 1.08 : 1.0;
  const camberBonus = 1 + clamp(-custom.camber, 0, 4.5) * 0.015;
  const bodykitAero =
    custom.bodykit === 'widebody'
      ? 1.14
      : custom.bodykit === 'gt'
        ? 1.18
        : custom.bodykit === 'street'
          ? 1.05
          : 1.0;
  const wingAero = custom.wingEnabled ? 1.14 : 0.88;
  const aero = spec.aeroDownforceBase * bodykitAero * wingAero * custom.aeroDownforce;
  const grip = spec.gripBase * tireBonus * camberBonus;
  const braking = custom.carbonBrakes ? 1.18 : 1.0;
  const finalDrive = spec.finalDrive * custom.finalDriveScale;
  const powerHp = Math.round(spec.basePowerHp * powerMult);
  const torqueNm = Math.round(spec.baseTorqueNm * torqueMult);
  const topSpeedKmh = Math.round(
    spec.topSpeedKmh *
      Math.pow(powerMult, 0.28) *
      (1 / clamp(custom.finalDriveScale, 0.82, 1.22)) ** 0.35 *
      (custom.aeroDownforce > 1.2 ? 0.96 : 1.0),
  );
  const pwr = powerHp / (weightKg / 1000);
  const rating = Math.round(
    clamp(pwr * 0.92 + grip * 140 + aero * 55 + braking * 45, 350, 999),
  );

  return {
    powerHp,
    torqueNm,
    weightKg,
    grip,
    aero,
    braking,
    finalDrive,
    topSpeedKmh,
    rating,
  };
}

/** Auto-detect optimal graphics tier from WebGL capabilities and hardware signals */
export function classifyGraphicsTier(info: {
  rendererString: string;
  cores: number;
  memoryGb: number;
  isTouch: boolean;
  probeMs: number;
}): { tier: GraphicsTier; isSoftwareGl: boolean } {
  const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
    info.rendererString,
  );
  if (isSoftwareGl) {
    return { tier: 'performance', isSoftwareGl: true };
  }
  if (info.isTouch && (info.memoryGb <= 4 || info.cores <= 6)) {
    return { tier: 'potato', isSoftwareGl: false };
  }
  if (info.isTouch || info.probeMs > 18 || info.memoryGb <= 4) {
    return { tier: 'performance', isSoftwareGl: false };
  }
  if (
    /RTX|RX 6|RX 7|RX 8|Apple M2|Apple M3|Apple M4|4090|4080|4070|3090|3080|3070/i.test(
      info.rendererString,
    ) &&
    info.probeMs < 5
  ) {
    return { tier: info.cores >= 12 ? 'apex' : 'ultra', isSoftwareGl: false };
  }
  if (/Intel.*(UHD|HD|Iris)|Vega|Radeon\(TM\) Graphics/i.test(info.rendererString)) {
    return { tier: 'performance', isSoftwareGl: false };
  }
  if (info.probeMs < 8 && info.cores >= 8) {
    return { tier: 'ultra', isSoftwareGl: false };
  }
  return { tier: 'high', isSoftwareGl: false };
}

/** Closed-loop Dynamic Resolution Scale update step */
export function stepDrsScale(
  currentScale: number,
  avgFrameMs: number,
  targetBudgetMs = 16.6,
): number {
  if (avgFrameMs > targetBudgetMs * 1.22) {
    return clamp(currentScale - 0.05, 0.55, 1.0);
  }
  if (avgFrameMs < targetBudgetMs * 0.88) {
    return clamp(currentScale + 0.025, 0.55, 1.0);
  }
  return currentScale;
}

/** Skill chain multiplier calculation (x1.0 up to x5.0, or x10.0 in Skill Frenzy) */
export function computeSkillMultiplier(activePoints: number, frenzy: boolean): number {
  const base = clamp(1 + Math.floor(activePoints / 1200) * 0.5, 1.0, 5.0);
  return frenzy ? base * 2 : base;
}

/** Calculate medal for Checkpoint Rush / Time Trial */
export function computeMedal(
  victory: boolean,
  elapsedS: number,
  routeLengthM: number,
): 'Gold' | 'Silver' | 'Bronze' | 'Complete' {
  if (!victory) return 'Complete';
  const avgKmh = routeLengthM / Math.max(1, elapsedS) * 3.6;
  if (avgKmh >= 155) return 'Gold';
  if (avgKmh >= 125) return 'Silver';
  return 'Bronze';
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const tenths = Math.floor((s - Math.floor(s)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(tenths).padStart(2, '0')}`;
}
