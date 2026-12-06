/**
 * Flora sprite art: saplings, trees, bushes, ores, TNT and the volcano,
 * ported one-for-one from the hand-authored pixel-row matrices.
 */
import { defineSprite, type SpriteDef } from "../atlas.ts";
export function floraSprite(kind: string, variant = 0): SpriteDef | null {
  switch (kind) {
    case 'sapling': {
      const v = variant & 1;
      return defineSprite(
        `flora_sapling_v5_${v}`,
        v === 0
          ? [
              '..oooo..',
              '.oHLLGo.',
              'oHLGGddo',
              '.ooGdoo.',
              '...oBo..',
              '...oBo..',
              '..oooo..',
            ]
          : [
              '...oo...',
              '..oHLo..',
              '.oHLGdo.',
              'oHLGGddo',
              '.ooBboo.',
              '...oBo..',
              '..oooo..',
            ],
        {
          o: '#142612',
          H: '#b6f268',
          L: '#7cd942',
          G: '#4ea832',
          d: '#2f6e20',
          B: '#7a4b2a',
          b: '#4f2e17',
        }
      );
    }

    case 'oak': {
      const v = variant % 3;
      const pal = {
        o: '#153013',
        H: '#a6ed55',
        L: '#7ad442',
        G: '#4aa62f',
        d: '#286e21',
        T: '#87512c',
        t: '#573117',
      };
      if (v === 0) {
        // Lush full WorldBox oak tree (12x14 -> exact tent/terrain pixel grid)
        return defineSprite(
          'flora_oak_v3_0',
          [
            '...oooooo...',
            '..oHHLLGGo..',
            '.oHHLLLGGGo.',
            'oHHLLGGGGGdo',
            'oHLLGGGGGGdo',
            'oLLGGGddGGdo',
            'oGGGdddddddo',
            '.oGddddddddo',
            '..ooTddTToo.',
            '....oTTto...',
            '....oTTto...',
            '....oTto....',
            '...oTTtto...',
            '...oooooo...',
          ],
          pal
        );
      }
      if (v === 1) {
        // Tall twin-crowned woodland oak with bright sunny foliage clusters
        return defineSprite(
          'flora_oak_v3_1',
          [
            '..ooooo.....',
            '.oHHLLGo....',
            'oHHLLGGooo..',
            'oHLLGGHLLGo.',
            'oLLGGGGGGGdo',
            'oGGGddGGGGdo',
            '.oGddddGGddo',
            '..ooGdddddo.',
            '....oTTtoo..',
            '....oTTto...',
            '....oTTto...',
            '....oTto....',
            '...oTTtto...',
            '...oooooo...',
          ],
          pal
        );
      }
      // Compact young round oak for organic forest variety
      return defineSprite(
        'flora_oak_v3_2',
        [
          '...oooo...',
          '..oHLLGo..',
          '.oHLLGGGo.',
          'oHLLGGGGdo',
          'oLLGGGdddo',
          '.oGdddddo.',
          '..ooTToo..',
          '...oTto...',
          '...oTto...',
          '..oTTto...',
          '..ooooo...',
        ],
        pal
      );
    }

    case 'pine': {
      const v = variant & 1;
      const pal = {
        o: '#0f2618',
        H: '#6cd156',
        L: '#47a63e',
        G: '#2a7832',
        d: '#184d24',
        T: '#784624',
        t: '#4d2b15',
      };
      if (v === 0) {
        // Classic tall 4-tier WorldBox spruce pine (11x16)
        return defineSprite(
          'flora_pine_v3_0',
          [
            '.....o.....',
            '....oHo....',
            '...oHLGo...',
            '..oHLGGdo..',
            '...oGGdo...',
            '..oHLGGdo..',
            '.oHLGGGddo.',
            '..oGGGddo..',
            '.oHLGGGddo.',
            'oHLGGGGdddo',
            '.oGGGGdddo.',
            'oHLGGGGdddo',
            'oGGdddddddo',
            '....oTto...',
            '...oTTto...',
            '...ooooo...',
          ],
          pal
        );
      }
      // Slender highland pine (9x14)
      return defineSprite(
        'flora_pine_v3_1',
        [
          '....o....',
          '...oHo...',
          '..oHLdo..',
          '...oGo...',
          '..oHLdo..',
          '.oHLGddo.',
          '..oGGdo..',
          '.oHLGddo.',
          'oHLGGdddo',
          '.oGGdddo.',
          'oGGdddddo',
          '...oTto..',
          '...oTto..',
          '..ooooo..',
        ],
        pal
      );
    }

    case 'snow_pine': {
      const v = variant & 1;
      const pal = {
        o: '#173040',
        W: '#ffffff',
        S: '#cfe8f7',
        G: '#448c82',
        d: '#235457',
        T: '#734a2e',
        t: '#4a2e1b',
      };
      if (v === 0) {
        return defineSprite(
          'flora_snow_pine_v3_0',
          [
            '.....o.....',
            '....oWo....',
            '...oWWSo...',
            '..oWWSGdo..',
            '...oSGdo...',
            '..oWWSSdo..',
            '.oWWSSGddo.',
            '..oSGGddo..',
            '.oWWSSGddo.',
            'oWWSSGGdddo',
            '.oSGGGdddo.',
            'oWWSSGGdddo',
            'oGGdddddddo',
            '....oTto...',
            '...oTTto...',
            '...ooooo...',
          ],
          pal
        );
      }
      return defineSprite(
        'flora_snow_pine_v3_1',
        [
          '....o....',
          '...oWo...',
          '..oWWSo..',
          '...oGo...',
          '..oWWSo..',
          '.oWWSGdo.',
          '..oSGdo..',
          '.oWWSGdo.',
          'oWWSGGddo',
          '.oGGdddo.',
          'oGGdddddo',
          '...oTto..',
          '...oTto..',
          '..ooooo..',
        ],
        pal
      );
    }

    case 'palm': {
      const v = variant & 1;
      const pal = {
        o: '#183815',
        H: '#aef056',
        L: '#78cc3d',
        G: '#469c2c',
        d: '#2a6b1e',
        C: '#593317',
        T: '#bd8046',
        t: '#8a582b',
      };
      return defineSprite(
        `flora_palm_v3_${v}`,
        v === 0
          ? [
              '..ooo..ooo..',
              '.oHHLoLHHGo.',
              'oHLGGooGGddo',
              'oGdo.CC.oddo',
              '.oo.oTto.oo.',
              '....oTto....',
              '...oTto.....',
              '...oTto.....',
              '..oTto......',
              '..oTto......',
              '..oTTto.....',
              '.oTTtto.....',
              '.oooooo.....',
            ]
          : [
              '..ooo..ooo..',
              '.oGHLoLHHLGo',
              'oddGooGGLHGo',
              'oddo.CC.odGo',
              '.oo.oTto.oo.',
              '....oTto....',
              '.....oTto...',
              '.....oTto...',
              '......oTto..',
              '......oTto..',
              '.....oTTto..',
              '.....oTTtto.',
              '.....oooooo.',
            ],
        pal
      );
    }

    case 'acacia': {
      const v = variant & 1;
      const pal = {
        o: '#292912',
        H: '#d6de52',
        L: '#abbd3a',
        G: '#7d8f28',
        d: '#52611a',
        T: '#875732',
        t: '#59371c',
      };
      return defineSprite(
        `flora_acacia_v3_${v}`,
        v === 0
          ? [
              '..oooooooooo..',
              '.oHHHLLLGGddo.',
              'oHHLLLGGGGdddo',
              'oLLGGGGddddddo',
              '.oodddooooddo.',
              '....oTo..oTo..',
              '.....oTooTo...',
              '......oTto....',
              '......oTto....',
              '.....oTTto....',
              '.....ooooo....',
            ]
          : [
              '...oooooooo...',
              '.ooHHLLLGGdoo.',
              'oHHLLGGGGddddo',
              '.oodddooodddo.',
              '....oTo.oTo...',
              '.....oTTto....',
              '......oTto....',
              '......oTto....',
              '.....oTTto....',
              '.....ooooo....',
            ],
        pal
      );
    }

    case 'corrupted_tree': {
      const v = variant & 1;
      const pal = {
        o: '#1a1026',
        H: '#c49bf2',
        P: '#9668c7',
        d: '#5b3c7d',
        T: '#4d3663',
        t: '#2f1e40',
      };
      return defineSprite(
        `flora_corrupted_v3_${v}`,
        v === 0
          ? [
              '..oo..ooo..',
              '.oHPoHPPPoo',
              'oHPPPPPPPdo',
              'oPPddPPdddo',
              '.oPo.oTto.o',
              '.oo..oTto..',
              '....oTTto..',
              '....oTto...',
              '...oTto....',
              '..oTtoTo...',
              '..oooooo...',
            ]
          : [
              '.ooo..oo...',
              'oHPPHoPPo..',
              'oPPPPddPPo.',
              '.odddoTddo.',
              '.....oTto..',
              '....oTto...',
              '....oTto...',
              '...oT..to..',
              '..oo....oo.',
            ],
        pal
      );
    }

    case 'infernal_tree': {
      const v = variant & 1;
      const pal = {
        o: '#290b08',
        Y: '#fef08a',
        F: '#fb923c',
        R: '#dc2626',
        d: '#7f1d1d',
        T: '#4f2822',
        t: '#2e1512',
      };
      return defineSprite(
        `flora_infernal_v3_${v}`,
        v === 0
          ? [
              '....oYo....',
              '...oYFFo...',
              '..oYFFRRo..',
              '.oFFRRRRdo.',
              'oFFRRRdRddo',
              '.oRRdddddo.',
              '..ooTddoo..',
              '....oTto...',
              '....oTto...',
              '...oTTto...',
              '...ooooo...',
            ]
          : [
              '...oYo.....',
              '..oYFFo.o..',
              '.oFFRRRoFo.',
              'oFFRRddRddo',
              '.oRddddddo.',
              '...oTto....',
              '...oTto....',
              '..oTTto....',
              '..ooooo....',
            ],
        pal
      );
    }

    case 'bush': {
      const v = variant % 3;
      if (v === 0) {
        // Lush wild red-berry bush
        return defineSprite(
          'flora_bush_v4_0',
          [
            '..oooo..',
            '.oHRGGo.',
            'oHGGGRdo',
            'oGRGGddo',
            '.oddddo.',
            '..oooo..',
          ],
          {
            o: '#153013',
            H: '#8ee04c',
            G: '#4ca630',
            d: '#28691e',
            R: '#f43f5e',
          }
        );
      }
      if (v === 1) {
        // Flowering sunny meadow shrub with yellow & pink blossoms
        return defineSprite(
          'flora_bush_v4_1',
          [
            '..oooo..',
            '.oHYGPo.',
            'oHGGGGdo',
            'oGPGGYdo',
            '.oddddo.',
            '..oooo..',
          ],
          {
            o: '#153013',
            H: '#9be854',
            G: '#4ca630',
            d: '#28691e',
            Y: '#fef08a',
            P: '#f9a8d4',
          }
        );
      }
      // Woodland fern & clover tuft
      return defineSprite(
        'flora_bush_v4_2',
        [
          '.oo..oo.',
          'oHGo.oHo',
          'oGGoooGo',
          '.oGddGo.',
          '..oooo..',
        ],
        {
          o: '#153013',
          H: '#8ee04c',
          G: '#4ca630',
          d: '#25611c',
        }
      );
    }

    case 'stone_ore': {
      const v = variant & 1;
      return defineSprite(
        `flora_stone_v4_${v}`,
        v === 0
          ? [
              '..oooo..',
              '.oHLLGo.',
              'oHLGGGdo',
              'oGGddddo',
              '.oooooo.',
            ]
          : [
              '...ooo..',
              '.ooHLGo.',
              'oHLGGddo',
              'oGGddddo',
              'oooooooo',
            ],
        {
          o: '#22262e',
          H: '#f1f5f9',
          L: '#cbd5e1',
          G: '#94a3b8',
          d: '#64748b',
        }
      );
    }

    case 'gold_ore': {
      const v = variant & 1;
      return defineSprite(
        `flora_gold_v4_${v}`,
        v === 0
          ? [
              '..oooo..',
              '.oHGYGo.',
              'oYGGGGdo',
              'oGdYYddo',
              '.oooooo.',
            ]
          : [
              '...ooo..',
              '.ooYGHo.',
              'oGGYYGdo',
              'oYGGddYo',
              'oooooooo',
            ],
        {
          o: '#22262e',
          H: '#fef9c3',
          G: '#8c96a6',
          d: '#596270',
          Y: '#facc15',
        }
      );
    }

    case 'tnt':
      return defineSprite(
        'flora_tnt_v3',
        [
          '....oY..',
          '.oooooo.',
          'oHRRRRdo',
          'oWWWWWWo',
          'oWbWbWbo',
          'oRRRRddo',
          'oRRRdddo',
          '.oooooo.',
        ],
        {
          o: '#240b0b',
          Y: '#fef08a',
          H: '#f87171',
          R: '#dc2626',
          d: '#991b1b',
          W: '#fef3c7',
          b: '#1c100a',
        }
      );

    case 'volcano':
      // Iconic 24x18 WorldBox pixel-art volcano matching exact terrain & building pixel resolution!
      return defineSprite(
        'flora_volcano_v3',
        [
          '........oooooooo........',
          '.......oYYYYYYYYo.......',
          '......oYFFYYYYFFYo......',
          '.....oDDFFFFFFFFDDo.....',
          '.....oDDFDFYYFDFDDo.....',
          '....oLLDFDDFFDDDFddo....',
          '....oLDDDFDFFDDFDddo....',
          '...oLLDDDFDFFDDFDdddo...',
          '...oLDDDDFDFFDDFDdddo...',
          '..oLLDDDDFFDDDFFDDdddo..',
          '..oLDDDDDFDDDDDFDDdddo..',
          '.oLLDDDDFFDDDDDFDDDdddo.',
          '.oLDDDDDFDDDDDDFFDDdddo.',
          'oLLDDDDFFDDDDDDDFDDDdddo',
          'oLDDDDFFDDDDDDDDFFDDdddo',
          'oDDDDFFddddddddddFFddddo',
          'odddFFddddddddddddFFdddo',
          '.oooooooooooooooooooooo.',
        ],
        {
          o: '#1a100e',
          Y: '#fef08a',
          F: '#ff5a1f',
          L: '#7d6b66',
          D: '#574844',
          d: '#382c2a',
        }
      );

    default:
      return null;
  }
}
