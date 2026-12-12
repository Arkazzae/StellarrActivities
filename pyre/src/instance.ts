// The chamber library the whole instance keeps. Every finished save is one
// stored file — the deflated .osyp snapshot, typed application/octet-stream —
// labelled "<chamber> — <author>"; the server carries the name, the author,
// the size and the moment, so the list needs no second read. Under the host
// authority only the room's host puts files; an author deletes their own
// whatever their seat, and the host deletes anybody's. Without the storage.shared grant (or a host
// that keeps no shared files) none of this exists and the UI never offers it.
// Nothing here logs; a refused call travels back to the caller.
import type { StellarrSession } from './stellarr.ts';

export interface InstanceSave {
  /** The server's file id. */
  id: string;
  name: string;
  /** The account that saved it, or null when that account is gone. */
  author: string | null;
  /** When the server kept it (epoch ms). */
  at: number;
  bytes: number;
}

/** Whether this session may use the instance library. */
export function instanceAvailable(room: StellarrSession | null): boolean {
  return !!room?.storage && room.capabilities.includes('storage') && room.capabilities.includes('storage.files');
}

/** The label a saved chamber carries: its chamber, and who saved it. File names are capped at 256 bytes of UTF-8. */
export function instanceName(chamber: string, author: string): string {
  const name = `${chamber.trim()} — ${author.trim()}`.trim();
  const encoder = new TextEncoder();
  if (encoder.encode(name).length <= 250) return name;
  let cut = name;
  while (encoder.encode(cut).length > 250) cut = cut.slice(0, -1);
  return cut;
}

/** Keep one chamber on the instance. */
export async function saveToInstance(room: StellarrSession, data: Uint8Array, name: string): Promise<void> {
  await room.storage.files.put(new Blob([data as BlobPart], { type: 'application/octet-stream' }), { name, type: 'application/octet-stream' });
}

/** Everything the instance keeps, newest first. */
export async function listInstance(room: StellarrSession): Promise<InstanceSave[]> {
  const saves: InstanceSave[] = [];
  let after: string | null = null;
  for (;;) {
    const page = await room.storage.files.list({ limit: 100, ...(after ? { after } : {}) });
    saves.push(...page.items.map(file => ({ id: file.id, name: file.name, author: file.author, at: file.createdAt, bytes: file.size })));
    if (!page.next) break;
    after = page.next;
  }
  return saves.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}

/** The deflated .osyp snapshot a saved chamber carries. */
export async function instanceBytes(room: StellarrSession, id: string): Promise<Uint8Array> {
  const blob = await room.storage.files.get(id);
  return new Uint8Array(await blob.arrayBuffer());
}

/** Delete one saved chamber; its author may, and so may the host. */
export async function removeInstance(room: StellarrSession, id: string): Promise<void> {
  await room.storage.files.delete(id);
}
