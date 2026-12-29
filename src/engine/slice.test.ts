import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SlicePhysics,
  STEER_RETURN_RATE,
  STEER_REVERSAL_RATE,
  applySteeringCurve,
  computeAckermannAngles,
  maxLockDegForSpeed,
  pacejkaLateralForce,
  stepSteeringFilter,
  worldForwardFromYaw,
  worldRightFromYaw,
} from './slicePhysics';
import type { SliceRoadQuery, SliceRoadSample } from './sliceTypes';

function createTestRoad(width = 9.36, length = 24000): SliceRoadQuery {
  return {
    routeLengthM: length,
    isInfinite: false,
    sampleInto(s: number, out: SliceRoadSample): SliceRoadSample {
      out.s = Math.max(0, Math.min(length, s));
      out.x = 0; out.y = 0; out.z = -out.s;
      out.tx = 0; out.ty = 0; out.tz = -1;
      out.rx = 1; out.ry = 0; out.rz = 0;
      out.ux = 0; out.uy = 1; out.uz = 0;
      out.yaw = 0; out.pitch = 0; out.bank = 0; out.curvature = 0;
      out.width = width; out.lanes = 2; out.surface = 'asphalt';
      out.tunnel = false; out.viaduct = false; out.village = false;
      out.coastal = false; out.lake = false; out.gutter = 0;
      out.landmark = 'none'; out.biome = 'europe';
      out.zoneA = 'alpineCrag'; out.zoneB = 'alpineCrag'; out.zoneBlend = 0;
      out.zoneName = 'Test'; out.sectionName = 'Test';
      return out;
    },
    projectXZ(x: number, z: number): { s: number; offset: number } {
      return { s: Math.max(0, Math.min(length, -z)), offset: x };
    },
  };
}

test('Canonical -Z forward basis matches Three.js right-handed rotation.y', () => {
  const f0 = worldForwardFromYaw(0);
  assert.ok(Math.abs(f0.fx) < 1e-6 && Math.abs(f0.fz + 1) < 1e-6);
  const fLeft = worldForwardFromYaw(Math.PI / 2);
  assert.ok(Math.abs(fLeft.fx + 1) < 1e-6);
  const r0 = worldRightFromYaw(0);
  assert.ok(Math.abs(r0.rx - 1) < 1e-6 && Math.abs(r0.rz) < 1e-6);
});

test('Ackermann steering turns inner front wheel sharper and locks rear wheels at strictly 0°', () => {
  const right = computeAckermannAngles(0.28);
  assert.ok(right.frontRightYaw < right.frontLeftYaw);
  assert.equal(right.rearLeftYaw, 0);
  assert.equal(right.rearRightYaw, 0);
  const left = computeAckermannAngles(-0.28);
  assert.ok(left.frontLeftYaw > left.frontRightYaw);
  assert.equal(left.rearLeftYaw, 0);
  assert.equal(left.rearRightYaw, 0);
});

test('Speed-attenuated steering lock follows 32 / (1 + (v/18.0)^1.55) clamped to [3.2°, 32°]', () => {
  assert.ok(Math.abs(maxLockDegForSpeed(0) - 32.0) < 0.05);
  assert.ok(maxLockDegForSpeed(25) < maxLockDegForSpeed(10));
  assert.ok(Math.abs(maxLockDegForSpeed(140) - 3.2) < 0.05);
});

test('Reverse gear engages cleanly at low speed and wall slides preserve reverse heading', () => {
  const phys = new SlicePhysics();
  const road = createTestRoad();
  // Spawn facing opposite route direction (REVERSE uphill)
  phys.resetToRoad(road, 200, true);
  assert.ok(Math.abs(Math.abs(phys.yaw) - Math.PI) < 0.05);
  // Hold S / brake from rest -> engages Gear R
  for (let i = 0; i < 60; i++) phys.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false }, road);
  assert.equal(phys.gear, -1);
  assert.ok(phys.fwdVel < -1.0);
  // Drive forward in reverse direction, brush side wall -> MUST NOT snap back to forward yaw = 0!
  phys.resetToRoad(road, 200, true);
  phys.roadOffset = 4.5;
  phys.x = 4.5;
  phys.fwdVel = 18;
  phys.step(1 / 120, { throttle: 0.5, brake: 0, steer: 0, handbrake: false }, road);
  assert.ok(Math.abs(Math.abs(phys.yaw) - Math.PI) < 0.35, `Expected reverse yaw near PI, got ${phys.yaw}`);
});

test('Non-linear asymmetric steering filter ramps slowly, returns rapidly, and curves micro-taps', () => {
  let s = 0;
  for (let i = 0; i < 12; i++) s = stepSteeringFilter(s, 1, 1 / 120, 1.9, STEER_RETURN_RATE, STEER_REVERSAL_RATE);
  assert.ok(s > 0.15 && s < 0.25);
  assert.ok(Math.abs(applySteeringCurve(s, 1.9)) < Math.abs(s));
  const afterReturn = stepSteeringFilter(0.5, 0, 1 / 10, 1.9, STEER_RETURN_RATE, STEER_REVERSAL_RATE);
  assert.equal(afterReturn, 0);
});

test('Pacejka lateral solver provides high dry grip', () => {
  const fz = 3530;
  const fy = pacejkaLateralForce(0.12, fz, 1.25);
  assert.ok(fy < -2000);
});

test('Latched peak impact survives multi-substep execution until consumed', () => {
  const phys = new SlicePhysics();
  const road = createTestRoad();
  phys.resetToRoad(road, 100);
  phys.crashPhysicsEnabled = true;

  // Substep 1: heavy wall impact
  phys.recordImpact(72, true, false, false, 1, 4, 0.5, -100, -1, 0, 20);
  // Substep 2: normal driving tick (MUST NOT erase latched impact!)
  phys.step(1 / 120, { throttle: 0.5, brake: 0, steer: 0, handbrake: false }, road);
  // Substep 3: smaller glancing scrape (peak 72 km/h MUST remain latched!)
  phys.recordImpact(25, false, false, false, 1, 4, 0.5, -101, -1, 0, 7);

  const hit = phys.consumeLatchedImpact();
  assert.ok(hit && hit.active);
  assert.equal(hit.speedKmh, 72);
  assert.equal(hit.heavy, true);
  // Consumed once -> second read is null
  assert.equal(phys.consumeLatchedImpact(), null);
});

test('120 Hz physics accelerates crisply, slides cleanly, and rewinds', () => {
  const phys = new SlicePhysics();
  const road = createTestRoad();
  phys.resetToRoad(road, 50);
  let tTo100 = 0;
  for (let i = 0; i < 120 * 10; i++) {
    phys.step(1 / 120, { throttle: 1, brake: 0, steer: 0, handbrake: false }, road);
    if (tTo100 === 0 && phys.speedKmh >= 100) tTo100 = i / 120;
  }
  assert.ok(tTo100 > 1.5 && tTo100 < 6.0, `Expected crisp 0-100, got ${tTo100}s`);
  const beforeS = phys.roadS;
  for (let i = 0; i < 60; i++) phys.step(1 / 120, { throttle: 0, brake: 0, steer: 0, handbrake: false, rewind: true }, road);
  assert.ok(phys.roadS < beforeS);
});
