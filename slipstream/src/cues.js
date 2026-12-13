import { MathUtils } from './math.js'

const { smoothstep } = MathUtils

// The panel hit is short and bright. The secondary sound tells the player
// what the ball struck, even when it is off camera.
function ballContact({ tone, edge, hiss, knock }, shot, hard, material) {
  const power = (0.16 + 0.84 * Math.sqrt(hard)) * (shot ? 1 : 0.78)
  const turf = material === 'turf'
  const pitch = turf ? 0.87 : 1
  tone(97 + 17 * hard, 71, 0.224, 0.48 * power)
  tone(182 * pitch, 164 * pitch, 0.25, 0.15 * power)
  knock(310, 181, 0.23, 1.28 * power)
  edge(414 * pitch, 358 * pitch, 0.127, 0.092 * power)
  hiss(2540, 445, 0.117, 0.82 * power, 0, 0.001)
  if (shot) {
    hiss(5680, 2310, 0.067, 0.37 * power, 0.004)
    knock(1090, 713, 0.198, 1.12 * power, 0.012)
    knock(1640, 1130, 0.144, 0.45 * power, 0.027)
    hiss(630, 1980, 0.32, 0.3 * hard, 0.021)
    edge(83, 54, 0.37, 0.22 * hard, 0.024)
  } else if (material === 'post') {
    // The thin uprights and crossbar ring well after the ball has gone.
    for (const [i, hz] of [587, 942, 1573, 2431].entries())
      tone(hz * 1.003, hz, 0.79 - i * 0.095, (0.22 - i * 0.046) * power, 0.009)
    hiss(6300, 3070, 0.105, 0.57 * power)
  } else if (turf) {
    hiss(1250, 330, 0.24, 0.32 * power, 0.008)
  } else if (material === 'net') {
    hiss(1700, 3600, 0.32, 0.33 * power, 0.025)
    knock(720, 340, 0.39, 0.7 * power, 0.069)
  } else {
    knock(735, 636, 0.33, 1.18 * power, 0.014)
    hiss(2800, 610, 0.18, 0.45 * power, 0.036)
    tone(259, 245, 0.4, 0.115 * power, 0.017)
  }
}

export function contact(sound, type, force, material) {
  const { tone, hiss, edge, knock } = sound
  const hard = smoothstep(force, 2, 27)
  switch (type) {
    case 'hit':
    case 'bounce':
      return ballContact(sound, type === 'hit', hard, material)
    case 'demo':
      tone(123, 32, 0.91, 0.7)
      hiss(3700, 145, 0.48, 0.73)
      hiss(260, 100, 1.15, 0.85, 0.04)
      edge(251, 64, 0.33, 0.18, 0.075)
      break
    case 'respawn':
      hiss(220, 3100, 0.45, 0.31)
      tone(197, 390, 0.57, 0.115)
      tone(296, 590, 0.58, 0.08, 0.035)
      break
    case 'bump':
    case 'scrape': {
      const metal = 0.25 + 0.75 * Math.sqrt(hard)
      if (type === 'bump') {
        edge(105, 46, 0.28, 0.59 * metal)
        hiss(890, 125, 0.26, 0.68 * metal)
      }
      hiss(3920, 820, 0.24, 0.38 * metal)
      tone(465, 326, 0.16, 0.17 * metal)
      edge(1320, 1050, 0.25, 0.052 * metal, 0.014)
      hiss(2130, 525, 0.18, 0.25 * metal, 0.043)
      break
    }
    case 'land': {
      const load = smoothstep(force, 3, 18)
      // Rubber, then the shock absorber and the other axle.
      hiss(1930, 324, 0.11, 0.39 + 0.33 * load)
      knock(580, 280, 0.134, 0.79 + load)
      tone(91, 56, 0.236, 0.17 + 0.22 * load)
      hiss(3620, 1480, 0.106, 0.23 + 0.14 * load, 0.033)
      edge(157, 121, 0.14, 0.113 + 0.105 * load, 0.036)
      knock(911, 637, 0.118, 0.37 + 0.27 * load, 0.071)
      tone(68, 51, 0.27, 0.2 * load, 0.061)
      break
    }
    case 'jump':
      if (material === 'air') {
        hiss(517, 3450, 0.23, 0.46)
        tone(215, 83, 0.165, 0.18)
        knock(2600, 440, 0.29, 0.53, 0.021)
      } else {
        knock(823, 547, 0.085, 1.2)
        hiss(3550, 846, 0.082, 0.51)
        tone(96, 65, 0.157, 0.21, 0.004)
        edge(251, 192, 0.111, 0.09, 0.029)
        knock(1368, 1182, 0.092, 0.76, 0.041)
        tone(910, 851, 0.172, 0.036, 0.045)
        hiss(562, 2320, 0.263, 0.34, 0.034)
      }
      break
    case 'flip':
      tone(105, 52, 0.222, 0.236)
      knock(1290, 270, 0.125, 0.85)
      hiss(578, 2670, 0.26, 0.46)
      hiss(2450, 221, 0.49, 0.41, 0.072, 0.075)
      knock(626, 392, 0.196, 0.65, 0.143)
      break
    case 'reset':
      tone(588, 586, 0.34, 0.12)
      tone(1176, 1172, 0.42, 0.1, 0.062)
      break
    case 'pad': {
      const big = force === 100
      hiss(3210, 7200, 0.119, 0.24)
      knock(1093, 1473, 0.07, 0.59)
      tone(1472, 1456, 0.207, 0.089, 0.009)
      tone(2217, 2210, 0.273, 0.056, 0.048)
      if (big) {
        tone(491, 493, 0.355, 0.12, 0.022)
        edge(2943, 2949, 0.36, 0.059, 0.09)
        hiss(291, 2180, 0.44, 0.29)
      }
      break
    }
  }
}

