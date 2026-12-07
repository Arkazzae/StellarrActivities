import type { GameEngine } from './engine.ts';
import type { PartId } from './parts.ts';
import { TANK_CLASSES, TILE_SIZE, VIEW_HEIGHT, VIEW_WIDTH } from './types.ts';
import type { GameAudioEvent } from './types.ts';

/** What the engine sounds need from one frame of the game. */
export interface EngineAudioState {
  /** False in menus, pause, the dock, or with the own tank down: the engines fall silent. */
  active: boolean;
  /** The own tank's speed as a share of its top speed, 0..1 (more while dashing). */
  load: number;
  /** Dash or turbo: a short rev on top of the load. */
  rev: boolean;
  drive: PartId;
  /** 0..1 loudness of the other tanks moving near the listener. */
  crowd: number;
}

/**
 * The continuous engine layer: one diesel voice for the own tank and one
 * shared bed for every other tank in earshot. Built once on the first
 * active frame; afterwards each frame only ramps AudioParams.
 */
interface EngineVoices {
  bus: GainNode;
  // Own tank.
  low: OscillatorNode;
  mid: OscillatorNode;
  tone: BiquadFilterNode;
  chugLfo: OscillatorNode;
  chugDepth: GainNode;
  chugAmp: GainNode;
  hissFilter: BiquadFilterNode;
  hissGain: GainNode;
  ownGain: GainNode;
  whine: OscillatorNode;
  whineGain: GainNode;
  // Other tanks.
  bedLow: OscillatorNode;
  bedHigh: OscillatorNode;
  bedFilter: BiquadFilterNode;
  bedNoiseGain: GainNode;
  bedGain: GainNode;
}

