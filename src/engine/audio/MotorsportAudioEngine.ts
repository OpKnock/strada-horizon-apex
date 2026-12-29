import type { AudioSettings, EngineArchId, RadioStationId } from '../sliceTypes';
import { loadAudioSettings, saveAudioSettings } from './AudioTypes';
import { MusicSequencer } from './MusicSequencer';

interface EngineProfile {
  harmonics: [number, number, number];
  types: [OscillatorType, OscillatorType, OscillatorType];
  baseHz: number;
  formantHz: number;
  drive: number;
}

const ENGINE_PROFILES: Record<EngineArchId, EngineProfile> = {
  flat6: { harmonics: [1, 1.5, 3.0], types: ['sawtooth', 'sawtooth', 'triangle'], baseHz: 26, formantHz: 780, drive: 2.2 },
  v8: { harmonics: [0.5, 1.0, 2.0], types: ['sawtooth', 'square', 'triangle'], baseHz: 24, formantHz: 540, drive: 2.9 },
  i6: { harmonics: [1, 1.5, 2.5], types: ['sawtooth', 'triangle', 'sawtooth'], baseHz: 25, formantHz: 720, drive: 1.9 },
  v10: { harmonics: [1, 1.667, 3.33], types: ['sawtooth', 'sawtooth', 'square'], baseHz: 28, formantHz: 1120, drive: 2.5 },
  rotary: { harmonics: [1, 2.0, 4.0], types: ['sawtooth', 'square', 'sawtooth'], baseHz: 32, formantHz: 940, drive: 3.1 },
};

function makeAsymmetricDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 512;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Asymmetric tanh-like saturation adds rich even + odd engine harmonics
    curve[i] = Math.tanh((x + 0.12 * x * x) * amount);
  }
  return curve;
}

function makeNoiseBuffer(ctx: AudioContext, seconds = 2.0): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

/** Procedurally generate a 1.8s exponentially decaying stereo tunnel impulse response */
function makeTunnelImpulse(ctx: AudioContext, durationS = 1.8): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * durationS);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 2.8);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return buf;
}

/**
 * Full Zero-External-File Web Audio Motorsport DSP & Generative Music Engine:
 *  - DynamicsCompressorNode master limiter + independent Master/Music/Engine/SFX channels
 *  - Multi-harmonic Waveshaper + Formant Engine Synth + Turbo Spool/Flutter
 *  - 1.8s Tunnel ConvolverNode Reverb + 1400 Hz Interior Cabin LPF
 *  - Slip-ratio Tire Screech, v^2 Wind Rush, Cobble Rumble, Guardrail Scrape & Checkpoint Chimes
 */
export class MotorsportAudioEngine {
  public settings: AudioSettings;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private engineBusFilter: BiquadFilterNode | null = null;
  private cockpitFilter: BiquadFilterNode | null = null;
  private shaper: WaveShaperNode | null = null;
  private oscs: OscillatorNode[] = [];
  private engineOutGain: GainNode | null = null;

  private dryBus: GainNode | null = null;
  private tunnelWetBus: GainNode | null = null;

  private tireGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private sequencer: MusicSequencer | null = null;

  private chimeDuckTimer = 0;
  private lastScrapeTime = 0;
  private unlocked = false;
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private localAudioEl: HTMLAudioElement | null = null;

  constructor() {
    this.settings = loadAudioSettings();
  }

  /** Suspend AudioContext cleanly on background / visibilitychange / Android appStateChange */
  public suspend(): void {
    try {
      this.localAudioEl?.pause();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } catch {
      // Safe fallback
    }
  }

  /** Resume AudioContext cleanly when returning to foreground */
  public resume(): void {
    try {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Safe fallback
    }
  }

