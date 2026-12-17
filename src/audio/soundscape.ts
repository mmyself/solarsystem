export type SoundscapeContextMode = 'dike' | 'mars' | 'space';

export const FISH_SPLASH_MAX_DIST_M = 30;

export interface CoastalListener {
  inlandM: number;
  heightM: number;
  rightZ: number;
  daylight: number;
  rain: number;
  storm: number;
  fog: number;
}

export function computeCoastalMix(listener: CoastalListener) {
  const { inlandM, heightM, rightZ, daylight, rain, storm, fog } = listener;
  const distance = Math.hypot(inlandM, heightM);
  const beach = 1 / (1 + (distance / 33) ** 2);
  const exposure = 1 / (1 + (Math.max(0, inlandM - 18) / 58) ** 2);
  const altitude = 1 / (1 + (Math.max(0, heightM - 4) / 52) ** 2);
  return {
    pan: -0.68 * rightZ * inlandM / Math.hypot(inlandM, 9),
    surf: (0.055 + 0.93 * beach) * (1 + 0.92 * storm - 0.48 * fog),
    breeze: (0.12 + 0.19 * exposure) * (1 + 2.6 * storm - 0.67 * fog),
    rain,
    gull: daylight * (1 - rain) * (0.25 + 0.75 * beach),
    thunder: Math.max(0, (storm - 0.68) / 0.32) * rain,
    altitude,
  };
}

export function computeFishSplashAttenuation(distanceM: number): number {
  if (!Number.isFinite(distanceM) || distanceM >= FISH_SPLASH_MAX_DIST_M) return 0;
  const x = Math.max(0, Math.min(1, (distanceM - 6) / (FISH_SPLASH_MAX_DIST_M - 6)));
  return (1 - x) * (1 - x);
}