/** Idle and full-throttle firing frequency of the own diesel, in Hz. */
const ENGINE_IDLE_HZ = 38;
const ENGINE_FULL_HZ = 64;
/** Own engine level at idle and at full throttle; shots peak around 0.11-0.19. */
const ENGINE_IDLE_GAIN = 0.024;
const ENGINE_FULL_GAIN = 0.05;
/** The far-tanks bed never gets louder than this. */
const BED_MAX_GAIN = 0.032;
/** Tanks further than this from the listener are not heard. */
const EARSHOT = TILE_SIZE * 13;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private loopNoise: AudioBuffer | null = null;
  private voices: EngineVoices | null = null;
  private muted = false;
  /** Own tank position and sim time last frame, for its speed. */
  private lastOwn: { id: number; x: number; y: number; t: number } | null = null;
  private smoothLoad = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    if (next) this.silenceEngines(0.03);
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Once per rendered frame: reads the own tank and the tanks around the
   * camera from the engine and steers the engine voices. Never throws.
   */
  public tickEngines(engine: GameEngine, open: boolean): void {
    try {
      this.updateEngines(this.sampleEngines(engine, open));
    } catch {
      // Audio is a garnish: a failing node must never stop the game loop.
    }
  }

  /** Reduce one engine frame to the handful of numbers the voices follow. */
  public sampleEngines(engine: GameEngine, open: boolean): EngineAudioState {
    const quiet: EngineAudioState = { active: false, load: 0, rev: false, drive: 'drive_diesel', crowd: 0 };
    if (!open || engine.phase !== 'playing') {
      this.lastOwn = null;
      return quiet;
    }

    // The own tank: the solo player, or the crew tank this peer drives.
    let ownId = -1;
    let x = 0;
    let y = 0;
    let top = 1;
    let rev = false;
    let drive: PartId = 'drive_diesel';
    let alive = false;
    const focused = engine.focusedUnitId !== null ? engine.units.find((u) => u.id === engine.focusedUnitId) : undefined;
    if (focused) {
      alive = focused.aiState !== 'ko' && !(focused.crew && focused.crew.respawnTimer > 0);
      ownId = focused.id;
      x = focused.x;
      y = focused.y;
      top = Math.max(1, TANK_CLASSES.assault.speed);
      rev = focused.dashTimer > 0;
      drive = focused.crew?.workshop.loadout.drive ?? 'drive_diesel';
    } else {
      const p = engine.player;
      alive = p.hp > 0 && p.respawnTimer <= 0;
      ownId = 0;
      x = p.x;
      y = p.y;
      top = Math.max(1, TANK_CLASSES[p.tankClass].speed * engine.playerMods.speedFactor);
      rev = p.dashTimer > 0 || p.turboTimer > 0;
      drive = engine.workshop.loadout.drive;
    }

    let load = 0;
    const t = engine.simTime;
    if (this.lastOwn && this.lastOwn.id === ownId && t > this.lastOwn.t) {
      const dist = Math.hypot(x - this.lastOwn.x, y - this.lastOwn.y);
      // A respawn teleport is not throttle.
      if (dist < TILE_SIZE * 2) load = Math.min(1.6, dist / (t - this.lastOwn.t) / top);
    }
    if (!this.lastOwn || t !== this.lastOwn.t) {
      // Smooth over frame jitter so the pitch glides instead of stepping.
      this.smoothLoad += (load - this.smoothLoad) * 0.25;
      this.lastOwn = { id: ownId, x, y, t };
    }

    // Everyone else in earshot: closer and moving tanks count more.
    const lx = engine.camX + VIEW_WIDTH / 2;
    const ly = engine.camY + VIEW_HEIGHT / 2;
    let crowd = 0;
    for (const u of engine.units) {
      if (u.id === ownId || u.aiState === 'ko') continue;
      const d = Math.hypot(u.x - lx, u.y - ly);
      if (d >= EARSHOT) continue;
      const motion = u.aiState === 'telegraph' ? 0.35 : u.aiState === 'recover' ? 0.6 : 1;
      const near = 1 - d / EARSHOT;
      crowd += motion * near * near;
    }

    return {
      active: alive,
      load: Math.max(0, this.smoothLoad),
      rev,
      drive,
      // Saturates: three close tanks are about as loud as a whole column.
      crowd: 1 - Math.exp(-crowd * 0.7),
    };
  }

  /** Steer the engine voices toward one frame's state. */
  public updateEngines(state: EngineAudioState): void {
    if (this.muted) {
      this.silenceEngines(0.03);
      return;
    }
    if (!state.active && state.crowd <= 0) {
      this.silenceEngines(0.06);
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    const v = this.voices ?? this.buildEngineVoices(ctx);
    if (!v) return;
    const now = ctx.currentTime;
    const glide = (param: AudioParam, value: number, tc = 0.09) => param.setTargetAtTime(value, now, tc);

    // Drive colour: the turbodiesel sits a little higher, the turbine screams.
    const pitchMult = state.drive === 'drive_turbodiesel' ? 1.12 : state.drive === 'drive_turbine' ? 1.2 : 1;
    const load = Math.min(1, state.load);
    const over = Math.max(0, state.load - 1);
    const revBoost = state.rev ? 1.3 : 1;
    const f0 = (ENGINE_IDLE_HZ + (ENGINE_FULL_HZ - ENGINE_IDLE_HZ) * load) * pitchMult * revBoost * (1 + over * 0.2);

    if (state.active) {
      glide(v.low.frequency, f0, state.rev ? 0.05 : 0.12);
      glide(v.mid.frequency, f0 * 2.02, state.rev ? 0.05 : 0.12);
      // Four-stroke chug: the cylinder rhythm runs at half the firing tone.
      glide(v.chugLfo.frequency, f0 / 4.2, 0.15);
      glide(v.chugDepth.gain, 0.34 - load * 0.16, 0.2);
      glide(v.tone.frequency, 240 + load * 620 + (state.rev ? 420 : 0), 0.1);
      glide(v.hissFilter.frequency, 220 + load * 380, 0.12);
      glide(v.hissGain.gain, 0.25 + load * 0.45 + (state.rev ? 0.3 : 0), 0.1);
      const level = ENGINE_IDLE_GAIN + (ENGINE_FULL_GAIN - ENGINE_IDLE_GAIN) * load + (state.rev ? 0.02 : 0);
      glide(v.ownGain.gain, level, 0.08);
      const turbine = state.drive === 'drive_turbine';
      glide(v.whine.frequency, (turbine ? 900 : 2100) + load * (turbine ? 1100 : 600), 0.2);
      glide(v.whineGain.gain, turbine ? 0.006 + load * 0.008 : state.drive === 'drive_turbodiesel' ? load * 0.0025 : 0, 0.2);
    } else {
      glide(v.ownGain.gain, 0, 0.06);
      glide(v.whineGain.gain, 0, 0.06);
    }

    glide(v.bedGain.gain, BED_MAX_GAIN * state.crowd, 0.35);
    glide(v.bedLow.frequency, 46 + state.crowd * 10, 0.5);
    glide(v.bedHigh.frequency, 69 + state.crowd * 14, 0.5);
    glide(v.bedFilter.frequency, 260 + state.crowd * 160, 0.5);
    glide(v.bus.gain, 1, 0.05);
  }

  /** Fade the whole engine layer out; the voices keep running at zero. */
  private silenceEngines(tc: number): void {
    const v = this.voices;
    if (!v || !this.ctx) return;
    v.bus.gain.setTargetAtTime(0, this.ctx.currentTime, tc);
  }

  private buildEngineVoices(ctx: AudioContext): EngineVoices | null {
    if (!this.loopNoise) {
      // Two seconds of brown-ish noise, looped: rumble without a hiss edge.
      const length = Math.floor(ctx.sampleRate * 2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
        data[i] = last * 3.2;
      }
      this.loopNoise = buffer;
    }

    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(ctx.destination);

    // Own diesel: saw fundamental + square octave through a lowpass, amplitude
    // chopped by a slow LFO for the cylinder chug, plus filtered rumble noise.
    const ownGain = ctx.createGain();
    ownGain.gain.value = 0;
    ownGain.connect(bus);
    const chugAmp = ctx.createGain();
    chugAmp.gain.value = 0.7;
    chugAmp.connect(ownGain);
    const chugLfo = ctx.createOscillator();
    chugLfo.type = 'sine';
    chugLfo.frequency.value = ENGINE_IDLE_HZ / 4.2;
    const chugDepth = ctx.createGain();
    chugDepth.gain.value = 0.3;
    chugLfo.connect(chugDepth);
    chugDepth.connect(chugAmp.gain);

    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 260;
    tone.Q.value = 1.6;
    tone.connect(chugAmp);
    const low = ctx.createOscillator();
    low.type = 'sawtooth';
    low.frequency.value = ENGINE_IDLE_HZ;
    const lowGain = ctx.createGain();
    lowGain.gain.value = 0.8;
    low.connect(lowGain);
    lowGain.connect(tone);
    const mid = ctx.createOscillator();
    mid.type = 'square';
    mid.frequency.value = ENGINE_IDLE_HZ * 2.02;
    const midGain = ctx.createGain();
    midGain.gain.value = 0.22;
    mid.connect(midGain);
    midGain.connect(tone);

    const hiss = ctx.createBufferSource();
    hiss.buffer = this.loopNoise;
    hiss.loop = true;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'bandpass';
    hissFilter.frequency.value = 240;
    hissFilter.Q.value = 0.8;
    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.3;
    hiss.connect(hissFilter);
    hissFilter.connect(hissGain);
    hissGain.connect(chugAmp);

    // Turbine whine / turbo whistle, off on the factory diesel.
    const whine = ctx.createOscillator();
    whine.type = 'sine';
    whine.frequency.value = 1200;
    const whineGain = ctx.createGain();
    whineGain.gain.value = 0;
    whine.connect(whineGain);
    whineGain.connect(ownGain);

    // Far tanks: two detuned low saws and rumble noise behind a dark lowpass,
    // slowly wavering so a column of tanks sounds like more than one engine.
    const bedGain = ctx.createGain();
    bedGain.gain.value = 0;
    bedGain.connect(bus);
    const bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass';
    bedFilter.frequency.value = 280;
    bedFilter.Q.value = 0.7;
    bedFilter.connect(bedGain);
    const bedLow = ctx.createOscillator();
    bedLow.type = 'sawtooth';
    bedLow.frequency.value = 46;
    const bedHigh = ctx.createOscillator();
    bedHigh.type = 'sawtooth';
    bedHigh.frequency.value = 69;
    const bedLowGain = ctx.createGain();
    bedLowGain.gain.value = 0.55;
    const bedHighGain = ctx.createGain();
    bedHighGain.gain.value = 0.3;
    bedLow.connect(bedLowGain);
    bedHigh.connect(bedHighGain);
    bedLowGain.connect(bedFilter);
    bedHighGain.connect(bedFilter);
    const waver = ctx.createOscillator();
    waver.type = 'sine';
    waver.frequency.value = 0.37;
    const waverDepth = ctx.createGain();
    waverDepth.gain.value = 2.5;
    waver.connect(waverDepth);
    waverDepth.connect(bedHigh.frequency);
    const bedNoise = ctx.createBufferSource();
    bedNoise.buffer = this.loopNoise;
    bedNoise.loop = true;
    bedNoise.playbackRate.value = 0.8;
    const bedNoiseGain = ctx.createGain();
    bedNoiseGain.gain.value = 0.45;
    bedNoise.connect(bedNoiseGain);
    bedNoiseGain.connect(bedFilter);

    for (const node of [low, mid, chugLfo, hiss, whine, bedLow, bedHigh, waver, bedNoise]) node.start();

    this.voices = {
      bus,
      low,
      mid,
      tone,
      chugLfo,
      chugDepth,
      chugAmp,
      hissFilter,
      hissGain,
      ownGain,
      whine,
      whineGain,
      bedLow,
      bedHigh,
      bedFilter,
      bedNoiseGain,
      bedGain,
    };
    return this.voices;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.45);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public play(event: GameAudioEvent): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;
    const weight = event.weight ?? 1;

    switch (event.type) {
      case 'shoot':
        this.playTone(ctx, now, 'sawtooth', 195 * jitter, 52, 0.09, 0.11 * weight);
        this.playNoise(ctx, now, 1150, 0.055, 0.075 * weight);
        break;
      case 'shoot_heavy':
        this.playTone(ctx, now, 'square', 280 * jitter, 46, 0.14, 0.15);
        this.playNoise(ctx, now, 1800, 0.085, 0.11);
        break;
      case 'brick_hit':
        this.playNoise(ctx, now, 680 * jitter, 0.075, 0.11 * weight);
        this.playTone(ctx, now, 'triangle', 145 * jitter, 48, 0.075, 0.08 * weight);
        break;
      case 'steel_ping':
        this.playTone(ctx, now, 'sine', 1320 * jitter, 980, 0.1, 0.085);
        this.playTone(ctx, now, 'triangle', 1980 * jitter, 1480, 0.075, 0.05);
        break;
      case 'explosion':
        this.playTone(ctx, now, 'sawtooth', 115 * jitter, 28, 0.26, 0.2);
        this.playNoise(ctx, now, 420, 0.24, 0.18);
        break;
      case 'barrel_blast':
        this.playTone(ctx, now, 'sawtooth', 95 * jitter, 22, 0.38, 0.26);
        this.playNoise(ctx, now, 320, 0.34, 0.24);
        break;
      case 'relay_destroy':
        this.playTone(ctx, now, 'sawtooth', 180, 26, 0.55, 0.26);
        this.playTone(ctx, now + 0.06, 'square', 640, 120, 0.32, 0.12);
        this.playNoise(ctx, now, 500, 0.42, 0.24);
        break;
      case 'player_hurt':
        this.playTone(ctx, now, 'sawtooth', 160, 42, 0.22, 0.2);
        this.playNoise(ctx, now, 520, 0.16, 0.15);
        break;
      case 'dash':
        this.playTone(ctx, now, 'triangle', 220, 520, 0.13, 0.1);
        this.playNoise(ctx, now, 1600, 0.11, 0.065);
        break;
      case 'sonar':
        this.playTone(ctx, now, 'sine', 740, 1180, 0.18, 0.11);
        this.playTone(ctx, now + 0.14, 'sine', 1180, 620, 0.34, 0.09);
        break;
      case 'pickup':
        this.playTone(ctx, now, 'triangle', 523.25, 523.25, 0.08, 0.12);
        this.playTone(ctx, now + 0.07, 'triangle', 659.25, 659.25, 0.08, 0.12);
        this.playTone(ctx, now + 0.14, 'triangle', 783.99, 880, 0.14, 0.13);
        break;
      case 'mortar_warn':
        this.playTone(ctx, now, 'sine', 340, 760, 0.34, 0.08);
        break;
      case 'emp':
        this.playTone(ctx, now, 'sawtooth', 880, 140, 0.3, 0.15);
        this.playTone(ctx, now, 'sine', 1200, 220, 0.34, 0.11);
        break;
      case 'thunder':
        this.playNoise(ctx, now, 180, 0.44, 0.11);
        this.playTone(ctx, now + 0.05, 'triangle', 74, 34, 0.42, 0.09);
        break;
      case 'sector_clear':
        this.playTone(ctx, now, 'triangle', 392, 392, 0.1, 0.14);
        this.playTone(ctx, now + 0.11, 'triangle', 523.25, 523.25, 0.1, 0.14);
        this.playTone(ctx, now + 0.22, 'triangle', 659.25, 659.25, 0.12, 0.14);
        this.playTone(ctx, now + 0.35, 'triangle', 783.99, 783.99, 0.28, 0.16);
        break;
      case 'gameover':
        this.playTone(ctx, now, 'sawtooth', 260, 195, 0.18, 0.15);
        this.playTone(ctx, now + 0.19, 'sawtooth', 195, 130, 0.22, 0.15);
        this.playTone(ctx, now + 0.42, 'sawtooth', 130, 68, 0.4, 0.17);
        break;
    }
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainPeak: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playNoise(
    ctx: AudioContext,
    startTime: number,
    cutoffHz: number,
    duration: number,
    gainPeak: number,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }
}
