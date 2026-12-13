import { turf } from './turf.js'
import { FIELD as F, RIDE } from './field.js'
import { random, texture, glowTex, paint, basic, TAU, plane, V } from './art.js'
export { pads } from './pickups.js'

// Bake the broad lighting and cut pattern once. Ground and blades use the
// very same atlas on every backend. Punctual lights and shadows stay live.
function stripedLawn(c, w, h) {
  const rand = random(72)
  const pixels = c.createImageData(w, h)
  const rgba = pixels.data
  let index = 0
  for (let j = 0; j < h; j++) {
    const z = (((j + 0.5) / h) * 2 - 1) * F.z
    const cutZ = Math.cos(z * 0.54) > 0 ? 1 : 0
    const end = F.z - Math.abs(z)
    for (let i = 0; i < w; i++) {
      const x = (((i + 0.5) / w) * 2 - 1) * F.x
      const cutX = Math.sin(x * 0.62) < 0 ? 1 : 0
      const beam = 0.5 + 0.5 * Math.cos((x + z * 0.23) * 0.142) * Math.cos((z - x * 0.18) * 0.152)
      const border = Math.min(1, Math.min(end, F.x - Math.abs(x)) / 19)
      const shade =
        0.76 + 0.24 * border - 0.11 * Math.max(0, Math.abs(x) / F.x - 0.4) * Math.cos(z * 0.39 + x * 0.4)
      const mow = 0.68 + 0.29 * cutX + 0.35 * cutZ
      const patch = 0.5 + 0.27 * Math.sin(x * 2.9 + Math.cos(z * 4.2)) + 0.23 * Math.cos(z * 2.76 - x * 1.41)
      const rough = rand() * 0.067 + 0.072 * patch
      const intensity = Math.sqrt(mow * shade * (0.765 + 0.43 * beam ** 3 + rough))
      const wear = patch * Math.max(0, 1 - Math.hypot(x, end * 1.35) / 16)
      const spill = 14 * Math.exp(-0.32 * end)
      rgba[index++] = (43 + 30 * beam + 6 * cutX + 38 * wear) * intensity + (z < 0 ? spill : 0)
      rgba[index++] = (101 + 33 * beam + 9 * cutX - 9 * wear) * intensity
      rgba[index++] = (68 - 10 * beam + 3 * cutZ) * intensity + (z > 0 ? spill : 0)
      rgba[index++] = 255
    }
  }
  c.putImageData(pixels, 0, 0)
}

function grassGrain(c, w, h) {
  const rand = random(730)
  c.fillStyle = '#808080'
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 19000; i++) {
    const x = rand() * w,
      y = rand() * h
    const lum = rand() * 195 + 30
    c.strokeStyle = 'rgb(' + lum + ',' + lum + ',' + lum + ')'
    c.lineWidth = 0.85 + rand() * 1.28
    c.beginPath()
    for (let j = 0; j < 3; j++) {
      c.moveTo(x + j * 1.3, y)
      c.lineTo(x + j * 2.2 + rand() * 1.9 - 2, y - rand() * 5 - 1.6)
    }
    c.stroke()
  }
}

