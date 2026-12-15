// Personal persistence: the campaign farm, the player's settings and their archipelago ledger ride
// session.progress in Stellarr (64 KiB, per account, across rooms, launch modes and devices), so
// the same campaign continues solo and on a voice channel. On a plain static host they fall back
// to localStorage, so a solo board still remembers its farm between visits.

import type { JsonValue } from '@stellarr/sdk';
import type { Session } from './sdk.ts';
import { decodeFarm, encodeFarm, isFarmSnapshot, isItemType, type FarmSnapshot } from './codec.ts';
import type { Amounts } from './orders.ts';
import type { FarmState } from '../game/types.ts';

const KEY = 'farm-it:personal';
export const CAMPAIGN_SPEEDS = [1, 2, 4] as const;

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
  /** The code in the campaign editor, so a continued campaign keeps its code. */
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

export type SaveIssue = 'read' | 'damaged' | 'conflict' | 'write' | 'size';

export class Saves {
  private readonly progress: Session['progress'] | null;
  private readonly report: (issue: SaveIssue | null) => void;
  private revision = 0;
  private stored: string | null = null;
  private state: 'unavailable' | 'damaged' | 'ready' = 'unavailable';
  private pending: PersonalSave | null = null;
  private writing: Promise<void> | null = null;

  constructor(session: Pick<Session, 'progress'> | null, report: (issue: SaveIssue | null) => void = () => {}) {
    this.progress = session?.progress ?? null;
    this.report = report;
  }

  async load(): Promise<PersonalSave | null> {
    try {
      let data: JsonValue;
      if (this.progress) {
        const loaded = await this.progress.load();
        this.revision = loaded.revision;
        data = loaded.data;
        this.stored = data === null ? null : JSON.stringify(data);
      } else {
        this.stored = localStorage.getItem(KEY);
        data = this.stored === null ? null : JSON.parse(this.stored);
      }
      const save = validate(data);
      // A failed read or an unknown version must never turn into a blank autosave.
      if (data === null || save) {
        this.state = 'ready';
        this.report(null);
      } else {
        const knownVersion = typeof data === 'object' && !Array.isArray(data) && data.version === 1;
        this.state = knownVersion ? 'damaged' : 'unavailable';
        this.report(knownVersion ? 'damaged' : 'read');
      }
      return save;
    } catch (error) {
      this.state = !this.progress && error instanceof SyntaxError ? 'damaged' : 'unavailable';
      this.report(this.damaged ? 'damaged' : 'read');
      console.warn('Farm It could not read its save.', error);
      return null;
    }
  }

  get damaged(): boolean {
    return this.state === 'damaged';
  }

  /** Only the menu's explicit confirmation may replace a damaged save. */
  confirmNewCampaign(): void {
    if (this.damaged) this.state = 'ready';
  }

  private conflict(): void {
    // The local simulation branched from an older campaign. Reusing the new revision
    // would silently roll back the other tab's farm, script and order payouts.
    this.state = 'unavailable';
    this.report('conflict');
  }

  async save(save: PersonalSave): Promise<void> {
    if (this.state !== 'ready') return;
    if (this.progress) {
      // Only one revision can be in flight. A newer complete snapshot supersedes
      // any waiting autosave, including one queued just before a campaign reset.
      this.pending = save;
      const progress = this.progress;
      this.writing ??= Promise.resolve().then(() => this.flush(progress));
      return this.writing;
    }
    try {
      if (localStorage.getItem(KEY) !== this.stored) return this.conflict();
      const raw = JSON.stringify(save);
      if (raw !== this.stored) localStorage.setItem(KEY, raw);
      this.stored = raw;
      this.report(null);
    } catch (error) {
      this.report('write');
      console.warn('Farm It could not write its local save.', error);
    }
  }

  private async flush(progress: Session['progress']): Promise<void> {
    try {
      while (this.pending && this.state === 'ready') {
        const save = this.pending;
        this.pending = null;
        const raw = JSON.stringify(save);
        try {
          if (raw !== this.stored) {
            this.revision = await progress.save(save, this.revision);
            this.stored = raw;
          }
          this.report(null);
        } catch (error) {
          const status = (error as { status?: number } | null)?.status;
          if (status === 409) return this.conflict();
          this.report(status === 413 ? 'size' : 'write');
          console.warn('Farm It could not write its Stellarr save.', error);
        }
      }
    } finally {
      this.writing = null;
    }
  }

  /** The stored campaign farm as a live FarmState, or null when no campaign was saved. */
  farmFrom(save: PersonalSave | null): FarmState | null {
    return save?.farm ? decodeFarm({ ...save.farm, ev: [] }) : null;
  }

  farmSave(farm: FarmState): FarmSnapshot {
    // Visual events belong to the live stream, never to the next play session.
    return { ...encodeFarm(farm), ev: [] };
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
    timeScale: CAMPAIGN_SPEEDS.find(speed => speed === settingsRecord.timeScale) ?? 1,
    followDrone: settingsRecord.followDrone === true,
  };
  const farm = record.farm;
  if (farm !== null && !isFarmSnapshot(farm)) return null;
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
      if (isItemType(item) && typeof amount === 'number' && Number.isSafeInteger(amount) && amount > 0) coop.pending[item] = amount;
    }
  }
  return coop;
}
