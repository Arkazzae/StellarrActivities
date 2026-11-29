// What other people look like in a shared chamber: their colour and initials,
// their brush on the board, and the list of who is here. Pure presentation:
// the network wiring lives in main.ts, the ordering in lockstep.ts.
import { s } from './i18n.ts';

export interface Person { id: string; name: string; avatar: string | null; connected: boolean }

// Player colours from the design tokens; a person keeps theirs by join order.
export const PLAYER_COLORS = ['#e8a46a', '#8fb7e8', '#9fd39a', '#d9a6e0', '#e07a6c', '#e3cd98', '#6fc3c9', '#c7a0ff'];
export const colorOf = (people: Person[], id: string) => PLAYER_COLORS[Math.max(0, people.findIndex(p => p.id === id)) % PLAYER_COLORS.length];

/** Two letters for an avatar without a picture; names are never declined. */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const text = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return text.toUpperCase();
}

export function avatar(person: Person, color: string, size = 26) {
  const el = document.createElement('span');
  el.className = 'avatar' + (person.connected ? '' : ' away');
  el.style.width = el.style.height = size + 'px';
  el.style.background = color;
  el.title = person.name + (person.connected ? '' : s.net.disconnected);
  if (person.avatar) {
    const img = document.createElement('img');
    img.src = person.avatar;
    img.alt = '';
    el.append(img);
  } else el.textContent = initials(person.name);
  return el;
}

/** A remote brush: where it is, how big, and what it does. */
export interface Cursor { x: number; y: number; r: number; sh: string; t: string; h?: 1 }

// Other players' brushes over the board, in cell coordinates (percent of the
// sheet, so they follow zoom and pan for free).
export class Presence {
  private readonly layer: HTMLElement;
  private readonly marks = new Map<string, HTMLElement>();
  private people: Person[] = [];
  private size: [number, number] = [1, 1];

  constructor(layer: HTMLElement) {
    this.layer = layer;
  }

  setWorld(width: number, height: number) {
    this.size = [width, height];
  }

  setPeople(people: Person[]) {
    this.people = people;
    for (const [id, mark] of this.marks) {
      const person = people.find(p => p.id === id);
      if (!person || !person.connected) { mark.remove(); this.marks.delete(id); }
    }
  }

  move(id: string, cursor: Cursor) {
    let mark = this.marks.get(id);
    if (cursor.h) { mark?.remove(); this.marks.delete(id); return; }
    const person = this.people.find(p => p.id === id);
    if (!person) return;
    if (!mark) {
      mark = document.createElement('div');
      mark.className = 'remote-cursor';
      mark.innerHTML = '<i></i><span></span>';
      this.layer.append(mark);
      this.marks.set(id, mark);
    }
    const color = colorOf(this.people, id);
    const [w, h] = this.size;
    const r = Math.max(0, Math.min(18, Number(cursor.r) || 0));
    const ry = cursor.sh === 'ellipse' ? Math.max(1, Math.round(r / 2)) : r;
    mark.style.left = (Number(cursor.x) + .5) * 100 / w + '%';
    mark.style.top = (Number(cursor.y) + .5) * 100 / h + '%';
    const ring = mark.firstElementChild as HTMLElement;
    ring.style.width = `calc(var(--cell, 2px) * ${r * 2 + 1})`;
    ring.style.height = `calc(var(--cell, 2px) * ${ry * 2 + 1})`;
    ring.style.borderColor = color;
    ring.style.borderRadius = cursor.sh === 'square' || cursor.sh === 'triangle' ? '2px' : '50%';
    const tag = mark.lastElementChild as HTMLElement;
    tag.textContent = person.name;
    tag.style.background = color;
  }

  clear() {
    for (const mark of this.marks.values()) mark.remove();
    this.marks.clear();
  }
}

/**
 * Who should take over from a host whose tab went to the background: a
 * connected, seated player whose page is visible (unknown counts as visible),
 * the lowest id on a tie; null when nobody is watching, so the chamber waits.
 */
export function successor(people: Person[], visible: ReadonlyMap<string, boolean>, seats: readonly string[], me: string): string | null {
  const candidates = people
    .filter(p => p.id !== me && p.connected && seats.includes(p.id) && visible.get(p.id) !== false)
    .map(p => p.id)
    .sort();
  return candidates[0] ?? null;
}
