import { test } from "node:test";
import assert from "node:assert/strict";
import type { SharedStorage } from "@stellarr/sdk";
import { buildPlan, isTextKind } from "../game/plan.ts";
import type { Game } from "../net/game.ts";
import { pageKey } from "../net/protocol.ts";
import { listGallery, saveMatch, shownAlbums } from "./gallery.ts";

/** Shared storage in memory: pages in key order like the host's; `failAt` refuses that record write. */
function memory(failAt = Infinity) {
  const records = new Map<string, unknown>();
  const files = new Map<string, Blob>();
  let writes = 0;
  const storage = {
    records: {
      list: ({ prefix = "", after = null, limit = 50 }: { prefix?: string; after?: string | null; limit?: number }) => {
        const keys = [...records.keys()].filter((key) => key.startsWith(prefix) && (!after || key > after)).sort();
        const items = keys.slice(0, limit).map((key) => ({ key, revision: 1, value: records.get(key) }));
        return Promise.resolve({ items, next: keys.length > limit ? items.at(-1)!.key : null });
      },
      set: (key: string, value: unknown) => {
        if (++writes === failAt) return Promise.reject(new Error("quota"));
        records.set(key, value);
        return Promise.resolve(1);
      },
      delete: (key: string) => { records.delete(key); return Promise.resolve(); },
    },
    files: {
      put: (blob: Blob) => { const id = `f${files.size + 1}`; files.set(id, blob); return Promise.resolve({ id, type: blob.type }); },
      delete: (id: string) => { files.delete(id); return Promise.resolve(); },
    },
  };
  return { storage: storage as unknown as SharedStorage, records, files };
}

/** A finished three-player match in which every page was handed in. */
function finished(storage: SharedStorage): Game {
  const players = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), avatar: null }));
  const plan = buildPlan({ mode: "classic", tempo: "normal", length: "full" }, players.length, "seed");
  const texts: Record<string, string> = {};
  const pictures = new Map<string, unknown>();
  plan.albums.forEach((album, a) => album.kinds.forEach((kind, p) => {
    const key = pageKey({ album: a, page: p });
    if (isTextKind(kind)) texts[key] = `text ${key}`;
    else pictures.set(key, { hash: key, mime: "image/webp", bytes: new Uint8Array([1, 2, 3]) });
  }));
  return { session: { storage, context: { me: { name: "A" } } }, state: { match: { plan, players }, texts, empty: [] }, pictures } as unknown as Game;
}

test("a finished match is saved as one record per album and one file per drawing", async () => {
  const { storage, records, files } = memory();
  const game = finished(storage);
  const { albums, missing } = await saveMatch(game);
  assert.equal(albums, shownAlbums(game).length);
  assert.equal(missing, 0);
  assert.equal(records.size, albums);
  assert.equal(files.size, game.pictures.size);
  const saved = await listGallery(storage);
  assert.ok(saved.every((album) => album.pages.every((page) => page.text || files.has(page.file!))));
});

test("a save that fails half-way leaves nothing behind, so trying again does not double the albums", async () => {
  const { storage, records, files } = memory(2);
  const game = finished(storage);
  await assert.rejects(saveMatch(game), /quota/);
  assert.equal(records.size, 0);
  assert.equal(files.size, 0);
  const { albums } = await saveMatch(game);
  assert.equal((await listGallery(storage)).length, albums);
});

test("the gallery starts with the newest album however many there are", async () => {
  const { storage, records } = memory();
  const start = Date.UTC(2026, 11, 1);
  for (let i = 0; i < 250; i++) {
    const savedAt = start + i * 60_000;
    records.set(`gallery/${savedAt.toString(36)}-x`, { v: 1, mode: "classic", kind: "chain", owner: `${i}`, savedBy: "A", savedAt, pages: [] });
  }
  records.set("gallery/broken", { v: 2 });
  const albums = await listGallery(storage);
  assert.equal(albums.length, 250);
  assert.deepEqual(albums.slice(0, 3).map((album) => album.owner), ["249", "248", "247"]);
});
