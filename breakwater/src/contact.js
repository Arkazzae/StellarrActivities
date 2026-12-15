// Short-lived additive dots keep the bright spot attached to the current
// contact. The cooling sparks continue their arcs when the tool moves away.
export const contactKinds = [
  {
    name: 'hotSpot', maxEmitters: 1, capacity: 10,
    life: [.047, .064], size: [.043, .057],
    sizeOverLife: [[0, 1], [.38, .91], [1, .17]],
    color: [[0, 8.5, 7.8, 6, 1], [.46, 6.4, 3.6, 1.12, .91], [1, 2, .22, .02, 0]],
  },
  {
    name: 'hotFleck', maxEmitters: 1, capacity: 44,
    life: [.105, .405], speed: [.86, 3.5], spread: 2.12,
    size: [.003, .009], align: 'velocity', stretch: .024,
    sizeOverLife: [[0, 1], [.54, .82], [1, .14]],
    gravity: [0, -11.2, 0], ground: { height: .005, bounce: .26, friction: .43 },
    color: [[0, 11, 9.1, 6.6, 1], [.23, 8.5, 3.75, .68, 1],
      [.64, 5.2, .86, .062, .89], [1, 1.6, .16, 0, 0]],
  },
  {
    name: 'hotHalo', maxEmitters: 1, capacity: 8,
    life: [.053, .097], size: [.105, .165],
    sizeOverLife: [[0, .48], [.25, 1], [1, 1.25]],
    color: [[0, 1.3, .92, .4, .44], [.39, 2.8, .83, .086, .24], [1, 1, .17, .01, 0]],
  },
]

export function createContact(scene, lightIndex) {
  const fx = scene.particles
  const emitters = contactKinds.map(kind => fx.addEmitter(kind.name))
  const lamp = { kind: 'point', position: [0, 0, 0], range: 1.12, color: [1, .57, .235], intensity: 0 }
  let time = 0, dots = 0, sparks = 0

  function off() {
    if (lamp.intensity === 0) return
    lamp.intensity = 0
    scene.setLight(lightIndex, lamp)
    time = dots = sparks = 0
  }

  function update(point, dt) {
    if (!point) return off()
    if (dt <= 0) return
    const [x, y, z] = point
    for (const id of emitters) fx.setEmitterPosition(id, x, y, z)
    time += dt
    const pulse = Math.sin(time * 49) + .58 * Math.sin(time * 93)
    // An immediate flash on contact, then fractional emission budgets
    // so the light and spark density are independent of frame rate.
    const first = lamp.intensity === 0
    dots += dt * 58
    sparks += dt * (52 + 19 * pulse)
    if (first || dots >= 1) {
      fx.burst(emitters[0], first ? 1 : Math.min(3, Math.floor(dots)))
      fx.burst(emitters[2], 1)
    }
    if (first || sparks >= 1) fx.burst(emitters[1], first ? 4 : Math.min(7, Math.floor(sparks)))
    dots %= 1
    sparks %= 1
    lamp.position[0] = x
    lamp.position[1] = y
    lamp.position[2] = z
    lamp.intensity = .42 + .083 * pulse + .26 * Math.exp(-time * 13)
    scene.setLight(lightIndex, lamp)
  }

  function reset() {
    off()
    for (let i = 0; i < emitters.length; i++) {
      fx.removeEmitter(emitters[i], true)
      emitters[i] = fx.addEmitter(contactKinds[i].name)
    }
  }

  return { update, reset }
}
