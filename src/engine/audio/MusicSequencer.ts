import type { RadioStationId } from '../sliceTypes';
import { RADIO_STATIONS } from './AudioTypes';

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Look-Ahead Web Audio Procedural Music Sequencer (25ms scheduler look-ahead):
 * Synthesizes 4 rich multi-track radio stations with polyphonic chords, basslines,
 * arpeggiators, stereo delay, reverb send, adaptive speed LPF, and RPM sidechain ducking.
 */
export class MusicSequencer {
  private readonly ctx: AudioContext;
  private readonly outputGain: GainNode;
  private readonly duckGain: GainNode;
  private readonly speedFilter: BiquadFilterNode;
  private readonly delayNode: DelayNode;
  private readonly delayFeedback: GainNode;
  private readonly delayWet: GainNode;
  private readonly noiseBuffer: AudioBuffer;

  private station: RadioStationId = 'sera';
  private timerId: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private vinylSrc: AudioBufferSourceNode | null = null;
  private vinylGain: GainNode | null = null;

  constructor(ctx: AudioContext, dest: AudioNode, noiseBuffer: AudioBuffer) {
    this.ctx = ctx;
    this.noiseBuffer = noiseBuffer;

    this.outputGain = ctx.createGain();
    this.outputGain.gain.value = 0.85;
    this.duckGain = ctx.createGain();
    this.duckGain.gain.value = 1.0;

    // Adaptive speed low-pass filter: 1800 Hz idle -> 18000 Hz at 140+ km/h
    this.speedFilter = ctx.createBiquadFilter();
    this.speedFilter.type = 'lowpass';
    this.speedFilter.frequency.value = 3200;
    this.speedFilter.Q.value = 0.7;

    // Warm stereo-flavored delay bus
    this.delayNode = ctx.createDelay(1.0);
    this.delayNode.delayTime.value = 0.375;
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.34;
    this.delayWet = ctx.createGain();
    this.delayWet.gain.value = 0.28;

    this.outputGain.connect(this.speedFilter);
    this.speedFilter.connect(this.duckGain);
    this.duckGain.connect(dest);

    this.delayNode.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    this.delayNode.connect(this.delayWet);
    this.delayWet.connect(this.speedFilter);
  }

  public setStation(station: RadioStationId): void {
    this.station = station;
    this.step = 0;
    const info = RADIO_STATIONS.find((s) => s.id === station);
    const bpm = info && info.bpm > 0 ? info.bpm : 100;
    // Dotted-eighth delay locked cleanly to tempo!
    this.delayNode.delayTime.setTargetAtTime((60 / bpm) * 0.75, this.ctx.currentTime, 0.04);

    if (this.vinylGain) {
      this.vinylGain.gain.setTargetAtTime(station === 'sera' ? 0.018 : 0.0, this.ctx.currentTime, 0.15);
    }
    if (station === 'off') {
      this.stop();
    } else {
      this.start();
    }
  }

  public start(): void {
    if (this.station === 'off' || this.timerId !== null) return;
    if (!this.vinylSrc) {
      this.vinylSrc = this.ctx.createBufferSource();
      this.vinylSrc.buffer = this.noiseBuffer;
      this.vinylSrc.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3400;
      bp.Q.value = 0.8;
      this.vinylGain = this.ctx.createGain();
      this.vinylGain.gain.value = this.station === 'sera' ? 0.018 : 0.0;
      this.vinylSrc.connect(bp);
      bp.connect(this.vinylGain);
      this.vinylGain.connect(this.duckGain);
      this.vinylSrc.start();
    }
    this.nextNoteTime = this.ctx.currentTime + 0.04;
    this.timerId = window.setInterval(() => this.scheduler(), 25);
  }

