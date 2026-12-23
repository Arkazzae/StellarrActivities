/**
 * Saved choices (settings, the bot screen, the language, statistics), kept in the player's
 * Stellarr progress: private to the account, the same in every room and on every device.
 *
 * The progress document is read once before the interface starts; stores read their part from
 * that snapshot synchronously. Writes update the snapshot at once and reach Stellarr shortly after,
 * coalesced. When another device has saved in the meantime, its copy is taken in first: parts not
 * changed here are adopted as they are, and the ones changed on both sides are merged.
 */

import type { ActivityState } from "@stellarr/sdk";
import { session } from "./sdk";

/** Bumped when a saved shape changes incompatibly; older documents are ignored. */
const VERSION = 1;
const SAVE_DELAY_MS = 800;

type Saved = Record<string, unknown>;

/** How a store takes in what another device saved. */
interface Part {
  /** Join both sides' changes; `base` is what they started from. Without it this device's copy wins. */
  merge?: (base: unknown, ours: unknown, theirs: unknown) => unknown;
  /** The value changed underneath the store: read it again. */
  adopt: () => void;
}

const parts = new Map<string, Part>();
let snapshot: Saved = {};
/** The document as this device last saw it saved. */
let base: Saved = {};
/** The parts changed here since then. */
let changed = new Set<string>();
let revision = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let saving: Promise<void> = Promise.resolve();

function contents(data: unknown): Saved {
  const saved = data as Saved | null;
  return saved && saved.v === VERSION ? { ...saved } : {};
}

/** Read the saved document; call once after connecting and before the stores load. */
export async function loadSaved(): Promise<void> {
  try {
    const loaded = await session().progress.load();
    revision = loaded.revision;
    base = contents(loaded.data);
    snapshot = { ...base };
  } catch (error) {
    console.warn("Could not load saved progress.", error);
  }
}

export function readSaved(key: string): unknown {
  return snapshot[key] ?? null;
}

export function writeSaved(key: string, value: unknown): void {
  snapshot = { ...snapshot, [key]: value };
  changed.add(key);
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, SAVE_DELAY_MS);
}

/** A store that wants to hear when another device changed its part. */
export function onSavedElsewhere(key: string, part: Part): void {
  parts.set(key, part);
}

function flush(): void {
  timer = null;
  saving = saving.then(save);
}

/** Take in the document another device saved. */
function takeIn(theirs: Saved): void {
  const before = snapshot;
  const next: Saved = { ...snapshot };
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(snapshot)])) {
    if (key === "v" || !(key in theirs)) continue;
    const merge = parts.get(key)?.merge;
    if (!changed.has(key)) next[key] = theirs[key];
    else if (merge) next[key] = merge(base[key] ?? null, snapshot[key], theirs[key]);
  }
  snapshot = next;
  base = theirs;
  for (const [key, part] of parts) if (next[key] !== before[key]) part.adopt();
}

async function save(): Promise<void> {
  for (let attempt = 0; attempt < 3 && changed.size; attempt++) {
    const sent = snapshot;
    const keys = changed;
    changed = new Set();
    try {
      revision = await session().progress.save({ ...sent, v: VERSION } as unknown as ActivityState, revision);
      base = sent;
      return;
    } catch (error) {
      // Not saved: these parts go with the next save.
      for (const key of keys) changed.add(key);
      if ((error as { status?: number }).status !== 409) {
        console.warn("Could not save progress.", error);
        return;
      }
      try {
        const latest = await session().progress.load();
        revision = latest.revision;
        takeIn(contents(latest.data));
      } catch (failure) {
        console.warn("Could not load saved progress.", failure);
        return;
      }
    }
  }
}
