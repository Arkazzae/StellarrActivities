/**
 * Projectile sprite art: meteors, fireballs, grenades and the big bombs.
 */
import { defineSprite, type SpriteDef } from "../atlas.ts";
export function projectileSprite(
  kind: 'meteor' | 'fireball' | 'grenade' | 'nuke_bomb' | 'tsar_bomb',
  frame = 0
): SpriteDef {
  const f = frame & 1;
  if (kind === 'meteor') {
    return defineSprite(
      `proj_meteor_v3_${f}`,
      f === 0
        ? [
            '....oYYo....',
            '..oYFFFFYo..',
            '.oFFoRRooFo.',
            'oFFoRDRRdoFo',
            'oYoRDDDDdRFo',
            'oYoDDYYDdRFo',
            'oFoDDDYDdRdo',
            '.oFoRdddRdo.',
            '..oFoRRddo..',
            '...ooFFoo...',
            '.....oo.....',
          ]
        : [
            '...oYFFYo...',
            '..oFFYYFFo..',
            '.oFoRRRRoFo.',
            'oFFoRDRRdoYo',
            'oFoRDDDDdRFo',
            'oYoDDYYDdRFo',
            'oFoDDDYDdRdo',
            '.oYoRdddRdo.',
            '..oFoRRddo..',
            '...ooYYoo...',
            '.....oo.....',
          ],
      {
        o: '#240b06',
        Y: '#fef08a',
        F: '#f97316',
        R: '#dc2626',
        D: '#78350f',
        d: '#451a03',
      }
    );
  }
  if (kind === 'fireball') {
    return defineSprite(
      `proj_fireball_v3_${f}`,
      [
        '..oooo..',
        '.oFFFFo.',
        'oFFYYFFo',
        'oFYYYYFo',
        'oFFYYFFo',
        '.oFRRFo.',
        '..oooo..',
      ],
      { o: '#2b0b06', Y: '#fef08a', F: '#f97316', R: '#dc2626' }
    );
  }
  if (kind === 'grenade') {
    return defineSprite(
      'proj_grenade_v3',
      [
        '..oSSo.',
        '..oSSoY',
        '.ooooo.',
        'oHLGGGo',
        'oLGGGGd',
        'oGGddGd',
        'oGGdddd',
        '.ooooo.',
      ],
      { o: '#141a0d', S: '#cbd5e1', Y: '#facc15', H: '#a3e635', L: '#65a30d', G: '#4d7c0f', d: '#365314' }
    );
  }
  if (kind === 'nuke_bomb') {
    return defineSprite(
      'proj_nuke_v3',
      [
        'oo..oo..oo',
        'oSooSSooSo',
        '.oSSSSSSo.',
        '.oLLSSsso.',
        'oLLSSSSsso',
        'oYYYYYYYYo',
        'oYooYYooYo',
        'oYYYYYYYYo',
        'oLLSSSSsso',
        '.oLSSSSso.',
        '..oSSSso..',
        '...oooo...',
      ],
      { o: '#0f172a', L: '#94a3b8', S: '#475569', s: '#334155', Y: '#facc15' }
    );
  }
  // Tsar Bomba
  return defineSprite(
    'proj_tsar_v3',
    [
      'oo...oo...oo',
      'oRooRRRRooRo',
      '.oRRRRRRRRo.',
      '.oLLSSSSsso.',
      'oLLSSSSSSsso',
      'oHRRRRRRRdro',
      'oRYRRYRRYRdo',
      'oHRRRRRRRdro',
      'oLLSSSSSSsso',
      'oLSSSSSSssso',
      '.oLSSSSSSso.',
      '..oSSSSsso..',
      '...oSSSso...',
      '....oooo....',
    ],
    {
      o: '#0f172a',
      L: '#cbd5e1',
      S: '#475569',
      s: '#1e293b',
      H: '#f87171',
      R: '#dc2626',
      d: '#991b1b',
      r: '#7f1d1d',
      Y: '#fef08a',
    }
  );
}
