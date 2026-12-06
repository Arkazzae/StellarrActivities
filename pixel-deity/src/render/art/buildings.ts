/**
 * Building sprite art for the four races across four epochs, with banner
 * colors baked per kingdom palette and flame/banner animation frames.
 */
import { defineSprite, type SpriteDef } from "../atlas.ts";
export function buildingSprite(
  kind: string,
  race: string,
  bannerColor: string,
  frame = 0,
  variant = 0,
  era = 1
): SpriteDef {
  const clampedEra = Math.max(1, Math.min(4, Math.round(era)));
  const roofMap: Record<
    string,
    { main: string; hi: string; shade: string; wall: string; wallShade: string; trim: string }
  > = {
    humans: {
      main: '#3b82f6',
      hi: '#7bb8ff',
      shade: '#1d4ed8',
      wall: '#e6d3b1',
      wallShade: '#bda37a',
      trim: '#6e4526',
    },
    elves: {
      main: '#22c55e',
      hi: '#7cf29c',
      shade: '#15803d',
      wall: '#f2ead0',
      wallShade: '#cbc09c',
      trim: '#8c6239',
    },
    dwarves: {
      main: '#d97706',
      hi: '#fbbf24',
      shade: '#92400e',
      wall: '#9ca3af',
      wallShade: '#64748b',
      trim: '#475569',
    },
    orcs: {
      main: '#b91c1c',
      hi: '#f87171',
      shade: '#7f1d1d',
      wall: '#8c5d3c',
      wallShade: '#5e3b22',
      trim: '#3f2414',
    },
  };
  const baseStyle = roofMap[race] ?? roofMap.humans;
  // Architectural material evolution across the 4 Epochs:
  // Era 1 (Kamień): warm thatch roofs & log walls
  // Era 2 (Brąz): race roofs with bronze timber trim & plastered walls
  // Era 3 (Żelazo): cut-stone ashlar masonry & iron trim
  // Era 4 (Złoto): gleaming white marble & gilded golden roof trim!
  const style =
    clampedEra === 1
      ? {
          main: '#a6824e',
          hi: '#cfb17a',
          shade: '#6e5229',
          wall: '#9e7047',
          wallShade: '#6e4928',
          trim: '#4a2e19',
        }
      : clampedEra === 2
        ? {
            ...baseStyle,
            trim: '#b45309',
          }
        : clampedEra === 3
          ? {
              ...baseStyle,
              wall: '#cbd5e1',
              wallShade: '#94a3b8',
              trim: '#475569',
            }
          : {
              ...baseStyle,
              hi: '#fde047',
              wall: '#f8fafc',
              wallShade: '#cbd5e1',
              trim: '#eab308',
            };

  if (kind === 'campfire') {
    const f = frame % 3;
    const rows =
      f === 0
        ? [
            '....oo....',
            '...oYYo...',
            '..oYFFYo..',
            '.oFFRFFRo.',
            '.oSSRRSSo.',
            'oSSWWWWSSo',
            '.oSSSSSSo.',
            '..oooooo..',
          ]
        : f === 1
        ? [
            '...oo.....',
            '..oYYo....',
            '..oFFYYo..',
            '.oRFFRFFo.',
            '.oSSRRSSo.',
            'oSSWWWWSSo',
            '.oSSSSSSo.',
            '..oooooo..',
          ]
        : [
            '.....oo...',
            '....oYYo..',
            '..oYYFFo..',
            '.oFFRFFRo.',
            '.oSSRRSSo.',
            'oSSWWWWSSo',
            '.oSSSSSSo.',
            '..oooooo..',
          ];
    return defineSprite(`bld_campfire_v3_${f}`, rows, {
      o: '#1b110b',
      Y: '#fef08a',
      F: '#f97316',
      R: '#dc2626',
      S: '#94a3b8',
      W: '#633c1e',
    });
  }

  if (kind === 'tent') {
    return defineSprite(
      `bld_tent_v3_${race}`,
      [
        '.....oo.....',
        '....oWWo....',
        '...oHWWMo...',
        '..oHHWMMMo..',
        '.oHHMMddMMo.',
        '.oHMMdYYdMo.',
        'oMMMddYYdSMo',
        'oMMddYYYYdSo',
        'oooooooooooo',
      ],
      {
        o: '#1b110b',
        W: '#fef3c7',
        H: style.hi,
        M: style.main,
        S: style.shade,
        d: '#2b1a10',
        Y: '#fbbf24',
      }
    );
  }

  if (kind === 'house') {
    const v = variant & 1;
    if (race === 'elves') {
      // Graceful curved Sylvan pavilions (2 variants: classic & lantern bower with blossom vine)
      return defineSprite(
        `bld_house_elves_v4_${v}_e${clampedEra}`,
        v === 0
          ? [
              '.....ooooo.....',
              '...ooHHHHHoo...',
              '..oHHHMMMMMMo..',
              '.oHHMMMMMMMMSo.',
              'oHMMMMMMMMMMSSo',
              'ooTTTTTTTTTTToo',
              '.oTWWWWWWWWWso.',
              '.oTWYWWdddWWso.',
              '.oTWWWWdKdWWso.',
              '.oTWWWWdddWWso.',
              '.oTsssssssssso.',
              '.ooooooooooooo.',
            ]
          : [
              '....ooooooo....',
              '..ooHHHHHHHoo..',
              '.oHHMMMPMMMMMo.',
              'oHMMMMMPMMMMSSo',
              'ooTTTTTTTTTTToo',
              '.oTWWWWWWWWWso.',
              '.oTWYWWdddWYso.',
              '.oTWWWWdKdWWso.',
              '.oTGWWWdddWGso.',
              '.oTGsssssssGso.',
              '.ooooooooooooo.',
            ],
        {
          o: '#162614',
          H: style.hi,
          M: style.main,
          S: style.shade,
          T: style.trim,
          W: style.wall,
          s: style.wallShade,
          Y: '#fef08a',
          K: '#fbbf24',
          P: '#f9a8d4',
          G: '#4ade80',
          d: '#4f331c',
        }
      );
    }
    if (race === 'dwarves') {
      // Fortified dwarven stone forge-houses (2 variants: twin battlements & arched rune roof)
      return defineSprite(
        `bld_house_dwarves_v4_${v}_e${clampedEra}`,
        v === 0
          ? [
              '..oo..ooo..oo..',
              '.oLLooLLLooLLo.',
              '.oHHHHHHHHHHHo.',
              'oHHMMMMMMMMMSSo',
              'oMMMMMMMMMMSSSo',
              'ooTTTTTTTTTTToo',
              '.oWWWWWWWWWWso.',
              '.oWWFFWWdddWso.',
              '.oWWFYWWdKdWso.',
              '.oWWWWWWdddWso.',
              '.oLsssssssssLo.',
              '.ooooooooooooo.',
            ]
          : [
              '...ooooooooo...',
              '..oHHLLLLLHHo..',
              '.oHHMMMMMMMMSo.',
              'oHHMMGGGGMMMSSo',
              'ooTTTTTTTTTTToo',
              '.oWWWWWWWWWWso.',
              '.oWFFWWdddWWso.',
              '.oWFYWWdKdWWso.',
              '.oWWWWWdddWWso.',
              '.oLsssssssssLo.',
              '.ooooooooooooo.',
            ],
        {
          o: '#18191f',
          L: '#cbd5e1',
          H: style.hi,
          M: style.main,
          S: style.shade,
          T: style.trim,
          W: style.wall,
          s: style.wallShade,
          G: '#f59e0b',
          F: '#f97316',
          Y: '#fef08a',
          K: '#fbbf24',
          d: '#362114',
        }
      );
    }
    if (race === 'orcs') {
      // Spiked tribal orcish war-huts (2 variants: twin horns & skull-totem ridge)
      return defineSprite(
        `bld_house_orcs_v4_${v}_e${clampedEra}`,
        v === 0
          ? [
              '.o...ooooo...o.',
              '.oB.oHHHHHo.Bo.',
              '..ooHHMMMMMoo..',
              '.oHHMMMMMMMMSo.',
              'oMMMMMMMMMMMSSo',
              'ooTTTTTTTTTTToo',
              '.oTWWWWWWWWWso.',
              '.oTWFFWWdddWso.',
              '.oTWWWWdFFdWso.',
              '.oTWWWWdFFdWso.',
              '.oTsssssssssso.',
              '.ooooooooooooo.',
            ]
          : [
              '......ooo......',
              '..ooo.oBo.ooo..',
              '.oHHHoBBBoMMMo.',
              'oHHMMMMMMMMMSSo',
              'ooTTTTTTTTTTToo',
              '.oTWWWWWWWWWso.',
              '.oTWWdddddWWso.',
              '.oTWWdFFFdWWso.',
              '.oTWBdFFFdBWso.',
              '.oTsssssssssso.',
              '.ooooooooooooo.',
            ],
        {
          o: '#1c100b',
          B: '#f1f5f9',
          H: style.hi,
          M: style.main,
          S: style.shade,
          T: style.trim,
          W: style.wall,
          s: style.wallShade,
          F: '#fb923c',
          d: '#2b150c',
        }
      );
    }
    // Humans: 2 medieval cottage designs (chimney cottage & dormer cottage with flowerbox!)
    return defineSprite(
      `bld_house_humans_v4_${v}_e${clampedEra}`,
      v === 0
        ? [
            '..........ooo..',
            '...oooooooCCo..',
            '..oHHHHHHHCCo..',
            '.oHHHMMMMMCCSo.',
            'oHHMMMMMMMMMSSo',
            'oMMMMMMMMMMSSSo',
            '.oTWWWWWWWWWTo.',
            '.oTWYYWWdddWTo.',
            '.oTWYYWWdKdWso.',
            '.oTWWWWWdddWso.',
            '.oCsssssssssCo.',
            '.ooooooooooooo.',
          ]
        : [
            '..ooo..........',
            '..oCCooooooo...',
            '..oCCHHHHHHHo..',
            '.oCCHHMMMMMMSo.',
            'oHHMMMMWMMMMSSo',
            'oMMMMMWYWWWSSSo',
            '.oTWWWWWWWWWTo.',
            '.oTWdddWWYYWTo.',
            '.oTWdKdWWYYWso.',
            '.oTWdddWGRPWso.',
            '.oCsssssssssCo.',
            '.ooooooooooooo.',
          ],
      {
        o: '#1b110b',
        C: '#94a3b8',
        H: style.hi,
        M: style.main,
        S: style.shade,
        T: style.trim,
        W: style.wall,
        s: style.wallShade,
        Y: '#fef08a',
        K: '#fbbf24',
        G: '#4ade80',
        R: '#f43f5e',
        P: '#f9a8d4',
        d: '#4a2b18',
      }
    );
  }

  if (kind === 'hall') {
    const wave = frame % 2;
    const f1 = wave === 0 ? '..........oBBBB.....' : '..........o.BBBB....';
    const f2 = wave === 0 ? '..........oBBB......' : '..........o.BBB.....';

    if (race === 'elves') {
      return defineSprite(
        `bld_hall_elves_v3_${bannerColor}_${wave}_e${clampedEra}`,
        [
          f1,
          f2,
          '.........ooo........',
          '.......ooHHHoo......',
          '.....ooHHMMMMMoo....',
          '...ooHHMMMMMMMMSo...',
          '..oHMMMMMMMMMMMMSo..',
          '.oTTTWWWWWWWWWWTTTo.',
          'oHHMMWWWWYYWWWWMMSSo',
          'oMMMMWWWWWWWWWWMSSSo',
          '.oTTTWWWWddWWWWTTTo.',
          '.oTWWWYWWddWWYWWWTso',
          '.oTWWWWWWddWWWWWWTso',
          '.oTWWWWWddddWWWWWTso',
          '.oTWWWWWdKKdWWWWWTso',
          '.oTsssssddddsssssTso',
          '.ooooooooooooooooooo',
        ],
        {
          o: '#162614',
          B: bannerColor,
          H: style.hi,
          M: style.main,
          S: style.shade,
          T: style.trim,
          W: style.wall,
          s: style.wallShade,
          Y: '#fef08a',
          K: '#fbbf24',
          d: '#4a2e19',
        }
      );
    }

    if (race === 'dwarves') {
      return defineSprite(
        `bld_hall_dwarves_v3_${bannerColor}_${wave}_e${clampedEra}`,
        [
          f1,
          f2,
          '.oo..oo..ooo..oo..oo',
          'oLLooLLooLLLooLLooLo',
          'oSSLLSSoHHHHHoSSLLSo',
          'oSSSSSSoMMMMMoSSSSSo',
          'oSYYSSSoMMMMMoSSYYSo',
          'oSSSSSSoGGGGGoSSSSSo',
          'oSSWWSSSSSSSSSSWWSSo',
          'oSSWWSSoGGGGGoSWWSSo',
          'oSSSSSSoGFFFGooSSSSo',
          'oSSFFSSoGFFFGooFFSSo',
          'oSSSSSSoGFFFGooSSSSo',
          'oSSssssodddddossssSo',
          'oSSssssodFFFdossssSo',
          'oSssssssddddssssssSo',
          'oooooooooooooooooooo',
        ],
        {
          o: '#18191f',
          B: bannerColor,
          L: '#e2e8f0',
          S: '#94a3b8',
          s: '#64748b',
          H: style.hi,
          M: style.main,
          G: '#f59e0b',
          W: '#cbd5e1',
          Y: '#fef08a',
          F: '#f97316',
          d: '#2c1c12',
        }
      );
    }

    if (race === 'orcs') {
      return defineSprite(
        `bld_hall_orcs_v3_${bannerColor}_${wave}_e${clampedEra}`,
        [
          f1,
          f2,
          '.o.....oooooo.....o.',
          '.oK...oHHHHHHo...Ko.',
          '..oK.oHHMMMMMMo.Ko..',
          '..oo.oMMMMMMMMSo.oo.',
          '.oHHMMMMMMMMMMMMSSo.',
          'oHHMMMMMMMMMMMMMSSSo',
          '.oTTWWWWWWWWWWWWTTso',
          '.oTWWFFWWWWWWFFWWTso',
          '.oTWWWWWWWWWWWWWWTso',
          '.oTWWWWoddddoWWWWTso',
          '.oTWWKWoFFFFoWKWTsso',
          '.oTWWWWodFFFdoWWTsso',
          '.oTWWWWodFFFdoWWTsso',
          '.oTssssoddddosssTsso',
          '.ooooooooooooooooooo',
        ],
        {
          o: '#1c100b',
          B: bannerColor,
          K: '#f1f5f9',
          H: style.hi,
          M: style.main,
          S: style.shade,
          T: style.trim,
          W: style.wall,
          s: style.wallShade,
          F: '#fb923c',
          d: '#2b150c',
        }
      );
    }

    // Humans: Iconic WorldBox medieval stone castle keep with twin crenellated towers, blue roof & portcullis gate
    return defineSprite(
      `bld_hall_humans_v3_${bannerColor}_${wave}_e${clampedEra}`,
      [
        f1,
        f2,
        '.oo..oo..ooo..oo..oo',
        'oLLooLLooHHHooLLooLo',
        'oSSLLSSoHHMMMoSSLLSo',
        'oSSSSSSoMMMMMoSSSSSo',
        'oSSYYSSoMMMMMoSSYYSo',
        'oSSSSSSoMMMMMoSSSSSo',
        'oSSLLSSooTTTooSSLLSo',
        'oSSSSSSWWWWWWWSSSSso',
        'oSSYYSSWWYYWWWSYYsso',
        'oSSSSSSWWWWWWWSSSSso',
        'oSSSSSSWWdddWWSSSSso',
        'oSSSSSSWdKdKdWSSSSso',
        'oSSssssWdKdKdWssssso',
        'oSSssssWdddddWssssso',
        'oooooooooooooooooooo',
      ],
      {
        o: '#18110c',
        B: bannerColor,
        L: '#e2e8f0',
        S: '#94a3b8',
        s: '#64748b',
        H: style.hi,
        M: style.main,
        T: style.trim,
        W: style.wall,
        Y: '#fef08a',
        K: '#a16207',
        d: '#362011',
      }
    );
  }

  if (kind === 'tower') {
    const wave = frame % 2;
    return defineSprite(
      `bld_tower_v3_${bannerColor}_${wave}_e${clampedEra}`,
      [
        wave === 0 ? '.....oBBBB.' : '.....o.BBBB',
        '.....oBBB..',
        '.oo..ooo..o',
        'oLLooLLLooL',
        'oSSSSSSSSso',
        'oSHHHHHHSso',
        'oSMMMMMMSso',
        'oSSLLSSSSso',
        'oSSSSYSSSso',
        'oSSSSYSSSso',
        'oSSLLSSSSso',
        'oSSSSSSSsso',
        'oSSSdddSsso',
        'oSSsdKdsSso',
        'oSSsdddsSso',
        'ooooooooooo',
      ],
      {
        o: '#18110c',
        B: bannerColor,
        L: '#e2e8f0',
        S: '#9ca3af',
        s: '#64748b',
        H: style.hi,
        M: style.main,
        Y: '#fef08a',
        K: '#a16207',
        d: '#3d2213',
      }
    );
  }

  if (kind === 'windmill') {
    const blade = frame & 1;
    const rows =
      blade === 0
        ? [
            '.....oo.......',
            '....oWWo......',
            '....oWBo......',
            'oo...oTo...oo.',
            'oWWoooKoooWWo.',
            'ooBBooHooBBoo.',
            '....oHHHo.....',
            '...oHMMMHoo...',
            '...oSSSSSo....',
            '...oSSYSSo....',
            '...oSdddSo....',
            '...oSdKdSo....',
            '...oSdddSo....',
            '...ooooooo....',
          ]
        : [
            '..oo......oo..',
            '.oWWo....oWWo.',
            '..oWBo..oBWo..',
            '...oTTooTTo...',
            '....ooKKoo....',
            '...oTTHHTTo...',
            '..oBWoHHoWBo..',
            '.oWWoHMMMoWWo.',
            '..oo.SSSSS.oo.',
            '....oSSYSSo...',
            '....oSdddSo...',
            '....oSdKdSo...',
            '....oSdddSo...',
            '....ooooooo...',
          ];
    return defineSprite(`bld_windmill_${race}_${bannerColor}_${blade}_e${clampedEra}`, rows, {
      o: '#18110c',
      W: '#f8fafc',
      B: '#e2c998',
      T: '#7c4a21',
      K: '#b45309',
      H: style.hi,
      M: style.main,
      S: '#d6c7a9',
      Y: '#fef08a',
      d: '#4a2b17',
    });
  }

  if (kind === 'mine') {
    const glow = frame & 1;
    return defineSprite(
      `bld_mine_${race}_${glow}`,
      [
        '....oooooo....',
        '..ooSSLLSSoo..',
        '.oSSLLSSSSSSo.',
        'oSSsTTTTTTsSSo',
        'oSstTddddTtsSo',
        'oSsTddGGddTsSo',
        'oSsTdDDDDdTsSo',
        'oSsTdDYYDdTsSo',
        'oSSTdDDDDdTSSo',
        'oSSoRrrrrRoSSo',
        'ooooRrrrrRoooo',
      ],
      {
        o: '#18110c',
        L: '#9ca3af',
        S: '#64748b',
        s: '#475569',
        T: '#8b5a2b',
        t: '#5c3618',
        d: '#271a12',
        D: '#0f0c0a',
        G: glow === 0 ? '#facc15' : '#fde047',
        Y: glow === 0 ? '#f97316' : '#fbbf24',
        R: '#cbd5e1',
        r: '#785032',
      }
    );
  }

  if (kind === 'armory') {
    const glow = frame & 1;
    return defineSprite(
      `bld_armory_${race}_${bannerColor}_${glow}_e${clampedEra}`,
      [
        '.........ooo..',
        '..oooooo.oSo..',
        '.oHHHHHHooSo..',
        'oHMMMMMMHoSo..',
        'oMMBBBBMMoSo..',
        'ooooooooooSo..',
        'oSSLLSSSSSSo..',
        'oSSFFssAAASo..',
        'oSFYYsAAASSo..',
        'oSSFFssAAsSo..',
        'oSSSSSSSSSSo..',
        'oooooooooooo..',
      ],
      {
        o: '#18110c',
        H: style.hi,
        M: style.main,
        B: bannerColor,
        S: '#78716c',
        L: '#a8a29e',
        s: '#44403c',
        A: '#cbd5e1',
        F: glow === 0 ? '#ea580c' : '#f97316',
        Y: glow === 0 ? '#fef08a' : '#facc15',
      }
    );
  }

  if (kind === 'market') {
    return defineSprite(
      `bld_market_${race}_${bannerColor}`,
      [
        '..oooooooooo..',
        '.oBBWWBBWWBBo.',
        'oBBWWBBWWBBBBo',
        'oBbwwBbwwBbbbo',
        'ooTooooooooToo',
        '.oT..GGRR..To.',
        '.oT.GGYRRR.To.',
        '.oTTTTTTTTTTo.',
        '.oTLLTTTTLLTo.',
        '.oooooooooooo.',
      ],
      {
        o: '#18110c',
        B: bannerColor,
        b: style.shade,
        W: '#fef9e7',
        w: '#e2d5b5',
        T: '#8b5a2b',
        L: '#b97e47',
        G: '#4ade80',
        Y: '#fde047',
        R: '#ef4444',
      }
    );
  }

  if (kind === 'pasture') {
    // Wooden-fenced livestock pasture (Zagroda) with hay bale, water trough & open front gate
    return defineSprite(
      `bld_pasture_v1_${race}_${bannerColor}`,
      [
        'oo..oo..oo..oo..oo',
        'oLooLLooLLooLLooLo',
        'oTTTTTTTTTTTTTTTTo',
        'oT.gggggggggggg.To',
        'oL.gYYgggggWWgg.Lo',
        'oT.gYyygggWbbWg.To',
        'oT.ggggggggWWgg.To',
        'oL.gggggggggggg.Lo',
        'oT.gggggggggggg.To',
        'oLooLLo....oLLooLo',
        'oTTTTTo....oTTTTTo',
        'oo..oo......oo..oo',
      ],
      {
        o: '#1c120a',
        T: '#784822',
        L: '#b97e47',
        g: '#6ec445',
        Y: '#facc15',
        y: '#ca8a04',
        W: '#6b4226',
        b: '#38bdf8',
      }
    );
  }

  if (kind === 'academy') {
    // Era 4 Landmark: Marble Scholarly Academy with Azure Observatory Dome & Golden Astrolabe Spire!
    const pulse = frame & 1;
    return defineSprite(
      `bld_academy_v1_${race}_${bannerColor}_${pulse}_e${clampedEra}`,
      [
        '.......oo.......',
        '......oGGoo.....',
        '.....ooAAoo.....',
        '....oAAaaAAo....',
        '...oAAaLLaAAo...',
        '..oAAAaaaaAAAo..',
        '.ooGGGGGGGGGGoo.',
        'oWWWWWGGGGWWWWWo',
        'oWCCWWOyyOWWCCWo',
        'oWCCWWOOOOOWCCWo',
        'oWWWWWWWWWWWWWWo',
        'oWCCWWOddOWWCCWo',
        'oWCCWWOdKdOWCCWo',
        'oWssWWOdddOWssWo',
        'oWWWWWWWWWWWWWWo',
        'oooooooooooooooo',
      ],
      {
        o: '#161b26',
        G: pulse === 0 ? '#fde047' : '#facc15',
        A: '#2563eb',
        a: '#38bdf8',
        L: '#bae6fd',
        W: '#f8fafc',
        C: '#cbd5e1',
        s: '#94a3b8',
        O: '#334155',
        y: '#fef08a',
        K: '#eab308',
        d: '#3b2416',
      }
    );
  }

  if (kind === 'citadel') {
    // Era 4 Landmark: Grand Imperial Gilded-Marble Citadel Keep with Twin Towers & Crown Spire!
    const wave = frame & 1;
    const f1 = wave === 0 ? '.........oBBBB......' : '.........o.BBBB.....';
    const f2 = wave === 0 ? '.........oBBB.......' : '.........o.BBB......';
    return defineSprite(
      `bld_citadel_v1_${race}_${bannerColor}_${wave}_e${clampedEra}`,
      [
        f1,
        f2,
        '........ooGoo.......',
        '.oo..oo.oGGGo.oo..oo',
        'oWWooWWoGHHGGoWWooWo',
        'oWWCCWWoHMMMoWWCCWWo',
        'oWWYYWWoMMMMoWWYYWWo',
        'oWWWWWWoGGGGooWWWWWo',
        'oWWGGWWoWWWWooWWGGWo',
        'oWWWWWWWWWWWWWWWWWWo',
        'oWWYYWWWYWWYWWWYWWso',
        'oWWWWWWWWWWWWWWWWsso',
        'oWWCCWWWOdddOWWCCsso',
        'oWWWWWWWOdKdOWWWWsso',
        'oWWssWWWOdKdOWWsssso',
        'oWWssWWWOdddOWWsssso',
        'oGGGGGGGGGGGGGGGGGGo',
        'oooooooooooooooooooo',
      ],
      {
        o: '#161210',
        B: bannerColor,
        G: '#eab308',
        H: '#fde047',
        M: baseStyle.main,
        W: '#f8fafc',
        C: '#cbd5e1',
        s: '#94a3b8',
        Y: '#fef08a',
        O: '#475569',
        K: '#facc15',
        d: '#27170d',
      }
    );
  }

  // Shipyard / Port pier with crane post & kingdom pennant
  return defineSprite(
    `bld_port_v4_${race}_${bannerColor}`,
    [
      '..oBB.........',
      '..oB......oo..',
      '.oCCo....oCCo.',
      'oWWWWWWWWWWWWo',
      'oWLLWWCCWWLLWo',
      'oWWWWWWWWWWWWo',
      'oTTTTTTTTTTTTo',
      '.oPPo.oPPo.oPo',
      '.oPPo.oPPo.oPo',
    ],
    {
      o: '#1c120a',
      B: bannerColor,
      W: '#a36b3b',
      L: '#c98b53',
      T: '#784822',
      C: '#e6b25c',
      P: '#543218',
    }
  );
}
