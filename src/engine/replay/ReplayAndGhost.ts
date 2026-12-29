/**
 * Zero-GC 60-Second Replay Ring Buffer & localStorage Personal-Best Ghost Recorder.
 * Records at 20 Hz (1200 frames = 60 seconds exact).
 */
export interface ReplayFrame {
  t: number;
  d: number;
  l: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  steer: number;
  speedKmh: number;
  rpm: number;
  gear: number;
  brakeLight: number;
  wheelSpin: number;
}

const CAPACITY = 1200; // 60s @ 20 Hz
const SAMPLE_INTERVAL_S = 1 / 20;

function makeEmptyFrame(): ReplayFrame {
  return {
    t: 0, d: 0, l: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0,
    steer: 0, speedKmh: 0, rpm: 900, gear: 1, brakeLight: 0, wheelSpin: 0,
  };
}

export class ReplayBuffer {
  private readonly buf: ReplayFrame[];
  private head = 0;
  private count = 0;
  private accum = 0;

  constructor() {
    this.buf = Array.from({ length: CAPACITY }, makeEmptyFrame);
  }

  public get length(): number {
    return this.count;
  }

  public get durationS(): number {
    return this.count * SAMPLE_INTERVAL_S;
  }

  public clear(): void {
    this.head = 0;
    this.count = 0;
    this.accum = 0;
  }

  public record(
    dt: number,
    t: number,
    d: number,
    l: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    roll: number,
    steer: number,
    speedKmh: number,
    rpm: number,
    gear: number,
    brakeLight: number,
    wheelSpin: number,
  ): void {
    this.accum += dt;
    if (this.accum < SAMPLE_INTERVAL_S) return;
    this.accum -= SAMPLE_INTERVAL_S;
    if (this.accum > SAMPLE_INTERVAL_S) this.accum = 0;

    const f = this.buf[this.head];
    f.t = t; f.d = d; f.l = l; f.x = x; f.y = y; f.z = z;
    f.yaw = yaw; f.pitch = pitch; f.roll = roll; f.steer = steer;
    f.speedKmh = speedKmh; f.rpm = rpm; f.gear = gear;
    f.brakeLight = brakeLight; f.wheelSpin = wheelSpin;
    this.head = (this.head + 1) % CAPACITY;
    if (this.count < CAPACITY) this.count++;
  }

  /** Normalized playback cursor u ∈ [0, 1] -> ReplayFrame (oldest to newest) */
  public sampleAt(u: number): ReplayFrame | null {
    if (this.count === 0) return null;
    const clamped = u < 0 ? 0 : u > 1 ? 1 : u;
    const relIdx = Math.min(this.count - 1, Math.floor(clamped * (this.count - 1)));
    const start = this.count < CAPACITY ? 0 : this.head;
    return this.buf[(start + relIdx) % CAPACITY];
  }
}

export interface GhostSample {
  t: number;
  d: number;
  l: number;
  yaw: number;
}

const GHOST_PREFIX = 'strada_horizon_ghost_v1_';

export class GhostManager {
  private mapId = 'europe';
  private recording: GhostSample[] = [];
  private recAccum = 0;
  public bestTimeS: number | null = null;
  public bestGhost: GhostSample[] = [];

  public loadForMap(mapId: string): void {
    this.mapId = mapId;
    this.recording = [];
    this.recAccum = 0;
    this.bestTimeS = null;
    this.bestGhost = [];
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(GHOST_PREFIX + mapId);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { timeS: number; samples: GhostSample[] };
      if (typeof parsed.timeS === 'number' && Array.isArray(parsed.samples)) {
        this.bestTimeS = parsed.timeS;
        this.bestGhost = parsed.samples;
      }
    } catch {
      // Ignore corrupt storage
    }
  }

  public resetRecording(): void {
    this.recording = [];
    this.recAccum = 0;
  }

  public record(dt: number, elapsedS: number, d: number, l: number, yaw: number): void {
    this.recAccum += dt;
    if (this.recAccum < 0.25) return; // 4 Hz compact localStorage footprint (~600 samples for 2.5 min)
    this.recAccum = 0;
    if (this.recording.length < 1800) {
      this.recording.push({
        t: Math.round(elapsedS * 100) / 100,
        d: Math.round(d * 10) / 10,
        l: Math.round(l * 100) / 100,
        yaw: Math.round(yaw * 1000) / 1000,
      });
    }
  }

  public saveIfBest(finalTimeS: number): boolean {
    if (!(finalTimeS > 1) || this.recording.length < 5) return false;
    if (this.bestTimeS !== null && finalTimeS >= this.bestTimeS) return false;
    this.bestTimeS = finalTimeS;
    this.bestGhost = this.recording.slice();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          GHOST_PREFIX + this.mapId,
          JSON.stringify({ timeS: finalTimeS, samples: this.bestGhost }),
        );
      }
    } catch {
      // Quota safe
    }
    return true;
  }

  public sampleBestAt(elapsedS: number, out: { d: number; l: number; yaw: number }): boolean {
    const arr = this.bestGhost;
    if (arr.length < 2) return false;
    if (elapsedS <= arr[0].t) {
      out.d = arr[0].d; out.l = arr[0].l; out.yaw = arr[0].yaw;
      return true;
    }
    const last = arr[arr.length - 1];
    if (elapsedS >= last.t) {
      out.d = last.d; out.l = last.l; out.yaw = last.yaw;
      return true;
    }
    let lo = 0;
    let hi = arr.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (arr[mid].t <= elapsedS) lo = mid;
      else hi = mid;
    }
    const a = arr[lo];
    const b = arr[hi];
    const f = (elapsedS - a.t) / Math.max(0.001, b.t - a.t);
    out.d = a.d + (b.d - a.d) * f;
    out.l = a.l + (b.l - a.l) * f;
    out.yaw = a.yaw + (b.yaw - a.yaw) * f;
    return true;
  }
}