  public stop(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  /** Adaptive mix: speed filter bloom (1800 -> 18000 Hz) + -3.5 dB redline/chime sidechain duck */
  public updateDynamics(speedKmh: number, rpmRatio: number, chimeDuckActive: boolean): void {
    const t = this.ctx.currentTime;
    const speedFrac = Math.max(0, Math.min(1, speedKmh / 145));
    const cutoff = 1800 + speedFrac * (18000 - 1800);
    this.speedFilter.frequency.setTargetAtTime(cutoff, t, 0.12);

    const duck = rpmRatio > 0.85 || chimeDuckActive ? 0.668 : 1.0; // ~ -3.5 dB
    this.duckGain.gain.setTargetAtTime(duck, t, 0.06);
  }

  private scheduler(): void {
    if (this.ctx.state !== 'running' || this.station === 'off') return;
    const lookAhead = 0.12;
    const info = RADIO_STATIONS.find((s) => s.id === this.station);
    const bpm = info && info.bpm > 0 ? info.bpm : 100;
    const sixteenthS = 60 / bpm / 4;

    if (this.nextNoteTime < this.ctx.currentTime - 0.5) {
      this.nextNoteTime = this.ctx.currentTime + 0.02;
    }
    while (this.nextNoteTime < this.ctx.currentTime + lookAhead) {
      this.scheduleStep(this.step, this.nextNoteTime, sixteenthS);
      this.nextNoteTime += sixteenthS;
      this.step = (this.step + 1) % 64;
    }
  }

  private scheduleStep(step: number, time: number, dur16: number): void {
    if (this.station === 'sera') this.playSeraStep(step, time, dur16);
    else if (this.station === 'bayshore') this.playBayshoreStep(step, time, dur16);
    else if (this.station === 'touge') this.playTougeStep(step, time, dur16);
    else if (this.station === 'alnoor') this.playAlNoorStep(step, time, dur16);
  }

  // Station 1: Sera Dusk (86 BPM) — Fmaj7 -> Em7 -> Dm9 -> Cmaj7 warm FM e-piano + sub + brush drums
  private playSeraStep(step: number, t: number, d16: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const chords = [
      [53, 57, 60, 64, 67], // Fmaj9
      [52, 55, 59, 62, 67], // Em7
      [50, 53, 57, 60, 64], // Dm9
      [48, 52, 55, 59, 62], // Cmaj9
    ];
    const bass = [41, 40, 38, 36];

    if (s === 0 || s === 10) {
      const notes = chords[bar];
      for (let i = 0; i < notes.length; i++) {
        this.playVoice(midiToHz(notes[i]), t + i * 0.014, d16 * 8, 'triangle', 0.055, 2200, true);
      }
      this.playVoice(midiToHz(bass[bar]), t, d16 * 9, 'sine', 0.22, 600, false);
    }
    if (s === 0 || s === 10) this.playKick(t, 0.24, 95, 0.22);
    if (s === 4 || s === 12) this.playSnare(t, 0.09, 1400);
    if (s % 2 === 1) this.playHat(t, 0.025, 0.04);

    // Sparse pentatonic top notes
    const lead = [76, 79, 72, 74, 79, 81, 76, 74];
    if (s === 6 || s === 14) {
      const n = lead[(bar * 2 + (s === 14 ? 1 : 0)) % lead.length];
      this.playVoice(midiToHz(n), t, d16 * 4.5, 'sine', 0.06, 3000, true);
    }
  }

  // Station 2: Neon Bayshore (112 BPM) — Synthwave 16th arp + detuned pads + punchy gated snare
  private playBayshoreStep(step: number, t: number, d16: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const roots = [33, 29, 36, 31]; // A1, F1, C2, G1
    const arps = [
      [57, 60, 64, 69],
      [53, 57, 60, 65],
      [60, 64, 67, 72],
      [55, 59, 62, 67],
    ];

    // Driving 16th-note sawtooth arpeggiator with slow filter sweep
    const arpNote = arps[bar][s % 4];
    const sweep = 900 + Math.sin((step / 64) * Math.PI * 2) * 700 + 800;
    this.playVoice(midiToHz(arpNote), t, d16 * 0.88, 'sawtooth', 0.068, sweep, true);

    if (s % 2 === 0) {
      this.playVoice(midiToHz(roots[bar]), t, d16 * 1.7, 'sawtooth', 0.14, 480, false);
    }
    if (s === 0) {
      const pad = arps[bar];
      for (const p of pad) {
        this.playVoice(midiToHz(p), t, d16 * 14, 'sawtooth', 0.032, 1600, true);
      }
    }
    if (s % 4 === 0) this.playKick(t, 0.34, 130, 0.18);
    if (s === 4 || s === 12) this.playSnare(t, 0.18, 2800);
    if (s % 2 === 1) this.playHat(t, 0.045, 0.05);
  }

  // Station 3: Touge Overdrive (148 BPM) — Eurobeat octave FM bass + brass stabs + energetic hooks
  private playTougeStep(step: number, t: number, d16: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const roots = [40, 43, 45, 38]; // E2, G2, A2, D2
    const root = roots[bar];

    // Fast octave-jumping bassline
    const bassPitch = s % 2 === 0 ? root : root + 12;
    this.playVoice(midiToHz(bassPitch), t, d16 * 0.82, 'sawtooth', 0.13, 1450, false);

    // Syncopated synth brass stabs
    if (s === 0 || s === 3 || s === 6 || s === 10) {
      const stab = [root + 24, root + 27, root + 31];
      for (const n of stab) {
        this.playVoice(midiToHz(n), t, d16 * 1.3, 'square', 0.045, 3600, true);
      }
    }
    // Minor arpeggio lead hook
    const hook = [76, 79, 83, 84, 83, 79, 76, 74];
    this.playVoice(midiToHz(hook[step % hook.length]), t, d16 * 0.9, 'sawtooth', 0.052, 4200, true);

    if (s % 4 === 0) this.playKick(t, 0.36, 150, 0.14);
    if (s === 4 || s === 12) this.playSnare(t, 0.2, 3400);
    if (s % 2 === 1) this.playHat(t, 0.055, 0.04);
  }

  // Station 4: Al-Noor Horizon (120 BPM) — Desert Deep House Phrygian dominant plucks + dotted delay
  private playAlNoorStep(step: number, t: number, d16: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    // D Phrygian dominant: D Eb F# G A Bb C
    const scale = [62, 63, 66, 67, 69, 70, 72, 74];
    const pattern = [0, 3, 2, 4, 1, 2, 5, 4];

    if (s % 4 === 0) this.playKick(t, 0.36, 118, 0.2);
    if (s === 2 || s === 6 || s === 10 || s === 14) {
      // Rolling sub off-beat groove
      this.playVoice(midiToHz(38 + (bar === 2 ? 1 : 0)), t, d16 * 1.5, 'sine', 0.22, 420, false);
      this.playHat(t, 0.04, 0.05);
    }
    if (s === 0 || s === 3 || s === 6 || s === 11 || s === 14) {
      const idx = (pattern[(bar * 3 + Math.floor(s / 3)) % pattern.length]) % scale.length;
      this.playVoice(midiToHz(scale[idx]), t, d16 * 1.6, 'triangle', 0.085, 2900, true);
    }
    if (s === 0 && bar % 2 === 0) {
      // Airy desert harmonic pad
      for (const n of [50, 57, 61, 66]) {
        this.playVoice(midiToHz(n), t, d16 * 26, 'sine', 0.042, 1600, true);
      }
    }
  }

  private playVoice(
    freq: number,
    t: number,
    dur: number,
    type: OscillatorType,
    gainPeak: number,
    cutoff: number,
    sendDelay: boolean,
  ): void {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);

    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(cutoff, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.04, dur));

    osc.connect(flt);
    flt.connect(g);
    g.connect(this.outputGain);
    if (sendDelay) g.connect(this.delayNode);

    osc.start(t);
    osc.stop(t + Math.max(0.05, dur + 0.02));
  }

  private playKick(t: number, vol: number, startHz: number, dur: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + dur * 0.65);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(g);
    g.connect(this.outputGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playSnare(t: number, vol: number, cutoff: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(cutoff, t);
    flt.Q.value = 0.8;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

    src.connect(flt);
    flt.connect(g);
    g.connect(this.outputGain);
    g.connect(this.delayNode);
    src.start(t);
    src.stop(t + 0.17);
  }

  private playHat(t: number, vol: number, dur: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7500, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);

    src.connect(hp);
    hp.connect(g);
    g.connect(this.outputGain);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  public dispose(): void {
    this.stop();
    try {
      this.vinylSrc?.stop();
    } catch {
      // Ignore already stopped
    }
  }
}
