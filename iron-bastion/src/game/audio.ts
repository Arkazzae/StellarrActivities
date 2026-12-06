import type { GameAudioEvent } from './types.ts';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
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
