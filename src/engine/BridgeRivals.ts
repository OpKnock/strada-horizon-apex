import type * as THREE from 'three';
import type { SlicePhysics } from './slicePhysics';
import type { SliceGameMode } from './sliceTypes';

export interface AiRivalState {
  id: number;
  variant: number;
  grid: number;
  d: number;
  l: number;
  targetLane: number;
  speed: number;
  baseSpeed: number;
  sign: number;
  tint: string;
  active: boolean;
  finished: boolean;
  yaw: number;
  steer: number;
  pitch: number;
  roll: number;
  brake: number;
  sideVel: number;
  travel: number;
  rot?: number;
  wrecked?: boolean;
}

const AI_RIVAL_COLORS = ['#dc2626', '#2563eb', '#eab308', '#10b981', '#f8fafc'];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Manages AI Race / Touge Duel rivals and 120 Hz substep vehicle-to-vehicle collision resolution.
 * Adapts lane boundaries automatically to variable 1 / 2 / 3 / 4-lane roads.
 */
export class BridgeRivals {
  public rivals: AiRivalState[] = [];
  public position = 1;
  public totalCars = 1;
  public gapMeters = 0;

  public spawnForMode(mode: SliceGameMode, baseD: number): void {
    this.rivals = [];
    if (mode === 'roadRace') {
      for (let i = 0; i < 5; i++) {
        this.rivals.push({
          id: i % 3, variant: i % 3, grid: i + 1,
          d: baseD + 16 + i * 18, l: i % 2 === 0 ? -1.85 : 1.85,
          targetLane: i % 2 === 0 ? -1.85 : 1.85,
          speed: 24 + i * 2.2, baseSpeed: 38 + i * 4.5,
          sign: 1, tint: AI_RIVAL_COLORS[i], active: true, finished: false,
          yaw: 0, steer: 0, pitch: 0, roll: 0, brake: 0, sideVel: 0, travel: 0,
        });
      }
      this.totalCars = 6;
    } else if (mode === 'tougeDuel') {
      this.rivals.push({
        id: 1, variant: 1, grid: 1,
        d: baseD + 22, l: -1.65, targetLane: -1.65,
        speed: 32, baseSpeed: 48,
        sign: 1, tint: '#f8fafc', active: true, finished: false,
        yaw: 0, steer: 0, pitch: 0, roll: 0, brake: 0, sideVel: 0, travel: 0,
      });
      this.totalCars = 2;
    } else {
      this.totalCars = 1;
    }
    this.position = 1;
    this.gapMeters = 0;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public step(dt: number, mode: SliceGameMode, playerD: number, route: any): void {
    if (!this.rivals.length || !route) return;
    const len = route.LENGTH ?? 24000;
    let ahead = 0;
    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      const hw = typeof route.roadHalfWidthAt === 'function' ? route.roadHalfWidthAt(r.d) : 4.25;
      const laneMax = Math.max(0.8, hw - 1.15);
      const curveVal = Math.abs(route.curve?.(r.d + 25) ?? 0);
      const cornerCap = curveVal > 0.002 ? Math.max(18, Math.sqrt(11.5 / curveVal)) : 74;
      const gap = r.d - playerD;
      const rubber = mode === 'tougeDuel'
        ? clamp(-gap * 0.14, -8, 10)
        : clamp(-gap * 0.05, -5, 6);
      const targetV = Math.min(cornerCap, Math.max(16, r.baseSpeed + rubber));
      r.brake = targetV < r.speed - 2 ? 0.85 : 0;
      r.speed += (targetV - r.speed) * Math.min(1, dt * 1.6);
      r.d = Math.min(len, r.d + r.speed * dt);
      r.travel += r.speed * dt;
      r.l = clamp(r.l + r.sideVel * dt, -laneMax, laneMax);
      r.sideVel *= Math.exp(-dt * 4.5);
      r.yaw *= Math.exp(-dt * 4.0);
      const laneBias = Math.min(laneMax * 0.65, 2.2);
      r.targetLane = curveVal > 0.004
        ? Math.sign(route.curve?.(r.d + 20) ?? 1) * Math.min(laneMax * 0.55, 1.55)
        : (i % 2 === 0 ? -laneBias : laneBias);
      r.l += (r.targetLane - r.l) * Math.min(1, dt * 1.1);
      r.steer = clamp((route.curve?.(r.d + 8) ?? 0) * 18, -0.4, 0.4);
      if (r.d > playerD) ahead++;
    }
    this.position = ahead + 1;
    if (mode === 'tougeDuel' && this.rivals[0]) {
      this.gapMeters = Math.round(playerD - this.rivals[0].d);
    } else if (this.rivals.length > 0) {
      let leadD = playerD;
      for (let i = 0; i < this.rivals.length; i++) if (this.rivals[i].d > leadD) leadD = this.rivals[i].d;
      this.gapMeters = Math.round(playerD - leadD);
    }
  }

