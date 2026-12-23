import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The account's saved document, as Stellarr keeps it: a save on an old revision is refused. */
let server: { revision: number; data: Record<string, unknown> | null };
const progress = {
  load: vi.fn(async () => structuredClone(server)),
  save: vi.fn(async (data: Record<string, unknown>, revision: number) => {
    if (revision !== server.revision) throw Object.assign(new Error("Conflict"), { status: 409 });
    server = { revision: revision + 1, data: structuredClone(data) };
    return server.revision;
  }),
};
vi.mock("./sdk", () => ({ session: () => ({ progress }) }));

/** Another device saves these parts. */
const elsewhere = (parts: Record<string, unknown>) => {
  server = { revision: server.revision + 1, data: { v: 1, ...server.data, ...parts } };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.clearAllMocks();
  server = { revision: 1, data: { v: 1, sound: true, wins: 3 } };
});
afterEach(() => {
  vi.useRealTimers();
});

describe("saved choices", () => {
  it("are saved once after several changes", async () => {
    const storage = await import("./storage");
    await storage.loadSaved();
    storage.writeSaved("wins", 4);
    storage.writeSaved("wins", 5);
    await vi.runAllTimersAsync();
    expect(progress.save).toHaveBeenCalledTimes(1);
    expect(server.data).toMatchObject({ sound: true, wins: 5 });
  });

  it("keep what another device changed, and merge what both did", async () => {
    const storage = await import("./storage");
    await storage.loadSaved();
    const sound = vi.fn();
    const wins = vi.fn();
    storage.onSavedElsewhere("sound", { adopt: sound });
    storage.onSavedElsewhere("wins", { adopt: wins, merge: (base, ours, theirs) => (theirs as number) + (ours as number) - (base as number) });
    elsewhere({ sound: false, wins: 5 });
    storage.writeSaved("wins", 4);
    await vi.runAllTimersAsync();
    expect(server.data).toMatchObject({ sound: false, wins: 6 });
    expect(storage.readSaved("sound")).toBe(false);
    expect(storage.readSaved("wins")).toBe(6);
    expect(sound).toHaveBeenCalledTimes(1);
    expect(wins).toHaveBeenCalledTimes(1);
  });

  it("go out with the next change when a save fails", async () => {
    const storage = await import("./storage");
    await storage.loadSaved();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    progress.save.mockRejectedValueOnce(new Error("offline"));
    storage.writeSaved("wins", 4);
    await vi.runAllTimersAsync();
    expect(server.data).toMatchObject({ wins: 3 });
    storage.writeSaved("sound", false);
    await vi.runAllTimersAsync();
    expect(server.data).toMatchObject({ sound: false, wins: 4 });
    warn.mockRestore();
  });
});
