/**
 * The Stellarr session handshake.
 *
 * Inside Stellarr the host serves its SDK at /_stellarr/sdk/v1.js and the
 * activity joins through it: the launch locale picks the interface language
 * and `progress` stores the district checkpoint between visits. Opened any
 * other way — plain dev server, static host — there is no host, the game runs
 * standalone with the same code path minus persistence.
 */

import type { ActivityState, DevSession } from "@stellarr/sdk";

const SDK_URL = "/_stellarr/sdk/v1.js";

let session: DevSession<ActivityState> | null = null;
let revision = 0;
let connected = false;

/** Join the host session when present; standalone play returns null. */
export async function connectSession(): Promise<DevSession<ActivityState> | null> {
  if (session || connected) return session;
  connected = true;
  if (typeof window === "undefined" || window.parent === window) return null;
  try {
    const sdk = (await import(/* @vite-ignore */ SDK_URL)) as {
      connect: (options: { initialState?: ActivityState }) => Promise<DevSession<ActivityState>>;
    };
    session = await sdk.connect({});
    return session;
  } catch {
    session = null;
    return null;
  }
}

export function stellarrSession(): DevSession<ActivityState> | null {
  return session;
}

/** The host's stored checkpoint for this activity, when there is one. */
export async function loadProgress(): Promise<ActivityState | null> {
  if (!session) return null;
  try {
    const stored = await session.progress.load();
    revision = stored.revision;
    return stored.data;
  } catch {
    return null;
  }
}

/** Store the checkpoint; returns false when the host refuses (quota, offline). */
export async function saveProgress(data: ActivityState): Promise<boolean> {
  if (!session) return false;
  try {
    revision = await session.progress.save(data, revision);
    return true;
  } catch {
    return false;
  }
}

/** True once the game runs inside a Stellarr frame. */
export function inStellarr(): boolean {
  return session !== null;
}