  /**
   * Oriented capsule/OBB vehicle-to-vehicle collision executed INSIDE the 120 Hz substep loop.
   */
  public resolveCollisions(
    hzPhysics: SlicePhysics,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ogDrive: any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ogRoute: any,
    crashPhysicsEnabled: boolean,
    tmpPos: THREE.Vector3,
  ): void {
    const list = ogDrive?.nearby;
    if (!list || !ogRoute) return;
    const pd = hzPhysics.roadS;
    const pl = hzPhysics.roadOffset;
    const pSpeed = hzPhysics.fwdVel;
    const hw = typeof ogRoute.roadHalfWidthAt === 'function' ? ogRoute.roadHalfWidthAt(pd) : 4.25;
    const laneLim = Math.max(1.2, hw - 0.85);

    for (let i = 0; i < list.length; i++) {
      const other = list[i];
      if (!other || !other.active) continue;
      const dd = (other.d ?? 0) - pd;
      const dl = (other.l ?? 0) - pl;
      if (Math.abs(dd) > 4.2 || Math.abs(dl) > 1.98) continue;
      if (!crashPhysicsEnabled) continue;

      const otherSign = other.sign ?? 1;
      const otherFwd = otherSign * (other.speed ?? 0);
      const relLong = pSpeed - otherFwd;
      const relLat = hzPhysics.latVel - (other.sideVel ?? 0);
      const nx = Math.abs(dd) > Math.abs(dl) * 2.1 ? -Math.sign(dd || 1) : 0;
      const nl = nx === 0 ? -Math.sign(dl || 1) : 0;
      const closingMs = Math.max(0, relLong * -nx + relLat * -nl);
      const relKmh = Math.max(closingMs, Math.hypot(relLong, relLat) * 0.45) * 3.6;

      if (nl !== 0) {
        const push = (1.98 - Math.abs(dl)) * 0.55;
        hzPhysics.roadOffset += nl * push;
        other.l = clamp((other.l ?? 0) - nl * push * 1.15, -laneLim, laneLim);
        other.sideVel = (other.sideVel ?? 0) - nl * clamp(relKmh * 0.14, 2.2, 8.5);
        other.yaw = (other.yaw ?? 0) + nl * clamp(relKmh * 0.008, 0.12, 0.55);
        hzPhysics.latVel += nl * clamp(relKmh * 0.09, 1.5, 5.2);
        hzPhysics.yawRate -= nl * clamp(relKmh * 0.015, 0.25, 1.1);
      } else {
        const push = (4.2 - Math.abs(dd)) * 0.52;
        hzPhysics.roadS += nx * push * 0.5;
        other.d = clamp((other.d ?? 0) - nx * push * 0.9, 0, ogRoute.LENGTH ?? 24000);
        other.speed = Math.max(0, (other.speed ?? 0) - nx * otherSign * relKmh * 0.18);
        hzPhysics.fwdVel *= relKmh > 65 ? 0.52 : 0.78;
      }

      if (relKmh >= 45) hzPhysics.hoodDamaged = true;
      if (relKmh >= 110) hzPhysics.wrecked = true;

      ogRoute.roadPoint(pd + dd * 0.5, pl + dl * 0.5, 0.55, tmpPos);
      const hdg = ogRoute.heading(pd);
      hzPhysics.recordImpact(
        Math.max(24, relKmh),
        relKmh >= 45,
        relKmh >= 110,
        true,
        Math.sign(dl || 1),
        tmpPos.x, tmpPos.y, tmpPos.z,
        nl * Math.cos(hdg) + nx * Math.sin(hdg),
        nl * Math.sin(hdg) - nx * Math.cos(hdg),
        Math.max(2.0, relKmh / 3.6),
      );
    }
  }
}
