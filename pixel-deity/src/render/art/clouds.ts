/**
 * Cloud sprite art in clear, rain, snow and acid palettes.
 */
import { defineSprite, type Palette, type SpriteDef } from "../atlas.ts";
export function cloudSprite(kind: 'normal' | 'rain' | 'snow' | 'acid', variant = 0): SpriteDef {
  const palettes: Record<string, Palette> = {
    normal: { W: '#ffffff', L: '#edf6ff', M: '#d7e8fa', S: '#b4cee8' },
    rain: { W: '#cbd5e1', L: '#94a3b8', M: '#64748b', S: '#475569' },
    snow: { W: '#ffffff', L: '#e0f2fe', M: '#bae6fd', S: '#7dd3fc' },
    acid: { W: '#ecfccb', L: '#bef264', M: '#84cc16', S: '#4d7c0f' },
  };
  const v = variant & 1;
  return defineSprite(
    `cloud_v3_${kind}_${v}`,
    v === 0
      ? [
          '...........WWWWWW.................',
          '.........WWWWWWWWWW...............',
          '........WWWWWWWWWWWW....WWWW......',
          '....WWWWWWWWWWWWWWWWWWWWWWWWWW....',
          '...WWWWWWWWWWWWWWWWWWWWWWWWWWLL...',
          '..WWWWWWWWWWWWWWWWWWWWWWWWWWLLLL..',
          '.WWWWWWWWWWWWWWWWWWWWWWWWWWLLLLLL.',
          'WWWWWWWWWWWWWWWWWWWWWWWWLLLLLLLLLL',
          'WWWWWWWWWWWWWWWWWWWWLLLLLLLLLLMMMM',
          'LLLLWWWWWWWWWWWWLLLLLLLLLLMMMMMMMM',
          'LLLLLLLLLLLLLLLLLLLLLLMMMMMMMMMMMM',
          '.MMMMMMMMMMMMMMMMMMMMMMMMMMMMMSSSS',
          '..MMSSSSSSSSSSSSSSSSSSSSSSSSSSSSS.',
          '....SSSSSSSSSSSSSSSSSSSSSSSSSSSS..',
        ]
      : [
          '................WWWWWW............',
          '.............WWWWWWWWWWWW.........',
          '.....WWWW..WWWWWWWWWWWWWWWW.......',
          '...WWWWWWWWWWWWWWWWWWWWWWWWW......',
          '..WWWWWWWWWWWWWWWWWWWWWWWWWWWW....',
          '.WWWWWWWWWWWWWWWWWWWWWWWWWWWWLL...',
          'WWWWWWWWWWWWWWWWWWWWWWWWWWWWLLLL..',
          'WWWWWWWWWWWWWWWWWWWWWWWWWLLLLLLLL.',
          'WWWWWWWWWWWWWWWWWWWWWLLLLLLLLLLMMM',
          'LLLLLLLLWWWWWWWWWLLLLLLLLLLMMMMMMM',
          '.LLLLLLLLLLLLLLLLLLLLMMMMMMMMMMMMM',
          '..MMMMMMMMMMMMMMMMMMMMMMMMMMMSSSS.',
          '...SSSSSSSSSSSSSSSSSSSSSSSSSSSSS..',
          '.....SSSSSSSSSSSSSSSSSSSSSSSSS....',
        ],
    palettes[kind] ?? palettes.normal
  );
}
