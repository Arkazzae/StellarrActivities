/**
 * Game sounds, as in Multiversal Chess: a recorded piece move (public/audio/chess-move.ogg)
 * and a synthesised capture made of three band-passed noise knocks. Everything plays through
 * one gain node, so volume and mute apply everywhere. Chaos cards and the end of a game add short
 * square-wave jingles, as an arcade machine would. Stellarr's per-listener Game audio slider
 * scales that gain on top of the player's own volume.
 */

let context: AudioContext | null = null;
let output: GainNode | null = null;
let enabled = true;
let volume = 0.8;
/** Stellarr's Game audio level for this listener, 0–1. */
let hostVolume = 1;
let moveSample: AudioBuffer | null = null;
let loading: Promise<void> | null = null;

function audio(): { context: AudioContext; output: GainNode } | null {
  if (!context) {
    try {
      context = new AudioContext();
      output = context.createGain();
      output.gain.value = gain();
      output.connect(context.destination);
    } catch {
      context = null;
      return null;
    }
  }
  return context && output ? { context, output } : null;
}

function gain(): number {
  return enabled ? volume * hostVolume : 0;
}

export function setHostVolume(level: number): void {
  hostVolume = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 1));
  if (output) output.gain.value = gain();
}

export function setSoundsEnabled(on: boolean): void {
  enabled = on;
  if (output) output.gain.value = gain();
}

export function setVolume(percent: number): void {
  volume = Math.max(0, Math.min(100, percent)) / 100;
  if (output) output.gain.value = gain();
}

/** Browsers start audio suspended until a user gesture; call from any click handler. */
export function resumeAudio(): void {
  const a = audio();
  if (a?.context.state === "suspended") void a.context.resume();
  void preloadSounds();
}

export function preloadSounds(url = "audio/chess-move.ogg"): Promise<void> {
  if (loading) return loading;
  const a = audio();
  if (!a) return Promise.resolve();
  loading = fetch(url)
    .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(url))))
    .then((bytes) => a.context.decodeAudioData(bytes))
    .then((buffer) => { moveSample = buffer; })
    .catch(() => undefined); // Without the sample a move falls back to a synthesised knock.
  return loading;
}

/** A band-passed noise burst that decays exponentially: one wooden knock. */
function noise(c: AudioContext, destination: AudioNode, duration: number, gainPeak: number, frequency: number, q = 1.5, startAt = 0): void {
  const rate = c.sampleRate;
  const length = Math.max(1, Math.floor(rate * duration));
  const buffer = c.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const source = c.createBufferSource();
  source.buffer = buffer;
  const filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const gain = c.createGain();
  const t0 = c.currentTime + startAt;
  gain.gain.setValueAtTime(gainPeak, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  source.connect(filter).connect(gain).connect(destination);
  source.start(t0);
  source.stop(t0 + duration + 0.05);
}

export function soundMove(): void {
  const a = audio();
  if (!enabled || !a) return;
  if (moveSample) {
    const source = a.context.createBufferSource();
    source.buffer = moveSample;
    source.connect(a.output);
    source.start();
  } else {
    noise(a.context, a.output, 0.06, 0.55, 1000, 2);
    noise(a.context, a.output, 0.04, 0.25, 400, 1, 0.025);
  }
}

export function soundCapture(): void {
  const a = audio();
  if (!enabled || !a) return;
  noise(a.context, a.output, 0.1, 0.75, 700, 2);
  noise(a.context, a.output, 0.07, 0.4, 300, 1, 0.03);
  noise(a.context, a.output, 0.05, 0.2, 150, 1, 0.07);
}

/** A move on the board: a piece taken, or a piece moved. */
export function playMoveSound(move: { captured?: string }): void {
  if (move.captured) soundCapture();
  else soundMove();
}

/** A run of square-wave notes: [frequency in Hz, length in seconds], one after another. */
function chip(notes: readonly (readonly [number, number])[], peak = 0.09): void {
  const a = audio();
  if (!enabled || !a) return;
  let at = a.context.currentTime;
  for (const [frequency, length] of notes) {
    const oscillator = a.context.createOscillator();
    oscillator.type = "square";
    oscillator.frequency.value = frequency;
    const level = a.context.createGain();
    level.gain.setValueAtTime(peak, at);
    level.gain.setValueAtTime(peak, at + length * 0.6);
    level.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(level).connect(a.output);
    oscillator.start(at);
    oscillator.stop(at + length + 0.02);
    at += length;
  }
}

/** The game stops for a Chaos draft. */
export const soundDraft = (): void => chip([[392, 0.07], [523, 0.07], [659, 0.07], [784, 0.16]]);
/** A card is turned over. */
export const soundCard = (): void => chip([[659, 0.05], [988, 0.12]]);
/** A card in play takes effect. */
export const soundEffect = (): void => chip([[880, 0.05], [1175, 0.05], [1568, 0.1]], 0.07);
export const soundWin = (): void => chip([[523, 0.09], [659, 0.09], [784, 0.09], [1047, 0.12], [784, 0.08], [1047, 0.3]]);
export const soundLoss = (): void => chip([[392, 0.14], [370, 0.14], [349, 0.14], [262, 0.36]]);
export const soundDraw = (): void => chip([[523, 0.12], [523, 0.12], [494, 0.28]]);