function fieldPaint() {
  // All markings use playing-field coordinates, including the goal mouth.
  return texture(3072, 4096, (c, width, height) => {
    c.imageSmoothingQuality = 'high'
    c.drawImage(texture(768, 1024, stripedLawn).image, 0, 0, width, height)
    c.save()
    c.globalAlpha = 0.93
    c.translate(width / 2, height / 2)
    c.scale(width / (2 * F.x), height / (2 * F.z))
    c.lineJoin = 'round'
    const path = (points, color, lineWidth = 0) => {
      c.beginPath()
      for (const [x, z] of points) c.lineTo(x, z)
      if (!lineWidth) {
        c.fillStyle = color
        c.fill()
      } else {
        c.strokeStyle = color
        c.lineWidth = lineWidth
        c.stroke()
      }
    }
    const arc = (r, color, stroke, z = 0, start = 0, end = TAU) => {
      c.beginPath()
      c.arc(0, z, r, start, end)
      c.strokeStyle = color
      c.lineWidth = stroke
      c.stroke()
    }
    const ice = '#d4edee'
    for (const s of [-1, 1]) {
      c.save()
      c.scale(1, s)
      const blue = s === 1
      const team = blue ? '#0c6dff' : '#fe6915',
        accent = blue ? '#49bcff' : '#ffc277',
        dark = blue ? '#104397' : '#ae3909'
      const x = F.x,
        z = F.z
      const line = z - 16
      const box = [
        [-38, z],
        [-23, line],
        [23, line],
        [38, z],
      ]
      path(box, blue ? '#0a378160' : '#d2531670')
      c.save()
      c.clip()
      // Converging inlays point towards the goal, leaving the central lane clear.
      for (const sign of [-1, 1]) {
        c.save()
        c.scale(sign, 1)
        for (let i = 0; i < 11; i++) {
          const base = 1 + i * 3.86
          path(
            [
              [base, line - 1],
              [base + 2.35, line - 1],
              [base + 10, z + 1],
              [base + 7.65, z + 1],
            ],
            team,
          )
          path(
            [
              [base, line - 1],
              [base + 7.65, z + 1],
            ],
            accent,
            0.085,
          )
        }
        c.restore()
      }
      c.restore()
      path(box, ice, 0.165)
      arc(18.8, ice, 0.175, line + 11.5, Math.PI * 1.21, Math.PI * 1.79)
      arc(18.25, team, 0.092, line + 11.5, Math.PI * 1.22, Math.PI * 1.78)
      // Center circle and calibration dashes.
      arc(13.45, team, 0.39, 0, 0, Math.PI)
      arc(13.04, ice, 0.175, 0, 0, Math.PI)
      arc(4.5, team, 0.29, 0, 0, Math.PI)
      arc(4.17, ice, 0.139, 0, 0, Math.PI)
      for (let i = 0; i < 36; i++)
        arc(
          14.12,
          i % 3 ? accent : ice,
          i % 3 ? 0.102 : 0.24,
          0,
          (i * Math.PI) / 36,
          ((i + 0.62) * Math.PI) / 36,
        )
      path(
        [
          [-x, 0],
          [x, 0],
        ],
        ice,
        0.246,
      )
      for (let side of [-1, 1]) {
        c.save()
        c.scale(side, 1)
        const edge = x - 6.7
        const stripe = [
          [edge, 0.5],
          [edge, z - 17],
          [x - 17, z - 6.7],
          [31, z - 6.7],
        ]
        path(stripe, ice, 0.18)
        path(
          [
            [edge + 1, 0],
            [edge + 1, z - 16.5],
            [x - 16.5, z - 5.7],
            [31, z - 5.7],
          ],
          team,
          0.68,
        )
        path(
          [
            [edge + 2, 0],
            [edge + 2, z - 16],
            [x - 16, z - 4.7],
            [31, z - 4.7],
          ],
          dark,
          1.3,
        )
        for (let i = 0; i < 10; i++) {
          const a = 3 + i * 5.2
          path(
            [
              [edge - 2.1, a],
              [edge - 0.8, a + 1.3],
              [edge - 0.8, a + 2.2],
              [edge - 2.1, a + 0.9],
            ],
            team,
          )
        }
        // Outside routes and team-colour cuts by the kickoff line.
        path(
          [
            [14, 1],
            [29, 1],
            [edge, 22],
            [edge, 25],
            [28, 2.4],
            [14, 2.4],
          ],
          dark,
        )
        path(
          [
            [14, 1],
            [29, 1],
            [edge, 22],
          ],
          team,
          0.186,
        )
        path(
          [
            [11, 17],
            [23, 17],
            [edge, 45],
            [edge, 49],
            [22, 20],
            [14, 20],
          ],
          team,
        )
        path(
          [
            [12.5, 17.4],
            [22.8, 17.4],
            [edge, 45.55],
          ],
          accent,
          0.124,
        )
        path(
          [
            [16, 21],
            [21.5, 21],
            [43, 42.5],
            [41.8, 42.5],
            [21, 21.8],
            [16.8, 21.8],
          ],
          dark,
        )
        path(
          [
            [3.7, 51.25],
            [5.3, 52.85],
            [15.4, 52.85],
            [19.9, 48.35],
            [23, 48.35],
            [16.95, 54.4],
            [6.8, 54.4],
          ],
          team,
        )
        path(
          [
            [4, 51.84],
            [5.4, 53.27],
            [15.96, 53.27],
            [20.7, 48.53],
          ],
          accent,
          0.097,
        )
        path(
          [
            [3, 52.6],
            [4.05, 53.65],
            [3.6, 53.65],
            [2.75, 52.8],
          ],
          ice,
        )
        path(
          [
            [2.58, 53.32],
            [3.28, 54.02],
            [2.86, 54.02],
            [2.36, 53.52],
          ],
          ice,
        )
        for (let i = 0; i < 4; i++) {
          const a = 7 + i * 1.7
          path(
            [
              [a, 43],
              [a + 1, 43],
              [a + 4.4, 38.7],
              [a + 3.4, 38.7],
            ],
            team,
          )
        }
        path(
          [
            [0.75, 33.6],
            [14, 33.6],
            [20, 27.6],
          ],
          ice,
          0.15,
        )
        path(
          [
            [0.75, 34.35],
            [14.5, 34.35],
            [20.4, 28.45],
          ],
          team,
          0.365,
        )
        c.restore()
      }
      c.restore()
    }
    arc(2, ice, 0.135)
    c.restore()
    // Stagger the pattern scales so no repeat stands out from a high camera.
    const grain = texture(512, 512, grassGrain)
    c.globalCompositeOperation = 'overlay'
    c.fillStyle = c.createPattern(grain.image, 'repeat')
    for (const [scale, opacity] of [
      [0.44, 0.32],
      [0.91, 0.123],
      [2.93, 0.038],
    ]) {
      c.save()
      c.globalAlpha = opacity
      c.scale(scale, scale)
      c.fillRect(0, 0, width / scale, height / scale)
      c.restore()
    }
  })
}

