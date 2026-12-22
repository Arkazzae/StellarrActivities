/**
 * The chronicle: what happened, where, and how much it matters. Only facts go
 * in; the interface turns them into sentences in the reader's language
 * (ui/strings/events.ts).
 */

import type { EventArgs, WorldEventKind } from '../game/types.ts';
import type { Sim } from './sim.ts';

/** Lines kept in the world and in its save. */
export const CHRONICLE_LENGTH = 60;

export function record(
  sim: Sim,
  key: string,
  kind: WorldEventKind,
  weight: 1 | 2 | 3,
  args: EventArgs = {},
  x = -1,
  y = -1,
): void {
  const { world } = sim;
  world.events.unshift({
    id: world.nextId++,
    year: world.year,
    kind,
    key,
    args,
    x: Math.round(x),
    y: Math.round(y),
    weight,
  });
  if (world.events.length <= CHRONICLE_LENGTH) return;
  // Footnotes go first, so history outlives the small talk.
  for (let i = world.events.length - 1; i > 12; i--) {
    if (world.events[i].weight === 1) {
      world.events.splice(i, 1);
      return;
    }
  }
  world.events.length = CHRONICLE_LENGTH;
}