export function explosion(kit, dest, style, against = false) {
  const { tone, hiss, edge, knock } = kit.cue(dest)
  // The frame rattles first. As the wave reaches the stands, debris
  // spreads out across the two sides of the goal.
  knock(1130, 344, 0.19, 1.26)
  edge(163, 91, 0.176, 0.18, 0.021)
  for (const side of [-1, 1]) {
    const frame = kit.cue(dest, 1, side * 0.84)
    const start = side < 0 ? 0.054 : 0.092
    frame.hiss(782, 2890, 0.58, 0.298, start, 0.115)
    frame.knock(1527, 610, 0.27, 0.55, start + 0.127)
    frame.hiss(4330, 614, 0.38, 0.17, start + 0.257)
  }
  tone(108, 36, 1.02, 0.61)
  tone(73, 42, 1.47, 0.29, 0.079)
  hiss(2800, 130, 0.47, 0.68)
  hiss(385, 91, 1.47, 0.9, 0.04)
  if (against) {
    edge(174, 87, 1.34, 0.23, 0.07)
    edge(260, 130, 1.35, 0.13, 0.09)
    return
  }

  // A shared chord, with a different attack and spatial texture for each FX.
  const pad = [146.83, 220, 293.66, 369.99, 659.26]
  for (const [i, note] of pad.entries()) {
    const { edge } = kit.cue(dest, 1, (i % 2 ? -1 : 1) * 0.53)
    edge(note * 0.986, note, 1.84, 0.135 - i * 0.018, 0.15 + i * 0.057, 0.102)
  }
  for (const side of [-1, 1]) {
    const s = kit.cue(dest, 0.8, side * 0.78)
    const offset = side > 0 ? 0.05 : 0
    if (style === 'prism') {
      for (const [i, n] of [587, 880, 1318, 1174, 1760, 2349].entries())
        s.tone(n * 1.01, n, 0.83, 0.122 - i * 0.014, 0.055 + i * 0.092 + offset)
    } else if (style === 'plasma') {
      for (let i = 0; i < 4; i++) {
        s.edge(720 - 66 * i, 61, 0.41, 0.155 - i * 0.021, i * 0.14 + offset)
        s.hiss(3420, 134, 0.32, 0.24, i * 0.14 + offset)
      }
    } else if (style === 'solar') {
      s.hiss(163, 495, 1.95, 0.74, offset, 0.23)
      for (let i = 0; i < 12; i++) s.hiss(3310, 240, 0.17, 0.32 - i * 0.02, offset + Math.random() * 0.92)
    } else {
      s.hiss(850, 3750, 1.19, 0.3, offset + 0.12, 0.26)
      s.tone(294, 1174, 1.03, 0.093, offset + 0.048, 0.067)
    }
  }
}

export function buttonSound(kit, dest, action) {
  const { tone, hiss, knock } = kit.cue(dest)
  if (action === 'paint') {
    hiss(1880, 4700, 0.173, 0.116, 0, 0.019)
    knock(740, 519, 0.064, 0.36)
  } else if (action === 'model') {
    knock(358, 278, 0.122, 1.13)
    hiss(2780, 436, 0.117, 0.26, 0.042)
  } else if (action === 'pause' || action === 'resume' || action === 'back') {
    const up = action === 'resume'
    tone(up ? 392 : 587, up ? 392 : 587, 0.155, 0.078)
    tone(up ? 587 : 392, up ? 587 : 392, 0.23, 0.066, 0.047)
    hiss(up ? 512 : 1943, up ? 1943 : 512, 0.151, 0.12)
  } else if (action === 'camera') {
    knock(852, 816, 0.052, 0.67)
    hiss(3010, 910, 0.071, 0.13, 0.026)
  } else if (action === 'launch') {
    hiss(430, 2250, 0.38, 0.14)
    tone(196, 293.66, 0.33, 0.105)
    tone(440, 441, 0.43, 0.049, 0.06)
    tone(587, 590, 0.48, 0.041, 0.097)
  } else {
    hiss(3300, 620, 0.066, 0.094)
    tone(833, 490, 0.074, 0.069)
  }
}

export function resultSound(kit, dest, won) {
  const { tone, hiss, edge } = kit.cue(dest)
  hiss(2400, 170, 0.44, 0.18)
  const notes = won ? [293.66, 369.99, 440, 587.33] : [293.66, 261.63, 220, 146.83]
  for (const [i, hz] of notes.entries()) {
    const delay = i * (won ? 0.094 : 0.126)
    tone(hz, hz, 0.92, 0.105, delay, 0.014)
    edge(hz / 2, hz / 2, 1.08, 0.086, delay, 0.025)
  }
}
