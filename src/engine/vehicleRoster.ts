import { CAR_ORDER, CAR_SPECS } from './catalog';
import type { EngineArchId } from './sliceTypes';
import type { CarId } from './types';

export type RosterCarId = CarId;

export interface RosterVehicleSpec {
  id: RosterCarId;
  name: string;
  brand: string;
  inspiredBy: string;
  layout: string;
  drivetrain: 'RWD' | 'AWD';
  engineLabel: string;
  engineArch: EngineArchId;
  powerHp: number;
  weightKg: number;
  redlineRpm: number;
  topSpeedKmh: number;
  accelMult: number;
  gripMult: number;
  defaultColor: string;
  hasPopups: boolean;
  defaultWing: boolean;
  /** Exact 3 real Blender shells in public/models/{0,1,2}.car */
  ogModelSlot: 0 | 1 | 2;
  /** True for the 3 secondary variants receiving distinct carbon aero hardware & stance */
  isAeroVariant: boolean;
  /** Visual hardware profile ensuring zero pure color swaps across all 6 cars */
  aeroProfile: {
    wingHeight: number;
    wingWidth: number;
    splitterDepth: number;
    diffuserFins: number;
    rideDrop: number;
    trackStance: number;
    drlTintHex: string;
    defaultRimColor: 0 | 1 | 2 | 3;
    defaultFinish: 0 | 1 | 2;
  };
}

function mapSoundToArch(s: string): EngineArchId {
  if (s === 'flat6') return 'flat6';
  if (s === 'i6t') return 'i6';
  if (s === 'v10') return 'v10';
  if (s === 'rotary') return 'rotary';
  return 'v8';
}

// Explicit 3-shell pairing mandated by Pass A:
//  0.car -> Valdosta 9R GT (primary) & Stuttgart GT-Black (secondary GT Track aero)
//  1.car -> Santoro V10 Stradale (primary) & Marchetti F88 Competizione (secondary Competizione aero)
//  2.car -> Aoyama Apex-7 Spirit (primary) & Kuroda R-GT V-Spec (secondary V-Spec touring aero)
const SHELL_MAP: Record<RosterCarId, { slot: 0 | 1 | 2; secondary: boolean }> = {
  valdosta: { slot: 0, secondary: false },
  stuttgart: { slot: 0, secondary: true },
  santoro: { slot: 1, secondary: false },
  marchetti: { slot: 1, secondary: true },
  aoyama: { slot: 2, secondary: false },
  kuroda: { slot: 2, secondary: true },
};

const AERO_PROFILES: Record<RosterCarId, RosterVehicleSpec['aeroProfile']> = {
  valdosta: {
    wingHeight: 0.24, wingWidth: 1.56, splitterDepth: 0.14, diffuserFins: 4,
    rideDrop: 0.0, trackStance: 1.0, drlTintHex: '#fff4d6', defaultRimColor: 2, defaultFinish: 1,
  },
  stuttgart: {
    wingHeight: 0.34, wingWidth: 1.76, splitterDepth: 0.24, diffuserFins: 6,
    rideDrop: -0.022, trackStance: 1.03, drlTintHex: '#ffcf86', defaultRimColor: 3, defaultFinish: 2,
  },
  santoro: {
    wingHeight: 0.22, wingWidth: 1.62, splitterDepth: 0.16, diffuserFins: 4,
    rideDrop: -0.01, trackStance: 1.0, drlTintHex: '#ffffff', defaultRimColor: 1, defaultFinish: 0,
  },
  marchetti: {
    wingHeight: 0.31, wingWidth: 1.74, splitterDepth: 0.26, diffuserFins: 6,
    rideDrop: -0.026, trackStance: 1.04, drlTintHex: '#ff8a5b', defaultRimColor: 2, defaultFinish: 1,
  },
  aoyama: {
    wingHeight: 0.20, wingWidth: 1.46, splitterDepth: 0.12, diffuserFins: 3,
    rideDrop: 0.0, trackStance: 1.0, drlTintHex: '#ffe3a8', defaultRimColor: 1, defaultFinish: 0,
  },
  kuroda: {
    wingHeight: 0.32, wingWidth: 1.64, splitterDepth: 0.22, diffuserFins: 5,
    rideDrop: -0.02, trackStance: 1.04, drlTintHex: '#7cc8ff', defaultRimColor: 2, defaultFinish: 2,
  },
};

export const VEHICLE_ROSTER: RosterVehicleSpec[] = CAR_ORDER.map((id) => {
  const spec = CAR_SPECS[id];
  const powerToWeight = spec.basePowerHp / spec.baseWeightKg;
  const shell = SHELL_MAP[id];
  return {
    id,
    name: spec.name,
    brand: spec.brand,
    inspiredBy: spec.inspiredBy,
    layout: spec.layout,
    drivetrain: spec.drivetrain,
    engineLabel: spec.engineLabel,
    engineArch: mapSoundToArch(spec.soundType),
    powerHp: spec.basePowerHp,
    weightKg: spec.baseWeightKg,
    redlineRpm: spec.redlineRpm,
    topSpeedKmh: spec.topSpeedKmh,
    accelMult: Math.max(0.84, Math.min(1.26, powerToWeight / 0.36)),
    gripMult: spec.gripBase / 1.16,
    defaultColor: spec.defaultColor,
    hasPopups: Boolean(spec.hasPopups),
    defaultWing: Boolean(spec.defaultWing),
    ogModelSlot: shell.slot,
    isAeroVariant: shell.secondary,
    aeroProfile: AERO_PROFILES[id],
  };
});

export function getRosterCar(id: RosterCarId): RosterVehicleSpec {
  return VEHICLE_ROSTER.find((c) => c.id === id) ?? VEHICLE_ROSTER[0];
}
