/**
 * Tile flame sprite art, three animation frames.
 */
import { defineSprite, type SpriteDef } from "../atlas.ts";
export function flameSprite(frame = 0): SpriteDef {
  const f = frame % 3;
  const rows =
    f === 0
      ? [
          '...oo...',
          '..oYYo..',
          '..oFFo..',
          '.oFRFFo.',
          '.oFYYFo.',
          'oRFYYFRo',
          'oRYYYYRo',
          '.oRRRRo.',
          '..oooo..',
        ]
      : f === 1
      ? [
          '..oo....',
          '.oYYo...',
          '..oFFo..',
          '.oFFRRo.',
          'oRFYYFRo',
          'oFFYYFFo',
          'oRYYYYRo',
          '.oRRRRo.',
          '..oooo..',
        ]
      : [
          '....oo..',
          '...oYYo.',
          '..oFFo..',
          '.oRFFFo.',
          'oRFYYFRo',
          'oFFYYFFo',
          'oRYYYYRo',
          '.oRRRRo.',
          '..oooo..',
        ];
  return defineSprite(`tile_flame_v3_${f}`, rows, {
    o: '#2b0a04',
    Y: '#fef08a',
    F: '#fb923c',
    R: '#dc2626',
  });
}