function lightPool(scene, color, w, h) {
  const mat = basic(color, { map: glowTex, additive: true, opacity: 0.08 })
  const spot = plane(scene, mat, w, h)
  spot.rotation.x = -Math.PI / 2
  spot.visible = false
  return spot
}

export function pitch(scene, pads) {
  const ground = paint(0xffffff, 0, 0.96, { map: fieldPaint() })
  const field = plane(scene, ground, F.x * 2, F.z * 2)
  field.rotation.x = -Math.PI / 2
  field.receiveShadow = true
  const updateBlades = turf(scene, ground, pads, random(477))
  const pools = Array.from({ length: 8 }, () => ({
    flame: lightPool(scene, 0xff6821, 3.8, 3.8),
    head: lightPool(scene, 0xa7dfff, 5.2, 3.8),
  }))
  const ahead = V()
  return (camera, cars, ball) => {
    updateBlades(camera, cars, ball)
    for (let i = 0; i < pools.length; i++) {
      const car = cars[i],
        { flame, head } = pools[i]
      head.visible = flame.visible = !!car && !car.demoTime && car.p.y < RIDE + 1.6
      if (!head.visible) continue
      ahead.set(0, 0, -1).applyQuaternion(car.q)
      const strength = Math.exp(-Math.max(0, car.p.y - RIDE) * 3.2)
      flame.position.set(car.p.x - ahead.x * 1.37, 0.078, car.p.z - ahead.z * 1.37)
      flame.material.opacity = (car.boosting ? 0.76 : car.throttle < 0 ? 0.29 : 0.11) * strength
      head.position.set(car.p.x + ahead.x * 2.22, 0.078, car.p.z + ahead.z * 2.22)
      head.material.opacity = 0.13 * strength
      head.rotation.z = Math.atan2(ahead.z, -ahead.x)
    }
  }
}
