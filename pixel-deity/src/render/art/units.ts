/**
 * Unit sprite art: the soaring dragon, farm and wild animals, undead,
 * demons, and the four sentient races with per-unit skin, hair, tunic
 * colors, headgear variants and a three-pose walk cycle.
 */
import { defineSprite, flippedSprite, type Palette, type SpriteDef } from "../atlas.ts";
import { shadeHex } from "../colors.ts";
export function unitSprite(
  kind: string,
  role: string,
  tunicColor: string,
  animFrame = 0,
  variant = 0
): SpriteDef {
  const vHash = Math.abs(Math.imul(variant | 0, 2654435761) >>> 0);

  if (kind === 'dragon') {
    // Epic 28x20 3-frame animated WorldBox Crimson Dragon with bone-ridge wing highlights, molten core & fiery tail tip
    const f = ((animFrame % 3) + 3) % 3;
    const pal = {
      o: '#1a0505',
      H: '#ff7b72',
      R: '#dc2626',
      d: '#991b1b',
      m: '#6b1212',
      G: '#f59e0b',
      F: '#fb923c',
      Y: '#fef08a',
      K: '#fde68a',
      W: '#ffffff',
    };
    if (f === 0) {
      // Wings swept HIGH
      return defineSprite(
        'unit_dragon_v5_0',
        [
          'ooo......................ooo',
          'oKoo....................ooKo',
          'oHHRo....oK......Ko....oRHHo',
          '.oHHRRo..oKo....oKo..oRRHHo.',
          '.oHRRmRRo.oRRooRRo.oRRmRRHo.',
          '..oHRmmRRoRYWRRWRYoRRmmRHo..',
          '..oHRRmmRRRRRRRRRRRRmmRRHo..',
          '...oHRRmmRRRGGGGRRRmmRRHo...',
          '....ooRRmRRGFFFFGGRRmRRoo...',
          '......ooRRGGFYYFGGRRoo......',
          '........ooRRGGGGGRRoo.......',
          '.........oRRRGGGRRRo........',
          '........oRdoRRRRodRo........',
          '........oK..oRRo..Ko........',
          '............oRdo............',
          '...........oRRdo............',
          '............oRdo............',
          '...........oRFRdo...........',
          '............oFYo............',
          '.............oo.............',
        ],
        pal
      );
    }
    if (f === 1) {
      // Wings gliding WIDE
      return defineSprite(
        'unit_dragon_v5_1',
        [
          '.........oK......Ko.........',
          '.........oKo....oKo.........',
          '..........oRRooRRo..........',
          '....ooooooRYWRRWRYoooooo....',
          '..ooKHHHHRRRRRRRRRRHHHHKoo..',
          '.oHHHRRRRRRRGGGGRRRRRRRHHHo.',
          'oHRRmmRRRRGGFFFFGGRRRRmmRRHo',
          'oRmmRRmmRRGGFYYFGGRRmmRRmmRo',
          'oo..ooRmRRGGGGGGGGRRmRoo..oo',
          '......ooRRRRGGGGRRRRoo......',
          '........ooRRRRRRRRoo........',
          '.........oRdoRRoRdRo........',
          '.........oK.oRRo.Ko.........',
          '............oRdo............',
          '...........oRRdo............',
          '............oRdo............',
          '...........oRFRdo...........',
          '............oFYo............',
          '.............oo.............',
          '............................',
        ],
        pal
      );
    }
    // Wings swept DOWN
    return defineSprite(
      'unit_dragon_v5_2',
      [
        '.........oK......Ko.........',
        '.........oKo....oKo.........',
        '..........oRRooRRo..........',
        '.........oRYWRRWRYo.........',
        '.......ooRRRRRRRRRRoo.......',
        '.....ooKHHRRGGGGRRHHKoo.....',
        '...ooHRRRRGGFFFFGGRRRRHo....',
        '..oHRRmmRRGGFYYFGGRRmmRHo...',
        '.oHRmmRRmRRGGGGGGGRmRRmmHo..',
        'oHRmRR.ooRRRGGGGRRRoo.RRmRHo',
        'oRRoo...oRdoRRRRodRo...ooRRo',
        'oo......oK..oRRo..Ko......oo',
        '............oRdo............',
        '...........oRRdo............',
        '............oRdo............',
        '...........oRFRdo...........',
        '............oFYo............',
        '.............oo.............',
        '............................',
        '............................',
      ],
      pal
    );
  }

  // 3-pose natural walk cycle:
  // pose 0 = grounded neutral/passing stance (also used when standing idle!)
  // pose 1 = forward leg stepped ahead & planted, rear leg lifted 1px & shaded back
  // pose 2 = opposite leg stepped ahead & planted, near leg lifted 1px & shaded back
  const pose = ((animFrame % 3) + 3) % 3;

  if (kind === 'sheep') {
    const coatIdx = vHash % 3;
    const sheepPals: Palette[] = [
      // Pure snow-white woolly sheep
      { o: '#1f2937', L: '#ffffff', W: '#f1f5f9', s: '#cbd5e1', D: '#475569', d: '#334155', e: '#0f172a', p: '#fda4af' },
      // Warm cream meadow sheep
      { o: '#261c14', L: '#fffbeb', W: '#fef3c7', s: '#d6c4a0', D: '#574232', d: '#3b2c20', e: '#0f172a', p: '#fca5a5' },
      // Dark-faced Suffolk highland sheep
      { o: '#18181b', L: '#f8fafc', W: '#e2e8f0', s: '#94a3b8', D: '#27272a', d: '#18181b', e: '#f8fafc', p: '#52525b' },
    ];
    const frames = [
      // pose 0: planted neutral 4 legs
      [
        '..oooooo...',
        '.oLLLLWWoo.',
        'oLLWWWWWWoo',
        'oLWWWWWWDDo',
        'oWWWWWWsDeo',
        '.oWsssssDpo',
        '..ooossssoo',
        '..oDo...oDo',
        '..oo....oo.',
      ],
      // pose 1: diagonal trot A (front forward, back planted, far hooves tucked)
      [
        '..oooooo...',
        '.oLLLLWWoo.',
        'oLLWWWWWWoo',
        'oLWWWWWWDDo',
        'oWWWWWWsDeo',
        '.oWsssssDpo',
        '..ooossssoo',
        '.od.oD.oD..',
        '....oo..oo.',
      ],
      // pose 2: diagonal trot B (front planted back, rear stepped forward)
      [
        '..oooooo...',
        '.oLLLLWWoo.',
        'oLLWWWWWWoo',
        'oLWWWWWWDDo',
        'oWWWWWWsDeo',
        '.oWsssssDpo',
        '..ooossssoo',
        '..oD.od..oD',
        '..oo.....oo',
      ],
    ];
    return defineSprite(`unit_sheep_v6_${coatIdx}_${pose}`, frames[pose], sheepPals[coatIdx]);
  }

  if (kind === 'cow') {
    const coatIdx = vHash % 3;
    const cowPals: Palette[] = [
      // Classic Holstein black-and-white dairy cow
      { o: '#18181b', L: '#ffffff', W: '#f1f5f9', S: '#27272a', s: '#cbd5e1', H: '#e7e5e4', p: '#fda4af', e: '#0f172a', h: '#3f3f46', d: '#27272a' },
      // Warm highland chestnut cow
      { o: '#26140c', L: '#d97706', W: '#b45309', S: '#78350f', s: '#92400e', H: '#fef3c7', p: '#fdba74', e: '#0f172a', h: '#451a03', d: '#2e1102' },
      // Soft cream Jersey cow
      { o: '#261c14', L: '#fef3c7', W: '#e6c89a', S: '#a67c52', s: '#c7a476', H: '#fffbeb', p: '#fda4af', e: '#0f172a', h: '#574232', d: '#3b2c20' },
    ];
    const frames = [
      [
        '.........o..o.',
        '..oooooooHoHo.',
        '.oLLSSWWWLLWo.',
        'oLLSSWWWWWWWeo',
        'oLWWWWWWSSWWpo',
        'oWWsssssSSWppo',
        '.oosssssssooo.',
        '..oh.od..oh...',
        '..oo.oo..oo...',
      ],
      [
        '.........o..o.',
        '..oooooooHoHo.',
        '.oLLSSWWWLLWo.',
        'oLLSSWWWWWWWeo',
        'oLWWWWWWSSWWpo',
        'oWWsssssSSWppo',
        '.oosssssssooo.',
        '.od..oh.od.oh.',
        '.....oo....oo.',
      ],
      [
        '.........o..o.',
        '..oooooooHoHo.',
        '.oLLSSWWWLLWo.',
        'oLLSSWWWWWWWeo',
        'oLWWWWWWSSWWpo',
        'oWWsssssSSWppo',
        '.oosssssssooo.',
        '..oh.od.oh....',
        '..oo....oo....',
      ],
    ];
    return defineSprite(`unit_cow_v6_${coatIdx}_${pose}`, frames[pose], cowPals[coatIdx]);
  }

  if (kind === 'pig') {
    const coatIdx = vHash % 2;
    const pigPals: Palette[] = [
      // Rosy farm pig
      { o: '#2b1219', L: '#fbcfe8', P: '#f9a8d4', s: '#f472b6', S: '#ec4899', e: '#18181b', h: '#701a3a', d: '#4a1026' },
      // Spotted warm farm hog
      { o: '#261614', L: '#fde2d2', P: '#f5b8a3', s: '#d48b76', S: '#9c5a49', e: '#18181b', h: '#5c342b', d: '#3c211b' },
    ];
    const frames = [
      [
        '...ooooo...',
        '.ooLLPPPoo.',
        'oPLPPPPPPeo',
        '.oPPPPPPPSo',
        '.oPsssssSSo',
        '..ooosssso.',
        '..oh.d.oh..',
        '..oo...oo..',
      ],
      [
        '...ooooo...',
        '.ooLLPPPoo.',
        'oPLPPPPPPeo',
        '.oPPPPPPPSo',
        '.oPsssssSSo',
        '..ooosssso.',
        '.od.oh..oh.',
        '....oo..oo.',
      ],
      [
        '...ooooo...',
        '.ooLLPPPoo.',
        'oPLPPPPPPeo',
        '.oPPPPPPPSo',
        '.oPsssssSSo',
        '..ooosssso.',
        '..oh..oh.d.',
        '..oo..oo...',
      ],
    ];
    return defineSprite(`unit_pig_v6_${coatIdx}_${pose}`, frames[pose], pigPals[coatIdx]);
  }

  if (kind === 'wolf') {
    const coatIdx = vHash % 3;
    const wolfPals: Palette[] = [
      // Classic silver-grey timber wolf
      { o: '#111827', L: '#f1f5f9', G: '#94a3b8', s: '#64748b', d: '#475569', Y: '#fde047', N: '#0f172a' },
      // Dark charcoal dire-wolf with fiery amber eye
      { o: '#090d16', L: '#94a3b8', G: '#475569', s: '#334155', d: '#1e293b', Y: '#fb923c', N: '#020617' },
      // Pale arctic frost-wolf
      { o: '#1e293b', L: '#ffffff', G: '#e2e8f0', s: '#cbd5e1', d: '#94a3b8', Y: '#38bdf8', N: '#0f172a' },
    ];
    const frames = [
      [
        'oo......o..o.',
        'oLo....oGooGo',
        '.oLoo.oGGGGGo',
        '.oLLooGGGYGoo',
        '..oLGGGGGLGNo',
        '..oGGsssGLoo.',
        '..oGo.d.oGo..',
        '..oGo...oGo..',
        '..oo....oo...',
      ],
      [
        '.oo.....o..o.',
        'oLo....oGooGo',
        '.oLoo.oGGGGGo',
        '.oLLooGGGYGoo',
        '..oLGGGGGLGNo',
        '..oGGsssGLoo.',
        '.od.oG.od.oG.',
        '....oG....oG.',
        '....oo....oo.',
      ],
      [
        'oo......o..o.',
        '.oLo...oGooGo',
        '.oLoo.oGGGGGo',
        '.oLLooGGGYGoo',
        '..oLGGGGGLGNo',
        '..oGGsssGLoo.',
        '..oG.od.oG...',
        '..oG....oG...',
        '..oo....oo...',
      ],
    ];
    return defineSprite(`unit_wolf_v6_${coatIdx}_${pose}`, frames[pose], wolfPals[coatIdx]);
  }

  if (kind === 'bear') {
    const furIdx = vHash % 3;
    const bearPals: Palette[] = [
      // Warm grizzly brown bear
      { o: '#1a0f08', H: '#c27b43', B: '#854d27', s: '#5c3115', d: '#3b1e0c', M: '#deb887', N: '#180d06', e: '#0f0a06' },
      // Deep forest brown bear
      { o: '#140b06', H: '#8c532c', B: '#5c3418', s: '#3d200d', d: '#261306', M: '#b5845a', N: '#0f0805', e: '#090503' },
      // Midnight black bear with tan muzzle
      { o: '#09090b', H: '#52525b', B: '#27272a', s: '#18181b', d: '#111114', M: '#a8835a', N: '#09090b', e: '#f8fafc' },
    ];
    const frames = [
      [
        '....oo...oo...',
        '..ooHHoooBBo..',
        '.oHHHBBBBBBoo.',
        'oHHBBBBBBBBeMo',
        'oHBBBBBBBBBMNo',
        'oBBBBBBsssBMMo',
        'oBBsssssssBBo.',
        '.oBBo.d..oBBo.',
        '.osBo....osBo.',
        '.ooo......ooo.',
      ],
      [
        '....oo...oo...',
        '..ooHHoooBBo..',
        '.oHHHBBBBBBoo.',
        'oHHBBBBBBBBeMo',
        'oHBBBBBBBBBMNo',
        'oBBBBBBsssBMMo',
        'oBBsssssssBBo.',
        '.od.oBBo.oBBo.',
        '....osBo..osBo',
        '....ooo...ooo.',
      ],
      [
        '....oo...oo...',
        '..ooHHoooBBo..',
        '.oHHHBBBBBBoo.',
        'oHHBBBBBBBBeMo',
        'oHBBBBBBBBBMNo',
        'oBBBBBBsssBMMo',
        'oBBsssssssBBo.',
        '.oBBo..oBBo.d.',
        '.osBo..osBo...',
        '.ooo...ooo....',
      ],
    ];
    return defineSprite(`unit_bear_v6_${furIdx}_${pose}`, frames[pose], bearPals[furIdx]);
  }

  if (kind === 'skeleton') {
    const skelVar = vHash & 1;
    const skelPal: Palette = {
      o: '#111827',
      W: '#f8fafc',
      s: '#cbd5e1',
      d: '#64748b',
      e: skelVar === 0 ? '#38bdf8' : '#f59e0b',
      I: '#cbd5e1',
      i: '#64748b',
      b: '#78350f',
      k: '#a16207',
      C: '#475569',
    };
    const frames = [
      // pose 0: planted stance
      [
        '...oooooo..o',
        '..oWWWWWWooI',
        '..oWeWWWeooI',
        '..oWWssWWoIi',
        '...ooWWoooI.',
        '.ooWoWWoWok.',
        'obkboWsoWb..',
        'obkboWWoo...',
        '.oo.oWWo....',
        '....oWoW....',
        '....oWoW....',
        '....oooo....',
      ],
      // pose 1: front bone leg stepped right & planted, back leg lifted & shaded
      [
        '...oooooo..o',
        '..oWWWWWWooI',
        '..oWeWWWeooI',
        '..oWWssWWoIi',
        '...ooWWoooI.',
        '.ooWoWWoWok.',
        'obkboWsoWb..',
        'obkboWWoo...',
        '.oo.oWWo....',
        '...od.oWo...',
        '...oo..oWo..',
        '.......ooo..',
      ],
      // pose 2: rear bone leg stepped back/left & planted, front leg lifted
      [
        '...oooooo..o',
        '..oWWWWWWooI',
        '..oWeWWWeooI',
        '..oWWssWWoIi',
        '...ooWWoooI.',
        '.ooWoWWoWok.',
        'obkboWsoWb..',
        'obkboWWoo...',
        '.oo.oWWo....',
        '...oWo.od...',
        '..oWo..oo...',
        '..ooo.......',
      ],
    ];
    return defineSprite(`unit_skeleton_v6_${skelVar}_${pose}`, frames[pose], skelPal);
  }

  if (kind === 'zombie') {
    const zVar = vHash % 3;
    const zPals: Palette[] = [
      { o: '#10200b', L: '#a3e635', G: '#65a30d', g: '#3f6212', e: '#ef4444', T: '#475569', t: '#334155', B: '#e2e8f0', P: '#334155', p: '#1e293b' },
      { o: '#132412', L: '#86efac', G: '#4d7c0f', g: '#365314', e: '#facc15', T: '#7f1d1d', t: '#450a0a', B: '#cbd5e1', P: '#44403c', p: '#292524' },
      { o: '#162019', L: '#bef264', G: '#4d7c0f', g: '#2d4714', e: '#f97316', T: '#3b4a6b', t: '#1e293b', B: '#f1f5f9', P: '#374151', p: '#1f2937' },
    ];
    const frames = [
      [
        '...oooooo...',
        '..oLLGGGGoo.',
        '..oGGeGGeGo.',
        '..oGGGGggGo.',
        '..oTTTTTggoo',
        '.oGTTBTTGGGo',
        '.oGtTTTtooo.',
        '..oTtTTto...',
        '...oPPPPo...',
        '...oPoPo....',
        '...oPoPo....',
        '...ooooo....',
      ],
      [
        '...oooooo...',
        '..oLLGGGGoo.',
        '..oGGeGGeGo.',
        '..oGGGGggGo.',
        '..oTTTTTggoo',
        '.oGTTBTTGGGo',
        '.oGtTTTtooo.',
        '..oTtTTto...',
        '...oPPPPo...',
        '..op.oPo....',
        '..oo..oPo...',
        '......ooo...',
      ],
      [
        '...oooooo...',
        '..oLLGGGGoo.',
        '..oGGeGGeGo.',
        '..oGGGGggGo.',
        '..oTTTTTggoo',
        '.oGTTBTTGGGo',
        '.oGtTTTtooo.',
        '..oTtTTto...',
        '...oPPPPo...',
        '...oPo.op...',
        '..oPo..oo...',
        '..ooo.......',
      ],
    ];
    return defineSprite(`unit_zombie_v6_${zVar}_${pose}`, frames[pose], zPals[zVar]);
  }

  if (kind === 'demon') {
    const demonPal: Palette = {
      o: '#1a0404',
      H: '#f87171',
      R: '#dc2626',
      d: '#991b1b',
      k: '#450a0a',
      w: '#450a0a',
      W: '#7f1d1d',
      Y: '#fef08a',
      F: '#fb923c',
      G: '#f59e0b',
      K: '#334155',
    };
    const frames = [
      // pose 0: imposing standing stance, wings spread high
      [
        'oo.oG....Go.oo',
        'oWo.oGooGo.oWo',
        'oWwoHRRRRHoWY.',
        'oWwdoRYdYRdoFY',
        '.oWdoRRRRdoRFo',
        '..ooRRoRRoRKo.',
        '...oHRFFRHoK..',
        '...oRRFYRRo...',
        '..oR.oRRRo....',
        '.oR..oRdRo....',
        '.oo..oRoRo....',
        '.....oRoRo....',
        '.....ododo....',
        '.....ooooo....',
      ],
      // pose 1: stride A, wings beat mid-down
      [
        '...oG....Go.oo',
        '....oGooGo.oYo',
        '..ooHRRRRHoFY.',
        '.oWwoRYdYRooFo',
        'oWWwoRRRRooRFo',
        'oWw.oRoRRoRKo.',
        '.oo.oHRFFRoK..',
        '....oRRFYRo...',
        '...o.oRRRRo...',
        '..oR.oRdRo....',
        '.oo.ok.oRo....',
        '....oo..oRo...',
        '........odo...',
        '........ooo...',
      ],
      // pose 2: stride B, wings flared
      [
        'oo.oG....Go.oo',
        'oWo.oGooGo.oWo',
        'oWwoHRRRRHoWY.',
        'oWwdoRYdYRdoFY',
        '.oWdoRRRRdoRFo',
        '..ooRRoRRoRKo.',
        '...oHRFFRHoK..',
        '...oRRFYRRo...',
        '..oR.oRRRo....',
        '.oR..oRdRo....',
        '.oo..oRo.ok...',
        '....oRo..oo...',
        '....odo.......',
        '....ooo.......',
      ],
    ];
    return defineSprite(`unit_demon_v6_${pose}`, frames[pose], demonPal);
  }

  // =========================================================================
  // SENTIENT CIVILIZATIONS: Humans, Elves, Dwarves, Orcs
  // 3-pose natural bipedal gait (grounded idle + alternating left/right stride
  // with near/far leg shading & subtle arm/body sway — zero jumping-jack splits!)
  // =========================================================================
  const skinTable: Record<string, Array<{ base: string; shade: string }>> = {
    humans: [
      { base: '#f7c59f', shade: '#d49a6f' },
      { base: '#eab088', shade: '#c58459' },
      { base: '#c68657', shade: '#995f36' },
    ],
    elves: [
      { base: '#fde8c8', shade: '#e0bf94' },
      { base: '#fff1db', shade: '#e5c69e' },
    ],
    dwarves: [
      { base: '#ebb088', shade: '#c7855c' },
      { base: '#f4be96', shade: '#cf9066' },
    ],
    orcs: [
      { base: '#75b518', shade: '#4d7c0f' },
      { base: '#65a30d', shade: '#3f6212' },
      { base: '#5c9116', shade: '#365314' },
    ],
  };
  const hairTable: Record<string, Array<{ base: string; shade: string }>> = {
    humans: [
      { base: '#6b4226', shade: '#472a16' },
      { base: '#d4a017', shade: '#a16207' },
      { base: '#27272a', shade: '#111113' },
      { base: '#9a3412', shade: '#6c220a' },
    ],
    elves: [
      { base: '#fde047', shade: '#ca8a04' },
      { base: '#e2e8f0', shade: '#94a3b8' },
      { base: '#f59e0b', shade: '#b45309' },
    ],
    dwarves: [
      { base: '#ea580c', shade: '#9a3412' },
      { base: '#cbd5e1', shade: '#64748b' },
      { base: '#7c2d12', shade: '#451a03' },
    ],
    orcs: [
      { base: '#1e293b', shade: '#0f172a' },
      { base: '#3f3f46', shade: '#18181b' },
      { base: '#7f1d1d', shade: '#450a0a' },
    ],
  };

  const skins = skinTable[kind] ?? skinTable.humans;
  const hairs = hairTable[kind] ?? hairTable.humans;
  const skinIdx = vHash % skins.length;
  const hairIdx = (vHash >>> 3) % hairs.length;
  const subVar = (vHash >>> 6) % 3;

  const skin = skins[skinIdx];
  const hair = hairs[hairIdx];
  const tunicLight = shadeHex(tunicColor, 1.24);
  const tunicDark = shadeHex(tunicColor, 0.72);

  const key = `unit_v6_${kind}_${role}_${tunicColor}_${skinIdx}_${hairIdx}_${role === 'villager' ? subVar : 0}_${pose}`;

  const pal: Palette = {
    o: '#18100a',
    H: hair.base,
    h: hair.shade,
    S: skin.base,
    s: skin.shade,
    e: kind === 'orcs' ? '#dc2626' : '#111827',
    L: tunicLight,
    T: tunicColor,
    t: tunicDark,
    B: '#6b4226',
    b: '#3b2413',
    P: '#475569',
    p: '#1e293b',
    Y: '#fde047',
    G: '#d97706',
    R: '#dc2626',
    r: '#991b1b',
    W: '#f1f5f9',
    M: '#94a3b8',
    m: '#475569',
    w: '#a16207',
    E: '#10b981',
    C: '#e5c158',
  };

  // Helper to attach clean 3-pose bipedal legs onto any humanoid torso!
  // width: sprite row width, hipCenter: column index of hip center
  const makeBipedLegs = (
    width: number,
    hipCenter: number,
    style: 'standard' | 'stout' | 'tall' | 'heavy'
  ): string[] => {
    const padRow = (leftPad: number, content: string): string => {
      const lp = Math.max(0, leftPad);
      const rp = Math.max(0, width - lp - content.length);
      return '.'.repeat(lp) + content + '.'.repeat(rp);
    };

    if (style === 'stout') {
      // Compact 2-row grounded dwarf boots (no splayed splits)
      if (pose === 0) {
        return [
          padRow(hipCenter - 2, 'oPoPo'),
          padRow(hipCenter - 2, 'obobo'),
        ];
      }
      if (pose === 1) {
        return [
          padRow(hipCenter - 3, 'op.oPo'),
          padRow(hipCenter - 3, 'oo..bo'),
        ];
      }
      return [
        padRow(hipCenter - 2, 'oPo.op'),
        padRow(hipCenter - 2, 'ob..oo'),
      ];
    }

    if (style === 'tall') {
      // Graceful 3-row elven stride with slender boots
      if (pose === 0) {
        return [
          padRow(hipCenter - 2, 'oP.Po'),
          padRow(hipCenter - 2, 'oP.Po'),
          padRow(hipCenter - 2, 'ob.bo'),
        ];
      }
      if (pose === 1) {
        return [
          padRow(hipCenter - 3, 'opo.Po'),
          padRow(hipCenter - 3, 'oo..Po'),
          padRow(hipCenter - 1, '..obo'),
        ];
      }
      return [
        padRow(hipCenter - 2, 'oP.opo'),
        padRow(hipCenter - 2, 'oP..oo'),
        padRow(hipCenter - 3, 'obo...'),
      ];
    }

    if (style === 'heavy') {
      // Broad muscular orc legs that stay naturally beneath hips
      if (pose === 0) {
        return [
          padRow(hipCenter - 3, 'oPPoPPo'),
          padRow(hipCenter - 3, 'oPo.oPo'),
          padRow(hipCenter - 3, 'obo.obo'),
        ];
      }
      if (pose === 1) {
        return [
          padRow(hipCenter - 3, 'opPoPPo'),
          padRow(hipCenter - 4, 'op..oPo'),
          padRow(hipCenter - 4, 'oo...bo'),
        ];
      }
      return [
        padRow(hipCenter - 3, 'oPPoPpo'),
        padRow(hipCenter - 3, 'oPo..po'),
        padRow(hipCenter - 3, 'ob...oo'),
      ];
    }

    // Standard balanced 3-row human stride
    if (pose === 0) {
      return [
        padRow(hipCenter - 2, 'oP.Po'),
        padRow(hipCenter - 2, 'oP.Po'),
        padRow(hipCenter - 2, 'ob.bo'),
      ];
    }
    if (pose === 1) {
      return [
        padRow(hipCenter - 3, 'op.oPo'),
        padRow(hipCenter - 3, 'oo..Po'),
        padRow(hipCenter - 1, '..obo'),
      ];
    }
    return [
      padRow(hipCenter - 2, 'oPo.po'),
      padRow(hipCenter - 2, 'oP..oo'),
      padRow(hipCenter - 3, 'obo...'),
    ];
  };

  // ------------------------- KINGS -------------------------
  if (role === 'king') {
    if (kind === 'dwarves') {
      return defineSprite(
        key,
        [
          '.oWoY.Y.YoWo.',
          '..oYYRYGYYo..',
          '..oMYYYYYMo..',
          '..oSeSSSeo...',
          '.oSHHGGHHSo..',
          '.oHHHHhHHHoY.',
          'oRTHHHHHHTGGo',
          'oRLLTTTTtLGo.',
          'oRtBBBBBBtBo.',
          '.ooPPPPPPoo..',
          ...makeBipedLegs(13, 5, 'stout'),
        ],
        pal
      );
    }
    if (kind === 'elves') {
      return defineSprite(
        key,
        [
          '...oY.E.Yo..o',
          '..oYEYEYEYoEY',
          '.oHHYYYYHHoYo',
          'oSHSeSSSeHSo.',
          '.oHSSssSSHoo.',
          '.oHLLTTTLHoB.',
          'oRLTGYGTLtBo.',
          'oRTtTTTTtTBo.',
          '.oRtBBBBtRoB.',
          '...oPPPPo..B.',
          ...makeBipedLegs(13, 5, 'tall'),
        ],
        pal
      );
    }
    if (kind === 'orcs') {
      return defineSprite(
        key,
        [
          '.oCoY.Y.YoCo.',
          '..oGYRGYGGo.o',
          '..oSSSSSSSoWM',
          '..oSeSSSeoWMm',
          '.oSWSSssWSoM.',
          'oRLLTTTTTLob.',
          'oRTtBYYBtTbo.',
          'oRtBBBBBBto..',
          '.oRPPPPPPo...',
          ...makeBipedLegs(13, 5, 'heavy'),
        ],
        pal
      );
    }
    return defineSprite(
      key,
      [
        '..oY.oY.Yo...',
        '..oYYRYGYYo.o',
        '..oGGGGGGGoYo',
        '..oSSSSSSSoGo',
        '..oSeSSSeo.B.',
        '..osSssSso.B.',
        'oRLLTTTTTLBo.',
        'oRTYTTTTtTBo.',
        'oRtBBBBBBtBo.',
        '.oRPPPPPPo...',
        ...makeBipedLegs(13, 5, 'standard'),
      ],
      pal
    );
  }

  // ------------------------- SOLDIERS -------------------------
  if (role === 'soldier') {
    if (kind === 'dwarves') {
      return defineSprite(
        key,
        [
          '.oWoMMMMMoWo.',
          '..oMWWWMMo.oW',
          '..oSeSSSeoWWm',
          '.oSHHHHHHSoWm',
          '.ooHHHHHho.B.',
          'oGYoLTTTLooB.',
          'oGToTtttToB..',
          'oGYoBBBBBo...',
          '.oooPPPPPo...',
          ...makeBipedLegs(13, 6, 'stout'),
        ],
        pal
      );
    }
    if (kind === 'elves') {
      return defineSprite(
        key,
        [
          '..oWoWWWoWo.o',
          '..oMWWWWMo.oW',
          'oSHSeSSSeHoW.',
          '.oHSSssSSoW..',
          '.oEooLTTToG..',
          'oEYEoLTTToB..',
          'oEEeoTtttBo..',
          '.oooBBBBBo...',
          '...oPPPPPo...',
          ...makeBipedLegs(13, 5, 'tall'),
        ],
        pal
      );
    }
    if (kind === 'orcs') {
      return defineSprite(
        key,
        [
          '...oM.M.Mo.oo',
          '..oMmmmmMoWWm',
          '..oSeSSSeoWWm',
          '.oSWSSssWSoB.',
          'oMooLLTTTLoB.',
          'oMmoTTtttToB.',
          '.ooSBBBBBBoo.',
          '...oPPPPPPo..',
          ...makeBipedLegs(13, 6, 'heavy'),
        ],
        pal
      );
    }
    return defineSprite(
      key,
      [
        '....oLLTo..o.',
        '..ooWWWWoo.oW',
        '..oMMWWMMo.oW',
        '..oSeSSSeo.oW',
        '..oSSssSSo.G.',
        'oMMoLLTTToGB.',
        'oMToTTTTToB..',
        'oMMoBBBBBo...',
        '.oooPPPPPo...',
        ...makeBipedLegs(13, 6, 'standard'),
      ],
      pal
    );
  }

  // ------------------------- ARCHERS -------------------------
  if (role === 'archer') {
    if (kind === 'dwarves') {
      return defineSprite(
        key,
        [
          '...oooooo....',
          '..oMMWWMMo...',
          '..oSeSSSeo...',
          '.oSHHHHHHSo..',
          '.oHHHHhhHHo..',
          '.oLLTTTTTSoM.',
          '.oTTttttToBWM',
          '..oBBBBBBooM.',
          '...oPPPPPo...',
          ...makeBipedLegs(13, 5, 'stout'),
        ],
        pal
      );
    }
    if (kind === 'elves') {
      return defineSprite(
        key,
        [
          '....oooo.....',
          '..ooLLLLoo...',
          '.oLTTHHTTLoo.',
          'oSHSeSSSeHoY.',
          '.oHSSssSSo.oY',
          '.oBLLTTTTSoWY',
          '.obTTTTttTo.Y',
          '...oBBBBBo.oY',
          '...oPPPPo..Y.',
          ...makeBipedLegs(13, 5, 'tall'),
        ],
        pal
      );
    }
    if (kind === 'orcs') {
      return defineSprite(
        key,
        [
          '...ooCCoo....',
          '..oCCmmCCo...',
          '..oSeSSSeo.oC',
          '.oSWSSssWSo.C',
          '.oBLLTTTTSoWC',
          '.obTTttttTo.C',
          '..oBBBBBBooC.',
          '...oPPPPPo...',
          ...makeBipedLegs(13, 5, 'heavy'),
        ],
        pal
      );
    }
    return defineSprite(
      key,
      [
        '...oooooo....',
        '..oLLLLTTo...',
        '..oTHHHHTTo..',
        '..oSeSSSeo.ow',
        '..oSSssSSo..w',
        '.oBLLTTTTSoWw',
        '.obSTTTttTo.w',
        '...oBBBBBo.ow',
        '...oPPPPo..w.',
        ...makeBipedLegs(13, 5, 'standard'),
      ],
      pal
    );
  }

  // ------------------------- VILLAGERS -------------------------
  if (kind === 'dwarves') {
    const hasHelm = subVar === 2;
    return defineSprite(
      key,
      [
        '..oooooo...',
        hasHelm ? '.oMMWWMMo..' : '.oHHhhHHo..',
        '.oSeSSSeo..',
        '.oSHHHHSo..',
        '.oHHHhhHo..',
        'oSLLTTTLSo.',
        'oSTTTTTtSo.',
        '.oBBGBBBo..',
        '..oPPPPo...',
        ...makeBipedLegs(11, 4, 'stout'),
      ],
      pal
    );
  }

  if (kind === 'elves') {
    const hasCirclet = subVar === 2;
    return defineSprite(
      key,
      [
        '..oooooo...',
        hasCirclet ? '.oHEYYEHo..' : '.oHHhhHHo..',
        'oSHHHHHHSo.',
        'oSSeSSSeSo.',
        '.oHSSssHo..',
        '.oHLLTTLHo.',
        'oS.oTTto.S.',
        '...oBGBo...',
        ...makeBipedLegs(11, 4, 'tall'),
      ],
      pal
    );
  }

  if (kind === 'orcs') {
    const hasBand = subVar === 2;
    return defineSprite(
      key,
      [
        '..oooooo...',
        hasBand ? '.oRRRRRRo..' : '.oHHhhHHo..',
        '.oSeSSSeo..',
        '.oSWSSWSo..',
        'oSSssssSSo.',
        'oSLLTTTLSo.',
        'oSTTTTTtSo.',
        '.oBBBBBBoo.',
        ...makeBipedLegs(11, 4, 'heavy'),
      ],
      pal
    );
  }

  const hasStrawHat = subVar === 2;
  return defineSprite(
    key,
    [
      hasStrawHat ? '..oCCCCo...' : '..oooooo...',
      hasStrawHat ? 'oCCCCCCCCo.' : '.oHHhhHHo..',
      '.oHSSSSHoo.',
      '.oSeSSSeo..',
      '..oSssSo...',
      '.oLLTTTLo..',
      'oSTTTTTtSo.',
      '..oBGBBo...',
      '..oPPPPo...',
      ...makeBipedLegs(11, 4, 'standard'),
    ],
    pal
  );
}

/**
 * The unit sprite for a facing direction: `facing < 0` returns the mirrored
 * variant, which the atlas rasterizer flips at bake time (Zorza quads cannot
 * mirror on the fly).
 */
export function unitSpriteFacing(
  kind: string,
  role: string,
  tunicColor: string,
  animFrame: number,
  variant: number,
  facing: number,
): SpriteDef {
  const base = unitSprite(kind, role, tunicColor, animFrame, variant);
  return facing < 0 ? flippedSprite(base) : base;
}
