/**
 * The Stellarr session. Inside Stellarr (or `stellarr dev`) the host serves its SDK at
 * /_stellarr/sdk/v1.js and the activity joins the room through it. Opened any other way (plain
 * `vite dev`, a static host) a local stand-in gives a solo room with the same surface, so the
 * farm always stays playable alone and the shared code path never forks.
 */

import type { DevSession, JsonValue, Participant } from '@stellarr/sdk';
import type { FarmSnapshot } from './codec.ts';

/** The shared room state: the campaign phase, each seat's script and the host's failover mirror. */
export type RoomState = {
  phase: 'lobby' | 'running';
  worldSize: number;
  /** Each seated player's current script, keyed by participant id. */
  scripts: Record<string, string>;
  /** The compact farm snapshot the host keeps for failover and late joiners. */
  snapshot: FarmSnapshot | null;
  /** Mirror of the shared tech tree for the UI and for a host that takes over. */
  purchased: string[];
  /** droneId → participant id of the seat that owns the drone. */
  droneOwners: Record<string, string>;
  elapsedSeconds: number;
};

export type Session = DevSession<RoomState>;

const SDK_URL = '/_stellarr/sdk/v1.js';

let current: Session | null = null;
let local = false;

export function session(): Session {
  if (!current) throw new Error('The Stellarr session is not connected yet.');
  return current;
}

export function inStellarr(): boolean {
  return !!current && !local;
}

export async function connectSession(initialState: RoomState): Promise<Session> {
  if (current) return current;
  if (window.parent !== window) {
    try {
      const sdk = (await import(/* @vite-ignore */ SDK_URL)) as {
        connect: (options: { initialState: RoomState }) => Promise<Session>;
      };
      current = await sdk.connect({ initialState });
      return current;
    } catch (error) {
      console.warn('Stellarr session unavailable, playing solo.', error);
    }
  }
  local = true;
  current = localSession(initialState);
  return current;
}

function observable<T>(initial: T) {
  let value = initial;
  const listeners = new Set<(value: T) => void>();
  return {
    get: () => value,
    subscribe(listener: (value: T) => void) {
      listeners.add(listener);
      listener(value);
      return () => { listeners.delete(listener); };
    },
    set(next: T) {
      value = next;
      for (const listener of listeners) listener(value);
    },
  };
}

/** One player alone: commands are decided on the spot by the same handlers the room uses. */
function localSession(initialState: RoomState): Session {
  const me: Participant = { id: 'local-player', name: 'Ty', avatar: null, connected: true };
  const device = window.matchMedia?.('(pointer: coarse)').matches
    ? (Math.min(screen.width, screen.height) >= 600 ? 'tablet' : 'phone')
    : 'desktop';
  let state: RoomState = structuredClone(initialState);
  let revision = 1;
  const stateListeners = new Set<(state: RoomState, revision: number) => void>();
  const handlers = new Map<string, Parameters<Session['commands']['handle']>[1]>();
  const privateNotes: Record<string, JsonValue> = {};
  const assignment = observable<JsonValue>(null);
  const publish = (patch: Partial<RoomState> | void | undefined) => {
    if (!patch) return;
    state = { ...state, ...patch } as RoomState;
    revision++;
    for (const listener of stateListeners) listener(structuredClone(state), revision);
  };
  const unsupported = () => Promise.reject(new Error('Not available offline.'));
  const fake = {
    context: { standalone: true, launchMode: 'personal', sessionId: 'local', me, place: null, locale: navigator.language, device },
    limits: { stateBytes: 262_144, messageBytes: 65_536, writesPerSecond: 32, messagesPerSecond: 96, graceSeconds: 10, emptySeconds: 120, maxParticipants: 1 },
    capabilities: [],
    now: () => Date.now(),
    close: () => Promise.resolve(),
    connection: observable<'connected' | 'reconnecting' | 'closed'>('connected'),
    theme: observable({ mode: 'dark', colors: { background: '#0e0f0c', surface: '#151a16', text: '#eeebdf', muted: '#a9ad9c', accent: '#d4a446', border: '#2a302a' } }),
    locale: observable(navigator.language),
    device: observable(device),
    progress: {
      load: () => Promise.resolve({ revision: 0, data: null }),
      save: () => Promise.resolve(1),
    },
    media: {
      volume: observable(1),
      microphoneLevel: { open: unsupported },
      cameraTile: { mount: unsupported },
      embed: { mount: unsupported },
    },
    participants: observable([me]),
    send: () => false,
    on: () => () => undefined,
    state: {
      get: () => structuredClone(state),
      subscribe(listener: (state: RoomState, revision: number) => void) {
        stateListeners.add(listener);
        listener(structuredClone(state), revision);
        return () => { stateListeners.delete(listener); };
      },
      async set(change: Partial<RoomState> | ((current: RoomState) => Partial<RoomState> | void)) {
        const patch = typeof change === 'function' ? change(structuredClone(state)) : change;
        if (patch === undefined) return undefined;
        publish(patch);
        return revision;
      },
    },
    seats: Object.assign(observable([me.id]), { claim: () => Promise.resolve(), release: () => Promise.resolve() }),
    assignments: Object.assign(assignment, { checkpoint: () => Promise.resolve({ revision, state, assignments: { ...privateNotes } }) }),
    host: Object.assign(observable<string | null>(me.id), { transfer: () => Promise.resolve() }),
    commands: {
      handle(kind: string, handler: Parameters<Session['commands']['handle']>[1]) {
        handlers.set(kind, handler);
        return () => { handlers.delete(kind); };
      },
      async submit(kind: string, data: JsonValue) {
        const handler = handlers.get(kind);
        if (!handler) throw Object.assign(new Error(`No handler for ${kind}.`), { status: 404 });
        const decision = await handler(data, { id: crypto.randomUUID(), from: me.id }, structuredClone(state), { assignments: { ...privateNotes } });
        if (decision?.assignments) {
          for (const [id, value] of Object.entries(decision.assignments)) {
            if (value === null) delete privateNotes[id];
            else privateNotes[id] = value;
          }
          assignment.set(privateNotes[me.id] ?? null);
        }
        publish(decision?.patch);
        return decision?.result;
      },
    },
  };
  return fake as unknown as Session;
}