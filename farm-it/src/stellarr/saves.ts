// Personal persistence: the campaign farm, the player's settings and their archipelago ledger ride
// session.progress in Stellarr (64 KiB, per account, across rooms, launch modes and devices), so
// the same campaign continues solo and on a voice channel. On a plain static host they fall back
// to localStorage, so a solo board still remembers its farm between visits.

import type { JsonValue } from '@stellarr/sdk';
import type { Session } from './sdk.ts';
import { decodeFarm, encodeFarm, type FarmSnapshot } from './codec.ts';
import type { Amounts } from './orders.ts';
import type { FarmState } from '../game/types.ts';

const KEY = 'farm-it:personal';

export type PersonalSettings = {
  muted: boolean;
  titleOrbit: boolean;
  timeScale: number;
  followDrone: boolean;
};

/** The archipelago ledger: orders already paid out, and crops owed to a closed campaign. */
export type CoopSave = {
  claimed: string[];
  pending: Amounts;
};

export type PersonalSave = {
  version: 1;
  farm: FarmSnapshot | null;
  /** The campaign script the player last ran, so a continued campaign keeps its code. */
  code: string | null;
  settings: PersonalSettings;
  coop: CoopSave;
};

export const DEFAULT_SETTINGS: PersonalSettings = {
  muted: false,
  titleOrbit: true,
  timeScale: 1,
  followDrone: false,
};

export class Saves {
  private readonly stellarr: Session | null;
  private revision = 0;
  private cache: PersonalSave | null = null;

  constructor(session: Session | null) {
    this.stellarr = session;
  }

  async load(): Promise<PersonalSave | null> {
    if (this.cache) return this.cache;
    if (this.stellarr) {
      try {
        const { data, revision } = await this.stellarr.progress.load();
        this.revision = revision;
        this.cache = validate(data);
        return this.cache;
      } catch (error) {
        console.warn('Farm It could not read its Stellarr save.', error);
        return null;
      }
    }
    try {
      const raw = localStorage.getItem(KEY);
      this.cache = raw ? validate(JSON.parse(raw) as JsonValue) : null;
    } catch (error) {
      console.warn('Farm It could not read its local save.', error);
      this.cache = null;
    }
    return this.cache;
  }

  async save(save: PersonalSave): Promise<void> {
    this.cache = save;
    if (this.stellarr) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          this.revision = await this.stellarr.progress.save(save, this.revision);
          return;
        } catch (error) {
          if ((error as { status?: number }).status !== 409) {
            console.warn('Farm It could not write its Stellarr save.', error);
            return;
          }
          // Another device wrote first: re-read the revision and try again.
          try {
            this.revision = (await this.stellarr.progress.load()).revision;
          } catch {
            return;
          }
        }
      }
      return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
    } catch (error) {
      console.warn('Farm It could not write its local save.', error);
    }
  }

  /** The stored campaign farm as a live FarmState, or null when no campaign was saved. */
  farmFrom(save: PersonalSave | null): FarmState | null {
    return save?.farm ? decodeFarm(save.farm) : null;
  }

  farmSave(farm: FarmState): FarmSnapshot {
    return encodeFarm(farm);
  }
}

/** Guards against a corrupt or old save: a wrong shape reads as no save at all. */
function validate(data: JsonValue): PersonalSave | null {
  if (typeof data !== 'object' || data === null) return null;
  const record = data as Record<string, unknown>;
  if (record.version !== 1) return null;
  const settings = record.settings;
  if (typeof settings !== 'object' || settings === null) return null;
  const settingsRecord = settings as Record<string, unknown>;
  const parsed: PersonalSettings = {
    muted: settingsRecord.muted === true,
    titleOrbit: settingsRecord.titleOrbit !== false,
    timeScale: typeof settingsRecord.timeScale === 'number' && settingsRecord.timeScale > 0 ? settingsRecord.timeScale : 1,
    followDrone: settingsRecord.followDrone === true,
  };
  let farm: FarmSnapshot | null = null;
  const snapshot = record.farm;
  if (typeof snapshot === 'object' && snapshot !== null) {
    const snap = snapshot as Record<string, unknown>;
    if (typeof snap.w === 'number' && snap.w >= 3 && Array.isArray(snap.g) && snap.g.length === snap.w * snap.w
      && Array.isArray(snap.d) && Array.isArray(snap.inv) && Array.isArray(snap.up) && typeof snap.s === 'object') {
      farm = snapshot as FarmSnapshot;
    }
  }
  return { version: 1, farm, settings: parsed, code: typeof record.code === 'string' ? record.code : null, coop: validateCoop(record.coop) };
}

/** Saves from before the archipelago carry no ledger; a broken one reads as empty. */
function validateCoop(data: unknown): CoopSave {
  const coop: CoopSave = { claimed: [], pending: {} };
  if (typeof data !== 'object' || data === null) return coop;
  const record = data as Record<string, unknown>;
  if (Array.isArray(record.claimed)) coop.claimed = record.claimed.filter((id): id is string => typeof id === 'string');
  if (typeof record.pending === 'object' && record.pending !== null) {
    for (const [item, amount] of Object.entries(record.pending as Record<string, unknown>)) {
      if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0) coop.pending[item] = Math.floor(amount);
    }
  }
  return coop;
}