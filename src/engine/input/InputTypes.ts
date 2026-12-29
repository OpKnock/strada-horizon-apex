export type InputMode = 'keyboard' | 'touch' | 'gamepad';
export type TouchSteeringMode = 'slider' | 'wheel' | 'buttons' | 'gyro';

export interface ControlFrame {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 left .. +1 right
  handbrake: number; // 0..1
  shiftUp: boolean;
  shiftDown: boolean;
  lookX: number; // -1..1
  lookBack: boolean;
  rewind: boolean;
  cameraNext: boolean;
  horn: boolean;
  lights: boolean;
  radioNext: boolean;
  pause: boolean;
  photo: boolean;
  telemetry: boolean;
  reset: boolean;
}

export interface TouchConfig {
  steeringMode: TouchSteeringMode;
  opacity: number; // 0.3..1.0
  scale: number; // 0.8..1.3
  swapLayout: boolean;
  haptics: boolean;
  gyroSensitivity: number; // 0.6..1.8
}

export interface GamepadStatus {
  connected: boolean;
  name: string;
  index: number;
}

export const INPUT_MODE_STORAGE_KEY = 'strada_horizon_input_mode_v1';
export const TOUCH_CONFIG_STORAGE_KEY = 'strada_horizon_touch_cfg_v1';

export const DEFAULT_TOUCH_CONFIG: TouchConfig = {
  steeringMode: 'slider',
  opacity: 0.78,
  scale: 1.0,
  swapLayout: false,
  haptics: true,
  gyroSensitivity: 1.0,
};

export function createEmptyControlFrame(): ControlFrame {
  return {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    shiftUp: false,
    shiftDown: false,
    lookX: 0,
    lookBack: false,
    rewind: false,
    cameraNext: false,
    horn: false,
    lights: false,
    radioNext: false,
    pause: false,
    photo: false,
    telemetry: false,
    reset: false,
  };
}

export function resetControlFrame(out: ControlFrame): ControlFrame {
  out.throttle = 0;
  out.brake = 0;
  out.steer = 0;
  out.handbrake = 0;
  out.shiftUp = false;
  out.shiftDown = false;
  out.lookX = 0;
  out.lookBack = false;
  out.rewind = false;
  out.cameraNext = false;
  out.horn = false;
  out.lights = false;
  out.radioNext = false;
  out.pause = false;
  out.photo = false;
  out.telemetry = false;
  out.reset = false;
  return out;
}

export function detectActiveGamepad(): GamepadStatus {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return { connected: false, name: '', index: -1 };
    }
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) {
        return { connected: true, name: p.id || `Controller ${i + 1}`, index: p.index };
      }
    }
  } catch {
    // Ignore restricted environments
  }
  return { connected: false, name: '', index: -1 };
}

export function detectRecommendedInputMode(): InputMode {
  const gp = detectActiveGamepad();
  if (gp.connected) return 'gamepad';
  try {
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      return 'touch';
    }
  } catch {
    // Ignore
  }
  return 'keyboard';
}

export function loadSavedInputMode(): InputMode | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(INPUT_MODE_STORAGE_KEY);
    if (raw === 'keyboard' || raw === 'touch' || raw === 'gamepad') return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveInputMode(mode: InputMode): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(INPUT_MODE_STORAGE_KEY, mode);
    }
  } catch {
    // Ignore
  }
}

export function loadTouchConfig(): TouchConfig {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_TOUCH_CONFIG };
    const raw = localStorage.getItem(TOUCH_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TOUCH_CONFIG };
    const p = JSON.parse(raw) as Partial<TouchConfig>;
    const validMode = p.steeringMode === 'slider' || p.steeringMode === 'wheel' || p.steeringMode === 'buttons' || p.steeringMode === 'gyro';
    const clampN = (v: unknown, lo: number, hi: number, def: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def;
    return {
      steeringMode: validMode ? p.steeringMode! : DEFAULT_TOUCH_CONFIG.steeringMode,
      opacity: clampN(p.opacity, 0.3, 1.0, DEFAULT_TOUCH_CONFIG.opacity),
      scale: clampN(p.scale, 0.8, 1.3, DEFAULT_TOUCH_CONFIG.scale),
      swapLayout: typeof p.swapLayout === 'boolean' ? p.swapLayout : DEFAULT_TOUCH_CONFIG.swapLayout,
      haptics: typeof p.haptics === 'boolean' ? p.haptics : DEFAULT_TOUCH_CONFIG.haptics,
      gyroSensitivity: clampN(p.gyroSensitivity, 0.6, 1.8, DEFAULT_TOUCH_CONFIG.gyroSensitivity),
    };
  } catch {
    return { ...DEFAULT_TOUCH_CONFIG };
  }
}

export function saveTouchConfig(cfg: TouchConfig): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TOUCH_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Ignore
  }
}
