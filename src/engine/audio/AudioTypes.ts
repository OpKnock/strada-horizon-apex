import { DEFAULT_AUDIO_SETTINGS, type AudioSettings, type EngineArchId, type RadioStationId } from '../sliceTypes';

export interface RadioStationInfo {
  id: RadioStationId;
  name: string;
  genre: string;
  bpm: number;
}

export const RADIO_STATIONS: RadioStationInfo[] = [
  { id: 'sera', name: 'Sera Dusk', genre: 'Lo-Fi Chillwave', bpm: 86 },
  { id: 'bayshore', name: 'Neon Bayshore', genre: 'Midnight Synthwave', bpm: 112 },
  { id: 'touge', name: 'Touge Overdrive', genre: 'Eurobeat Electronic', bpm: 148 },
  { id: 'alnoor', name: 'Al-Noor Horizon', genre: 'Desert Deep House', bpm: 120 },
  { id: 'off', name: 'Radio Off', genre: 'Pure Engine', bpm: 0 },
];

export const ENGINE_ARCH_LABELS: Record<EngineArchId, string> = {
  flat6: 'Flat-6 Rasp (9,000 RPM)',
  v8: 'Crossplane V8 Twin-Turbo',
  i6: 'Inline-6 Turbo Howl',
  v10: 'NA V10 Scream',
  rotary: 'Twin-Rotor Apex Buzz',
};

const AUDIO_STORAGE_KEY = 'strada_horizon_audio_v1';

export function loadAudioSettings(): AudioSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_AUDIO_SETTINGS };
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    const p = JSON.parse(raw) as Partial<AudioSettings>;
    const clamp01 = (v: unknown, def: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : def;
    const validStation = RADIO_STATIONS.some((s) => s.id === p.station);
    const validArch = p.engineArch && p.engineArch in ENGINE_ARCH_LABELS;
    return {
      master: clamp01(p.master, DEFAULT_AUDIO_SETTINGS.master),
      music: clamp01(p.music, DEFAULT_AUDIO_SETTINGS.music),
      engine: clamp01(p.engine, DEFAULT_AUDIO_SETTINGS.engine),
      sfx: clamp01(p.sfx, DEFAULT_AUDIO_SETTINGS.sfx),
      station: validStation ? (p.station as RadioStationId) : DEFAULT_AUDIO_SETTINGS.station,
      engineArch: validArch ? (p.engineArch as EngineArchId) : DEFAULT_AUDIO_SETTINGS.engineArch,
    };
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

export function saveAudioSettings(cfg: AudioSettings): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Ignore storage quota errors
  }
}
