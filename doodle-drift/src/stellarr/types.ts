import type { ActivityState, DevSession, Observable } from "@stellarr/sdk";

export type { ActivityContext, ActivityState, CommandDecision, DeviceClass, JsonValue, Observable,
  Participant, Unsubscribe } from "@stellarr/sdk";

export type CommandHandler<S extends ActivityState> = Parameters<DevSession<S>["commands"]["handle"]>[1];

// The offline preview implements only the parts of the host session used by this game.
// `storage` is optional: a real host grants it with the `storage.shared` permission.
export type Session<S extends ActivityState = ActivityState> =
  Omit<DevSession<S>, "theme" | "media" | "host" | "seats" | "assets" | "storage"> & {
    media: Pick<DevSession<S>["media"], "volume">;
    host: Observable<string | null>;
    seats: Observable<string[]>;
    storage?: DevSession<S>["storage"];
  };
