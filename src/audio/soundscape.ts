export type SoundscapeContextMode = 'dike' | 'mars' | 'space';

export const FISH_SPLASH_MAX_DIST_M = 30;

export function computeFishSplashAttenuation(distanceM: number): number {
  if (!Number.isFinite(distanceM) || distanceM >= FISH_SPLASH_MAX_DIST_M) return 0;
  const x = Math.max(0, Math.min(1, (distanceM - 6) / (FISH_SPLASH_MAX_DIST_M - 6)));
  return (1 - x) * (1 - x);
}

export class CosmicSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dikeGain: GainNode | null = null;
  private marsGain: GainNode | null = null;
  private spaceGain: GainNode | null = null;
  private dikeFilter: BiquadFilterNode | null = null;
  private marsFilter: BiquadFilterNode | null = null;
  private spaceFilter: BiquadFilterNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  public enabled = false;
  private elapsed = 0;

  private ensureAudioGraph(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 3-second seamless noise buffer
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
    }
    this.noiseBuf = buf;

    // 1. Baltic Ostsee waves + gentle coastal night breeze
    const dikeSrc = ctx.createBufferSource();
    dikeSrc.buffer = buf;
    dikeSrc.loop = true;
    const dikeFilter = ctx.createBiquadFilter();
    dikeFilter.type = 'lowpass';
    dikeFilter.frequency.value = 320;
    dikeFilter.Q.value = 0.9;
    const dikeGain = ctx.createGain();
    dikeGain.gain.value = 0;
    dikeSrc.connect(dikeFilter);
    dikeFilter.connect(dikeGain);
    dikeGain.connect(master);
    dikeSrc.start();
    this.dikeFilter = dikeFilter;
    this.dikeGain = dikeGain;

    // 2. Thin eerie Martian low-pressure wind
    const marsSrc = ctx.createBufferSource();
    marsSrc.buffer = buf;
    marsSrc.loop = true;
    const marsFilter = ctx.createBiquadFilter();
    marsFilter.type = 'bandpass';
    marsFilter.frequency.value = 420;
    marsFilter.Q.value = 2.6;
    const marsGain = ctx.createGain();
    marsGain.gain.value = 0;
    marsSrc.connect(marsFilter);
    marsFilter.connect(marsGain);
    marsGain.connect(master);
    marsSrc.start();
    this.marsFilter = marsFilter;
    this.marsGain = marsGain;

    // 3. Warm deep-space harmonic ambient drone
    const spaceFilter = ctx.createBiquadFilter();
    spaceFilter.type = 'lowpass';
    spaceFilter.frequency.value = 240;
    const spaceGain = ctx.createGain();
    spaceGain.gain.value = 0;
    spaceFilter.connect(spaceGain);
    spaceGain.connect(master);

    for (const [freq, type, gainVal] of [
      [55.0, 'sine', 0.45],
      [82.41, 'triangle', 0.22],
      [110.0, 'sine', 0.20],
    ] as Array<[number, OscillatorType, number]>) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = gainVal;
      osc.connect(g);
      g.connect(spaceFilter);
      osc.start();
    }
    this.spaceFilter = spaceFilter;
    this.spaceGain = spaceGain;
  }

  public toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    if (this.enabled) {
      this.ensureAudioGraph();
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
    } else if (this.ctx && this.ctx.state === 'running') {
      this.suspendTimer = window.setTimeout(() => {
        this.suspendTimer = null;
        if (!this.enabled && this.ctx?.state === 'running') {
          void this.ctx.suspend();
        }
      }, 280);
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? 0.085 : 0.0, this.ctx.currentTime, 0.25);
    }
    return this.enabled;
  }

  private suspendTimer: number | null = null;
  private contextTimer = 0;

  public setContext(mode: SoundscapeContextMode, speedIntensity: number, dt: number): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.contextTimer += Math.max(0, Math.min(dt, 0.2));
    if (this.contextTimer < 0.1) return;
    this.elapsed += this.contextTimer;
    this.contextTimer = 0;
    const t = this.ctx.currentTime;

    const dikeTarget = mode === 'dike' ? 0.72 : 0.0;
    const marsTarget = mode === 'mars' ? 0.68 : 0.0;
    const spaceTarget = mode === 'space' ? 0.36 + Math.min(0.45, speedIntensity * 0.45) : 0.0;

    this.dikeGain?.gain.setTargetAtTime(dikeTarget, t, 0.45);
    this.marsGain?.gain.setTargetAtTime(marsTarget, t, 0.45);
    this.spaceGain?.gain.setTargetAtTime(spaceTarget, t, 0.45);

    if (this.dikeFilter) {
      const waveLfo = 0.5 + 0.5 * Math.sin(this.elapsed * 0.48);
      this.dikeFilter.frequency.setTargetAtTime(190 + waveLfo * 290, t, 0.15);
    }
    if (this.marsFilter) {
      const gustLfo = 0.5 + 0.5 * Math.sin(this.elapsed * 0.34 + Math.sin(this.elapsed * 0.13) * 1.5);
      this.marsFilter.frequency.setTargetAtTime(240 + gustLfo * 480, t, 0.2);
    }
    if (this.spaceFilter) {
      this.spaceFilter.frequency.setTargetAtTime(180 + Math.min(1, speedIntensity) * 420, t, 0.2);
    }
  }

  /**
   * Soft watery plunge, bubbling Minnaert chirps & droplet spray heard only right at the lily pond.
   */
  public playFishSplash(distanceM = 14): void {
    if (!this.enabled || !this.ctx || !this.noiseBuf || this.ctx.state !== 'running') return;
    const att = computeFishSplashAttenuation(distanceM);
    if (att <= 0.001) return;

    const ctx = this.ctx;
    const t = ctx.currentTime;

    // 1. Soft liquid plunge wash (gentle 38 ms attack so it never sounds like a sharp gunshot crack)
    const washSrc = ctx.createBufferSource();
    washSrc.buffer = this.noiseBuf;
    const washFilter = ctx.createBiquadFilter();
    washFilter.type = 'bandpass';
    washFilter.frequency.setValueAtTime(620, t);
    washFilter.frequency.exponentialRampToValueAtTime(240, t + 0.44);
    washFilter.Q.value = 1.2;
    const washGain = ctx.createGain();
    washGain.gain.setValueAtTime(0.0008, t);
    washGain.gain.linearRampToValueAtTime(0.24 * att, t + 0.038);
    washGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.48);
    washSrc.connect(washFilter);
    washFilter.connect(washGain);
    washGain.connect(ctx.destination);
    washSrc.start(t, Math.random() * 1.4, 0.52);

    // 2. Minnaert rising-pitch bubble chirps ("Blubb/Gluck")
    const bubbles: readonly [number, number, number, number, number][] = [
      [0.015, 260, 560, 0.055, 0.045],
      [0.055, 380, 820, 0.050, 0.052],
      [0.105, 510, 1050, 0.044, 0.042],
      [0.165, 420, 900, 0.052, 0.038],
      [0.235, 640, 1280, 0.040, 0.035],
      [0.320, 780, 1480, 0.036, 0.032],
    ];
    for (const [delay, f0, f1, dur, amp] of bubbles) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const jitter = 0.92 + Math.random() * 0.16;
      const t0 = t + delay;
      osc.frequency.setValueAtTime(f0 * jitter, t0);
      osc.frequency.exponentialRampToValueAtTime(f1 * jitter, t0 + dur);
      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(0.0005, t0);
      bGain.gain.linearRampToValueAtTime(amp * att, t0 + dur * 0.35);
      bGain.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
      osc.connect(bGain);
      bGain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }

    // 3. Gentle shimmering water spray + delayed falling droplet plops
    const spraySrc = ctx.createBufferSource();
    spraySrc.buffer = this.noiseBuf;
    const sprayFilter = ctx.createBiquadFilter();
    sprayFilter.type = 'bandpass';
    sprayFilter.frequency.setValueAtTime(1500, t + 0.02);
    sprayFilter.frequency.linearRampToValueAtTime(2400, t + 0.16);
    sprayFilter.frequency.exponentialRampToValueAtTime(850, t + 0.76);
    sprayFilter.Q.value = 1.35;
    const sprayGain = ctx.createGain();
    sprayGain.gain.setValueAtTime(0.0008, t + 0.02);
    sprayGain.gain.linearRampToValueAtTime(0.15 * att, t + 0.09);
    sprayGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.80);
    spraySrc.connect(sprayFilter);
    sprayFilter.connect(sprayGain);
    sprayGain.connect(ctx.destination);
    spraySrc.start(t + 0.02, Math.random() * 1.4, 0.84);

    for (let i = 0; i < 3; i++) {
      const dTime = t + 0.38 + i * 0.12 + Math.random() * 0.04;
      const dOsc = ctx.createOscillator();
      dOsc.type = 'sine';
      const fBase = 850 + i * 240 + Math.random() * 140;
      dOsc.frequency.setValueAtTime(fBase, dTime);
      dOsc.frequency.exponentialRampToValueAtTime(fBase * 1.75, dTime + 0.024);
      const dGain = ctx.createGain();
      dGain.gain.setValueAtTime(0.0005, dTime);
      dGain.gain.linearRampToValueAtTime(0.018 * att, dTime + 0.008);
      dGain.gain.exponentialRampToValueAtTime(0.0005, dTime + 0.026);
      dOsc.connect(dGain);
      dGain.connect(ctx.destination);
      dOsc.start(dTime);
      dOsc.stop(dTime + 0.032);
    }
  }
}
