/**
 * Boat sprite art: fishing boats, trade cogs and war transports with
 * kingdom banners and passenger decks.
 */
import { defineSprite, type SpriteDef } from "../atlas.ts";
export function boatSprite(
  bannerColor: string,
  frame = 0,
  kind: 'fishing' | 'trade' | 'transport' = 'transport',
  hasPassengers = false
): SpriteDef {
  const wave = frame & 1;

  if (kind === 'fishing') {
    const flag = wave === 0 ? '.....oBB....' : '.....o.BB...';
    return defineSprite(
      `boat_fish_${bannerColor}_${wave}`,
      [
        flag,
        '.....o......',
        '....oWWo....',
        '...oWWWWo...',
        '...oWWBWo...',
        '.....o......',
        'ooTTTTTTTToo',
        '.oLLTTTTtto.',
        '..oooooooo..',
      ],
      {
        o: '#1c120a',
        B: bannerColor,
        W: '#f8fafc',
        L: '#c4834b',
        T: '#96582c',
        t: '#5c3114',
      }
    );
  }

  if (kind === 'trade') {
    const flag = wave === 0 ? '.......oYYB.....' : '.......o.YYB....';
    return defineSprite(
      `boat_trade_${bannerColor}_${wave}`,
      [
        flag,
        '.......oYY......',
        '.....ooWWWoo....',
        '....oWWWWWWso...',
        '...oWWYYYYWWso..',
        '...oWWYBBYWWso..',
        '...oWWWWWWWWso..',
        '....oWWWWWsss...',
        '....oCCoCCo.....',
        'ooTTTTTTTTTTTToo',
        'oLLTTYYTTYYTTtto',
        '.oTTTTTTTTTTtto.',
        '..oooooooooooo..',
      ],
      {
        o: '#1c120a',
        B: bannerColor,
        Y: '#facc15',
        W: '#fef9e7',
        s: '#cbd5e1',
        C: '#d97706',
        L: '#c4834b',
        T: '#96582c',
        t: '#5c3114',
      }
    );
  }

  // Transport / Invasion Warship (shows metallic shields along hull when loaded with troops!)
  const flag = wave === 0 ? '.......oBBBB....' : '.......o.BBBB...';
  const hullRow = hasPassengers ? 'oSBTTSBTTSBTTSto' : 'oLLTTTTTTTTTTtto';
  return defineSprite(
    `boat_war_${bannerColor}_${wave}_${hasPassengers ? 1 : 0}`,
    [
      flag,
      '.......oBB......',
      '.......o........',
      '.....ooWWWoo....',
      '....oWWWWWWso...',
      '...oWWBBBBWWso..',
      '...oWWBBBBWWso..',
      '...oWWWWWWWWso..',
      '....oWWWWWsss...',
      '.......o........',
      'ooTTTTTTTTTTTToo',
      hullRow,
      '.oTTTTTTTTTTtto.',
      '..oooooooooooo..',
    ],
    {
      o: '#1c120a',
      B: bannerColor,
      W: '#ffffff',
      s: '#cbd5e1',
      S: '#e2e8f0',
      L: '#c4834b',
      T: '#96582c',
      t: '#5c3114',
    }
  );
}