  /** Dual-tone automotive chord horn (H key / Gamepad L3) */
  public setHorn(active: boolean): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    if (active && !this.hornGain) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.025);
      const a = this.ctx.createOscillator();
      a.type = 'sawtooth';
      a.frequency.value = 392;
      const b = this.ctx.createOscillator();
      b.type = 'sawtooth';
      b.frequency.value = 493.88;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1450;
      a.connect(lp);
      b.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      a.start(t);
      b.start(t);
      this.hornOscA = a;
      this.hornOscB = b;
      this.hornGain = g;
    } else if (!active && this.hornGain) {
      const g = this.hornGain;
      const a = this.hornOscA;
      const b = this.hornOscB;
      this.hornGain = null;
      this.hornOscA = null;
      this.hornOscB = null;
      g.gain.setTargetAtTime(0.0001, t, 0.02);
      setTimeout(() => {
        try { a?.stop(); b?.stop(); g.disconnect(); } catch { /* noop */ }
      }, 90);
    }
  }

  /** Optional local soundtrack playback from public/music/<filename> */
  public playLocalMusic(url: string | null): void {
    if (!url) {
      if (this.localAudioEl) {
        this.localAudioEl.pause();
        this.localAudioEl = null;
      }
      return;
    }
    try {
      if (!this.localAudioEl) {
        this.localAudioEl = new Audio(url);
        this.localAudioEl.loop = true;
      } else if (this.localAudioEl.src !== url) {
        this.localAudioEl.src = url;
      }
      this.localAudioEl.volume = Math.max(0, Math.min(1, this.settings.master * this.settings.music));
      void this.localAudioEl.play().catch(() => {});
    } catch {
      // Ignore missing local track
    }
  }

  /** Must be called cleanly on user gesture (click / keypress) */
  public unlock(): void {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    this.unlocked = true;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.14;

    this.masterGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.engineGain = ctx.createGain();
    this.sfxGain = ctx.createGain();

    this.masterGain.connect(limiter);
    limiter.connect(ctx.destination);

    this.musicGain.connect(this.masterGain);
    this.engineGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);

    this.noiseBuf = makeNoiseBuffer(ctx, 2.0);

    // Acoustic reverb / cockpit routing for engine + SFX
    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 1.0;
    this.dryBus.connect(this.engineGain);

    const convolver = ctx.createConvolver();
    convolver.buffer = makeTunnelImpulse(ctx, 1.8);
    this.tunnelWetBus = ctx.createGain();
    this.tunnelWetBus.gain.value = 0.0;
    this.tunnelWetBus.connect(convolver);
    convolver.connect(this.engineGain);

    // Multi-harmonic engine oscillator bank -> WaveShaper -> Formant LPF -> Cockpit LPF
    this.cockpitFilter = ctx.createBiquadFilter();
    this.cockpitFilter.type = 'lowpass';
    this.cockpitFilter.frequency.value = 18000;

    this.engineBusFilter = ctx.createBiquadFilter();
    this.engineBusFilter.type = 'lowpass';
    this.engineBusFilter.Q.value = 2.4;

    this.shaper = ctx.createWaveShaper();
    this.shaper.curve = makeAsymmetricDriveCurve(2.2);

    this.engineOutGain = ctx.createGain();
    this.engineOutGain.gain.value = 0.16;

    const prof = ENGINE_PROFILES[this.settings.engineArch];
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      osc.type = prof.types[i];
      osc.frequency.value = prof.baseHz * prof.harmonics[i];
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.55 : i === 1 ? 0.3 : 0.18;
      osc.connect(g);
      g.connect(this.shaper);
      osc.start();
      this.oscs.push(osc);
    }

    this.shaper.connect(this.engineBusFilter);
    this.engineBusFilter.connect(this.cockpitFilter);
    this.cockpitFilter.connect(this.engineOutGain);
    this.engineOutGain.connect(this.dryBus);
    this.engineOutGain.connect(this.tunnelWetBus);

    // Tire screech continuous filtered noise loop
    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = this.noiseBuf;
    tireSrc.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1650;
    tireFilter.Q.value = 4.5;
    this.tireGain = ctx.createGain();
    this.tireGain.gain.value = 0;
    tireSrc.connect(tireFilter);
    tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.sfxGain);
    tireSrc.start();

    // Aerodynamic wind rush continuous noise loop
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuf;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 380;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.sfxGain);
    windSrc.start();

    // Generative procedural radio sequencer
    this.sequencer = new MusicSequencer(ctx, this.musicGain, this.noiseBuf);
    this.sequencer.setStation(this.settings.station);
    this.applySettings(this.settings);
  }

  public updateSettings(partial: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...partial };
    saveAudioSettings(this.settings);
    this.applySettings(this.settings);
  }

  private applySettings(s: AudioSettings): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(s.master, t, 0.04);
    this.musicGain?.gain.setTargetAtTime(s.music, t, 0.04);
    this.engineGain?.gain.setTargetAtTime(s.engine, t, 0.04);
    this.sfxGain?.gain.setTargetAtTime(s.sfx, t, 0.04);
    this.sequencer?.setStation(s.station);
    const prof = ENGINE_PROFILES[s.engineArch];
    if (this.shaper) this.shaper.curve = makeAsymmetricDriveCurve(prof.drive);
    for (let i = 0; i < this.oscs.length; i++) {
      this.oscs[i].type = prof.types[i];
    }
  }

  public triggerBackfire(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuf || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(190, t);
    bp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    if (this.tunnelWetBus && this.tunnelWetBus.gain.value > 0.05) {
      g.connect(this.tunnelWetBus);
    }
    src.start(t);
    src.stop(t + 0.15);

    // Turbo wastegate flutter ("stututu") on turbo architectures
    if (this.settings.engineArch === 'v8' || this.settings.engineArch === 'i6') {
      for (let k = 0; k < 3; k++) {
        const ft = t + 0.04 + k * 0.055;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2100 - k * 340, ft);
        const fg = this.ctx.createGain();
        fg.gain.setValueAtTime(0.032 * (1 - k * 0.25), ft);
        fg.gain.exponentialRampToValueAtTime(0.0005, ft + 0.042);
        osc.connect(fg);
        fg.connect(this.sfxGain);
        osc.start(ft);
        osc.stop(ft + 0.048);
      }
    }
  }

  public triggerCrashImpact(severity: number): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuf || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const sev = Math.max(0.15, Math.min(1.0, severity));

    // 1. Low-frequency sub-thud chassis impact
    const sub = this.ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(72 + sev * 32, t);
    sub.frequency.exponentialRampToValueAtTime(24, t + 0.28);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(0.45 * sev, t);
    subG.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    sub.connect(subG);
    subG.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.34);

    // 2. Metal crunch noise burst (800-2200 Hz)
    const crunch = this.ctx.createBufferSource();
    crunch.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, t);
    bp.Q.value = 1.6;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.42 * sev, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.24 + sev * 0.22);
    crunch.connect(bp);
    bp.connect(cg);
    cg.connect(this.sfxGain);
    crunch.start(t);
    crunch.stop(t + 0.5);

    // 3. Glass shatter shimmer on heavy impacts (severity > 0.45)
    if (sev > 0.45) {
      const glass = this.ctx.createBufferSource();
      glass.buffer = this.noiseBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(4800, t);
      const gg = this.ctx.createGain();
      gg.gain.setValueAtTime(0.22 * sev, t);
      gg.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      glass.connect(hp);
      hp.connect(gg);
      gg.connect(this.sfxGain);
      glass.start(t);
      glass.stop(t + 0.38);
    }
  }

  public triggerCheckpointChime(positiveSplit: boolean): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    this.chimeDuckTimer = 0.65;
    const t = this.ctx.currentTime;
    const notes = positiveSplit ? [587.33, 880, 1174.66] : [523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) {
      const nt = t + i * 0.06;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], nt);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, nt);
      g.gain.linearRampToValueAtTime(0.16, nt + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, nt + 0.42);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(nt);
      osc.stop(nt + 0.45);
    }
  }

  public update(
    dt: number,
    rpm: number,
    redlineRpm: number,
    speedKmh: number,
    throttle: number,
    slipRatio: number,
    inTunnel: boolean,
    isCockpit: boolean,
    wallScrape: boolean,
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    if (this.chimeDuckTimer > 0) this.chimeDuckTimer = Math.max(0, this.chimeDuckTimer - dt);

    const prof = ENGINE_PROFILES[this.settings.engineArch];
    const rpmFrac = Math.max(0, Math.min(1.1, rpm / Math.max(1000, redlineRpm)));
    const fundamental = prof.baseHz + rpmFrac * 155;

    for (let i = 0; i < this.oscs.length; i++) {
      this.oscs[i].frequency.setTargetAtTime(fundamental * prof.harmonics[i], t, 0.025);
    }
    this.engineBusFilter?.frequency.setTargetAtTime(
      prof.formantHz * (0.45 + rpmFrac * 1.45 + throttle * 0.4),
      t,
      0.04,
    );
    this.engineOutGain?.gain.setTargetAtTime(0.11 + throttle * 0.09 + rpmFrac * 0.07, t, 0.04);

    // Interior vs Exterior 1400 Hz low-pass filter
    this.cockpitFilter?.frequency.setTargetAtTime(isCockpit ? 1400 : 18000, t, 0.08);

    // Automatic 1.8s Tunnel Convolution Reverb crossfade
    this.tunnelWetBus?.gain.setTargetAtTime(inTunnel ? 0.52 : 0.0, t, 0.14);

    // Tire screech scaled by slip angle / drift (stronger resonant presence above 12 deg)
    const screech = speedKmh > 18 ? Math.max(0, Math.min(1, (slipRatio - 0.06) * 4.2)) * 0.19 : 0;
    this.tireGain?.gain.setTargetAtTime(screech, t, 0.04);

    // Aerodynamic bandpass wind rush: gain scales (v/70)^2, frequency rises 280 Hz -> 1150 Hz
    const vNorm = Math.max(0, Math.min(1.25, speedKmh / 252)); // 252 km/h = 70 m/s
    const windGainVal = Math.min(0.24, vNorm * vNorm * 0.18);
    this.windGain?.gain.setTargetAtTime(windGainVal, t, 0.06);
    this.windFilter?.frequency.setTargetAtTime(280 + Math.min(1, vNorm) * 870, t, 0.06);

    // Guardrail metallic scrape ping burst
    if (wallScrape && this.sfxGain && this.noiseBuf && t - this.lastScrapeTime > 0.11) {
      this.lastScrapeTime = t;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200;
      bp.Q.value = 3.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(t);
      src.stop(t + 0.1);
    }

    this.sequencer?.updateDynamics(speedKmh, rpmFrac, this.chimeDuckTimer > 0);
  }

  public dispose(): void {
    this.setHorn(false);
    this.playLocalMusic(null);
    this.sequencer?.dispose();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
