import {
  CAR_ORDER,
  createDefaultCustomization,
} from './catalog';
import type {
  CarCustomization,
  CarId,
  GameSettings,
  GhostSample,
  SavedData,
} from './types';

const STORAGE_KEY = 'strada_horizon_apex_v1';

export function createDefaultSettings(): GameSettings {
  return {
    graphicsTier: 'high',
    autoDrs: true,
    speedLines: true,
    traffic: 'low',
    weather: 'clear',
    timeOfDay: 19.35,
    dynamicWeather: false,
    timeScale: 1.0,
    hudMode: 'clean',
    radioStation: 'off',
    masterVolume: 0.72,
    engineVolume: 0.85,
    radioVolume: 0.42,
    cameraMode: 'chaseClose',
    mobileControlMode: 'slider',
    aiDifficulty: 'pro',
    headlightsOn: true,
    highBeams: false,
    assists: {
      handling: 'sport',
      abs: true,
      tcs: true,
      esc: true,
      driftAssist: true,
      transmission: 'auto',
      damage: 'cosmetic',
    },
  };
}

export function createDefaultSavedData(): SavedData {
  const customizations = {} as Record<CarId, CarCustomization>;
  for (const id of CAR_ORDER) {
    customizations[id] = createDefaultCustomization(id);
  }
  return {
    credits: 25000,
    xp: 0,
    selectedCarId: 'valdosta',
    customizations,
    bestTimes: {},
    speedTrapStars: {},
    ghosts: {},
    settings: createDefaultSettings(),
  };
}

export function loadSavedData(): SavedData {
  const fallback = createDefaultSavedData();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedData>;
    const mergedCustomizations = { ...fallback.customizations };
    if (parsed.customizations) {
      for (const id of CAR_ORDER) {
        if (parsed.customizations[id]) {
          mergedCustomizations[id] = {
            ...fallback.customizations[id],
            ...parsed.customizations[id],
          };
        }
      }
    }
    return {
      credits: typeof parsed.credits === 'number' ? parsed.credits : fallback.credits,
      xp: typeof parsed.xp === 'number' ? parsed.xp : fallback.xp,
      selectedCarId:
        parsed.selectedCarId && CAR_ORDER.includes(parsed.selectedCarId)
          ? parsed.selectedCarId
          : fallback.selectedCarId,
      customizations: mergedCustomizations,
      bestTimes: parsed.bestTimes ?? {},
      speedTrapStars: parsed.speedTrapStars ?? {},
      ghosts: parsed.ghosts ?? {},
      settings: {
        ...fallback.settings,
        ...(parsed.settings ?? {}),
        assists: {
          ...fallback.settings.assists,
          ...(parsed.settings?.assists ?? {}),
        },
      },
    };
  } catch {
    return fallback;
  }
}

export function persistSavedData(data: SavedData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function saveGhost(
  data: SavedData,
  key: string,
  samples: GhostSample[],
): void {
  // Keep compact (~250 samples max)
  const stride = Math.max(1, Math.floor(samples.length / 240));
  data.ghosts[key] = samples.filter((_, i) => i % stride === 0).slice(0, 260);
  persistSavedData(data);
}