export class CosmicSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dikeGain: GainNode | null = null;
  private coast: ReturnType<CosmicSoundscape['createCoast']> | null = null;
  private nextGull = 0;
  private nextThunder = 0;
  private marsGain: GainNode | null = null;
  private spaceGain: GainNode | null = null;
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

    // The coastal layers share a bus so even a long thunder tail fades on departure.
    const dikeGain = ctx.createGain();
    dikeGain.gain.value = 0;
    dikeGain.connect(master);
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

  public setContext(mode: SoundscapeContextMode, speedIntensity: number, dt: number, listener?: CoastalListener): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.contextTimer += Math.max(0, Math.min(dt, 0.2));
    if (this.contextTimer < 0.1) return;
    this.elapsed += this.contextTimer;
    this.contextTimer = 0;
    const t = this.ctx.currentTime;

    const mix = mode === 'dike' && listener ? computeCoastalMix(listener) : null;
    const marsTarget = mode === 'mars' ? 0.68 : 0.0;
    const spaceTarget = mode === 'space' ? 0.36 + Math.min(0.45, speedIntensity * 0.45) : 0.0;

    this.dikeGain?.gain.setTargetAtTime(mix?.altitude ?? 0, t, mix ? 0.35 : 0.08);
    this.marsGain?.gain.setTargetAtTime(marsTarget, t, 0.45);
    this.spaceGain?.gain.setTargetAtTime(spaceTarget, t, 0.45);

    if (mix && this.dikeGain && this.noiseBuf) {
      this.coast ??= this.createCoast(this.ctx, this.dikeGain, this.noiseBuf);
      const { wash, foam, wind, grass, drops, sea } = this.coast;
      const swell = 0.5 + 0.5 * Math.sin(t * 1.28 + 0.8 * Math.sin(t * 0.43));
      const gust = 0.54 + 0.28 * Math.sin(t * 0.79) + 0.18 * Math.sin(t * 1.92);
      sea.pan.setTargetAtTime(mix.pan, t, 0.11);
      wash.gain.gain.setTargetAtTime(mix.surf * (0.48 + 0.48 * swell), t, 0.24);
      wash.filter.frequency.setTargetAtTime(170 + 410 * swell, t, 0.18);
      foam.gain.gain.setTargetAtTime(mix.surf * (0.06 + 0.43 * swell ** 3), t, 0.36);
      wind.gain.gain.setTargetAtTime(mix.breeze * (0.64 + 0.86 * gust), t, 0.25);
      wind.filter.frequency.setTargetAtTime(210 + 370 * gust, t, 0.24);
      grass.gain.gain.setTargetAtTime(mix.breeze * gust * 0.54, t, 0.16);
      drops.gain.gain.setTargetAtTime(mix.rain * 0.87, t, 0.18);
      if (mix.gull < 0.08 || mix.altitude < 0.4) this.nextGull = t + 4;
      else if (t >= this.nextGull) {
        this.gullCall(this.ctx, sea, mix.gull);
        this.nextGull = t + 13 + Math.random() * 22;
      }
      if (mix.thunder < 0.4 || mix.altitude < 0.4) this.nextThunder = t + 3;
      else if (t >= this.nextThunder) {
        this.distantThunder(this.ctx, this.dikeGain, this.noiseBuf, mix.thunder);
        this.nextThunder = t + 19 + Math.random() * 26;
      }
    }
    if (this.marsFilter) {
      const gustLfo = 0.5 + 0.5 * Math.sin(this.elapsed * 0.34 + Math.sin(this.elapsed * 0.13) * 1.5);
      this.marsFilter.frequency.setTargetAtTime(240 + gustLfo * 480, t, 0.2);
    }
    if (this.spaceFilter) {
      this.spaceFilter.frequency.setTargetAtTime(180 + Math.min(1, speedIntensity) * 420, t, 0.2);
    }
  }

  private createCoast(ctx: AudioContext, bus: GainNode, noise: AudioBuffer) {
    const sea = ctx.createStereoPanner();
    sea.connect(bus);
    const layer = (type: BiquadFilterType, hz: number, rate: number, output: AudioNode, buffer = noise) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = rate;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = hz;
      filter.Q.value = 0.73;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(output);
      source.start();
      return { filter, gain };
    };
    const rain = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const samples = rain.getChannelData(channel);
      let drop = 0;
      for (let i = 0; i < samples.length; i++) {
        if (Math.random() < 65 / ctx.sampleRate) drop = Math.random() * 0.65;
        samples[i] = (Math.random() * 2 - 1) * (0.15 + drop);
        drop *= 0.996;
      }
    }
    return {
      sea,
      wash: layer('lowpass', 260, 0.81, sea),
      foam: layer('bandpass', 1600, 1.23, sea),
      wind: layer('bandpass', 350, 0.55, bus),
      grass: layer('bandpass', 2900, 1.47, bus),
      drops: layer('bandpass', 3200, 1, bus, rain),
    };
  }

  private gullCall(ctx: AudioContext, sea: AudioNode, level: number) {
    const pitch = 660 + Math.random() * 170;
    for (const delay of [0, 0.52]) {
      const start = ctx.currentTime + delay;
      const call = ctx.createOscillator();
      call.type = 'triangle';
      call.frequency.setValueAtTime(pitch * 0.8, start);
      call.frequency.exponentialRampToValueAtTime(pitch * (1.42 - delay * 0.3), start + 0.09);
      call.frequency.exponentialRampToValueAtTime(pitch * 0.91, start + 0.34);
      call.frequency.exponentialRampToValueAtTime(pitch * 0.69, start + 0.43);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.062 * level, start + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      call.connect(gain).connect(sea);
      call.start(start);
      call.stop(start + 0.46);
    }
  }

  private distantThunder(ctx: AudioContext, bus: AudioNode, noise: AudioBuffer, level: number) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = 0.46;
    const rumble = ctx.createBiquadFilter();
    rumble.type = 'lowpass';
    rumble.Q.value = 2.5;
    const start = ctx.currentTime;
    rumble.frequency.setValueAtTime(145, start);
    rumble.frequency.exponentialRampToValueAtTime(46, start + 5);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(1.9 * level, start + 0.34);
    gain.gain.linearRampToValueAtTime(0.58 * level, start + 1.1);
    gain.gain.linearRampToValueAtTime(1.24 * level, start + 1.68);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 5.6);
    source.connect(rumble).connect(gain).connect(bus);
    source.start(start, Math.random() * 0.25);
    source.stop(start + 5.7);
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
