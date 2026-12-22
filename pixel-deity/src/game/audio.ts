import type { SoundCue } from '../sim/sim.ts';

/** The least time between two cues of a kind: a battle is a clatter, not a wall of noise. */
const QUIET_MS: Readonly<Record<SoundCue['kind'], number>> = {
  brush: 75, splash: 75, hit: 90, spawn: 60, build: 140, bless: 120, peace: 400, war: 700, lightning: 200, explosion: 90, nuke: 300, omen: 1500,
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private readonly lastPlayed = new Map<SoundCue['kind'], number>();

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /** Play a cue of the world. `volume` is 0..1, already faded by distance. */
  playCue(cue: SoundCue, volume = 1): void {
    const loudness = volume * (cue.intensity ?? 1);
    if (loudness < 0.03) return;
    const nowMs = performance.now();
    if (nowMs - (this.lastPlayed.get(cue.kind) ?? -1e9) < QUIET_MS[cue.kind]) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lastPlayed.set(cue.kind, nowMs);
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = Math.min(1, loudness);
    out.connect(ctx.destination);

    const pitchJitter = 0.92 + Math.random() * 0.16;

    if (cue.kind === 'brush') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160 * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(95 * pitchJitter, now + 0.06);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (cue.kind === 'splash') {
      this.playNoiseBurst(ctx, out, now, 0.08, 1200 * pitchJitter, 0.06);
    } else if (cue.kind === 'spawn' || cue.kind === 'build') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime((cue.kind === 'spawn' ? 360 : 280) * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime((cue.kind === 'spawn' ? 680 : 440) * pitchJitter, now + 0.09);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (cue.kind === 'bless' || cue.kind === 'peace') {
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.05);
        gain.gain.setValueAtTime(0.07, now + idx * 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.28);
        osc.connect(gain).connect(out);
        osc.start(now + idx * 0.05);
        osc.stop(now + idx * 0.05 + 0.3);
      });
    } else if (cue.kind === 'war') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(196, now);
      osc.frequency.linearRampToValueAtTime(146.8, now + 0.32);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.36);
    } else if (cue.kind === 'lightning') {
      this.playNoiseBurst(ctx, out, now, 0.34, 2400, 0.2);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.36);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.4);
    } else if (cue.kind === 'explosion' || cue.kind === 'nuke') {
      const dur = cue.kind === 'nuke' ? 0.95 : 0.45;
      const vol = cue.kind === 'nuke' ? 0.28 : 0.16;
      this.playNoiseBurst(ctx, out, now, dur, cue.kind === 'nuke' ? 520 : 900, vol);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(cue.kind === 'nuke' ? 95 : 130, now);
      osc.frequency.exponentialRampToValueAtTime(24, now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    } else if (cue.kind === 'omen') {
      // Two bells a fifth apart that come in slowly and take their time to fade.
      for (const [freq, delay] of [[146.8, 0], [220, 0.35]] as const) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + delay);
        gain.gain.setValueAtTime(0.001, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.11, now + delay + 0.25);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 2.2);
        osc.connect(gain).connect(out);
        osc.start(now + delay);
        osc.stop(now + delay + 2.3);
      }
    } else if (cue.kind === 'hit') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(300 * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.045);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.055);
    }
  }

  private playNoiseBurst(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    duration: number,
    cutoffHz: number,
    volume: number
  ): void {
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / sampleCount, 1.5);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter).connect(gain).connect(out);
    src.start(startTime);
  }
}

export const soundEngine = new SoundEngine();
