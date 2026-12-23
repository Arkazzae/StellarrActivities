/**
 * The album gallery on shared storage. The host saves every finished album of
 * a match as one JSON record (pages, authors, sentences) plus one stored file
 * per drawing; everybody in the room reads the list and opens the albums.
 * Without the `storage.shared` grant, or on a host that keeps no shared
 * files, the gallery is simply not offered. Nothing here ever logs: failures
 * travel back to the caller as errors and the UI shows them.
 */
import type { SharedStorage } from "@stellarr/sdk";
import { revealOrder } from "../net/reveal.ts";
import { pageKey } from "../net/protocol.ts";
import type { Game, Picture } from "../net/game.ts";
import type { Bits } from "../net/image.ts";
import type { AlbumKind, ModeId, TaskKind } from "../game/types.ts";
import type { JsonValue } from "./types.ts";

/** Every gallery record lives under this key prefix. */
const PREFIX = "gallery/";
/** The frame carries four file transfers at once; uploads go in batches this size. */
const BATCH = 4;

export interface GalleryPage {
  kind: TaskKind;
  author: string;
  /** A sentence or a caption, when the page carries one. */
  text?: string;
  /** The stored file with the drawing, when the page carries one. */
  file?: string;
  mime?: string;
}

export interface GalleryAlbum {
  key: string;
  revision: number;
  v: 1;
  mode: ModeId;
  kind: AlbumKind;
  /** The album owner's name at save time. */
  owner: string;
  /** The host who saved, by name. */
  savedBy: string;
  savedAt: number;
  pages: GalleryPage[];
}

/** Whether this session may show the gallery at all. */
export function galleryAvailable(game: Game): boolean {
  return !!game.session.storage && game.session.capabilities.includes("storage");
}

/** Whether drawings can travel: reading needs only `storage`, saving also `storage.files`. */
export function galleryFilesAvailable(game: Game): boolean {
  return galleryAvailable(game) && game.session.capabilities.includes("storage.files");
}

/** The albums of the finished match, in reveal order, without duplicates. */
export function shownAlbums(game: Game): number[] {
  const match = game.state.match;
  if (!match) return [];
  return [...new Set(revealOrder(match.plan).map((step) => step.album))];
}

function randomSuffix(): string {
  return (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/[^a-z0-9]/gi, "").slice(0, 8);
}

function parseAlbum(key: string, revision: number, value: unknown): GalleryAlbum | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (v.v !== 1 || typeof v.mode !== "string") return null;
  if (!Array.isArray(v.pages)) return null;
  const pages: GalleryPage[] = [];
  for (const raw of v.pages) {
    if (typeof raw !== "object" || raw === null) return null;
    const page = raw as Record<string, unknown>;
    if (typeof page.kind !== "string" || typeof page.author !== "string") return null;
    const out: GalleryPage = { kind: page.kind as TaskKind, author: page.author };
    if (typeof page.text === "string") out.text = page.text;
    if (typeof page.file === "string") out.file = page.file;
    if (typeof page.mime === "string") out.mime = page.mime;
    pages.push(out);
  }
  return {
    key,
    revision,
    v: 1,
    mode: v.mode as ModeId,
    kind: (typeof v.kind === "string" ? v.kind : "chain") as AlbumKind,
    owner: typeof v.owner === "string" ? v.owner : "?",
    savedBy: typeof v.savedBy === "string" ? v.savedBy : "?",
    savedAt: typeof v.savedAt === "number" ? v.savedAt : 0,
    pages,
  };
}

/** Every saved album, newest first. */
export async function listGallery(storage: SharedStorage): Promise<GalleryAlbum[]> {
  const albums: GalleryAlbum[] = [];
  let after: string | null = null;
  // Keys sort by the save timestamp and pages only run forwards, so the newest albums are on the last page.
  do {
    const page: Awaited<ReturnType<SharedStorage["records"]["list"]>> = await storage.records.list({ prefix: PREFIX, limit: 100, after });
    for (const record of page.items) {
      const album = parseAlbum(record.key, record.revision, record.value);
      if (album) albums.push(album);
    }
    after = page.next;
  } while (after);
  return albums.reverse();
}

/**
 * Save every shown album of the finished match. Each drawing becomes one
 * stored file, each album one record pointing at them. Pages nobody handed in
 * stay empty; pages whose drawing never reached this tab are counted in
 * `missing` and saved without their file. When a write fails, what was already
 * stored is taken back, so a second try does not leave the albums twice.
 */
export async function saveMatch(game: Game, onProgress?: (done: number, total: number) => void): Promise<{ albums: number; missing: number }> {
  const storage = game.session.storage;
  const match = game.state.match;
  if (!storage || !match) throw new Error("No shared storage or no finished match.");
  const albums = shownAlbums(game);

  const uploads: { page: GalleryPage; picture: Picture; album: number }[] = [];
  const built: { album: number; pages: GalleryPage[]; plan: (typeof match.plan.albums)[number] }[] = [];
  let missing = 0;
  for (const album of albums) {
    const plan = match.plan.albums[album];
    const pages: GalleryPage[] = [];
    for (let p = 0; p < plan.kinds.length; p++) {
      const key = pageKey({ album, page: p });
      const page: GalleryPage = { kind: plan.kinds[p], author: match.players[plan.authors[p]]?.name ?? "?" };
      const text = game.state.texts[key];
      if (text) page.text = text;
      const picture = game.pictures.get(key);
      if (picture) uploads.push({ page, picture, album });
      else if (!text && !game.state.empty.includes(key)) missing++;
      pages.push(page);
    }
    built.push({ album, pages, plan });
  }

  const keys: string[] = [];
  try {
    let done = 0;
    for (let i = 0; i < uploads.length; i += BATCH) {
      const batch = uploads.slice(i, i + BATCH);
      // Every transfer of the batch settles first: one that lands after another failed must be known to be taken back.
      const results = await Promise.allSettled(batch.map(async ({ page, picture, album }) => {
        const file = await storage.files.put(new Blob([picture.bytes as BlobPart], { type: picture.mime }),
          { name: `doodle-drift-${match.plan.mode}-album${album}.${picture.mime.split("/")[1] ?? "img"}` });
        page.file = file.id;
        page.mime = file.type;
      }));
      const failure = results.find((result) => result.status === "rejected");
      if (failure) throw failure.reason;
      done += batch.length;
      onProgress?.(done, uploads.length);
    }

    for (const { pages, plan } of built) {
      const value = {
        v: 1,
        mode: match.plan.mode,
        kind: plan.kind,
        owner: match.players[plan.owner]?.name ?? "?",
        savedBy: game.session.context.me.name,
        savedAt: Date.now(),
        pages: JSON.parse(JSON.stringify(pages)) as GalleryPage[],
      };
      const key = `${PREFIX}${value.savedAt.toString(36)}-${randomSuffix()}`;
      await storage.records.set(key, value as unknown as JsonValue);
      keys.push(key);
    }
  } catch (error) {
    await Promise.allSettled(keys.map((key) => storage.records.delete(key)));
    await Promise.allSettled(uploads.flatMap(({ page }) => (page.file ? [storage.files.delete(page.file)] : [])));
    throw error;
  }
  return { albums: keys.length, missing };
}

/** The bytes of a page's drawing, ready for `bitmapOf`; null when the page has none. */
export async function pageBits(storage: SharedStorage, page: GalleryPage): Promise<Bits | null> {
  if (!page.file) return null;
  const blob = await storage.files.get(page.file);
  return { hash: page.file, mime: page.mime ?? blob.type, bytes: new Uint8Array(await blob.arrayBuffer()) };
}

/** The first page of an album that carries a drawing, for its cover. */
export function coverPage(album: GalleryAlbum): GalleryPage | null {
  return album.pages.find((page) => page.file) ?? null;
}

/** Remove an album: its record first, then its drawings. One gone file does not stop the rest. */
export async function deleteAlbum(storage: SharedStorage, album: GalleryAlbum): Promise<void> {
  await storage.records.delete(album.key);
  await Promise.all(album.pages.flatMap((page) =>
    page.file ? [storage.files.delete(page.file).catch(() => undefined)] : []));
}
