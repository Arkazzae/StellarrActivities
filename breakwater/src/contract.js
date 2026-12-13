const reach = 2.2
const boardingRadius = 2.5
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

export class Contract {
  count = 0
  active = false
  remaining = 90
  elapsed = 0
  outcome = ''

  constructor(level, sandbox = false) {
    this.sandbox = sandbox
    this.targets = level.targets
    for (const target of this.targets) target.taken = false
    this.exit = { x: level.spawn.x, y: 1, z: level.spawn.z, name: 'Prom' }
  }

  // Navigation stays horizontal even on a roof. Picking requires a clear
  // three-dimensional path to the case from the player's current eye height.
  destination(player) {
    if (this.sandbox) return null
    let nearest = null
    for (const target of this.targets) {
      if (!target.taken && (!nearest || distance(player, target) < distance(player, nearest))) {
        nearest = target
      }
    }
    return nearest ?? this.exit
  }

  nearby(world, player) {
    if (this.sandbox || this.outcome) return null
    const eye = player.eye
    for (const target of this.targets) {
      if (target.taken) continue
      const delta = [target.x - eye[0], target.y - eye[1], target.z - eye[2]]
      const length = Math.hypot(...delta)
      if (length <= reach && !world.ray(eye, delta, length)) return target
    }
    return null
  }

  collect(world, player) {
    const target = this.nearby(world, player)
    if (!target) return null
    target.taken = true
    this.count++
    this.active = true
    return target
  }

  step(player, dt) {
    if (this.outcome) return
    this.elapsed += this.active ? Math.min(dt, this.remaining) : dt
    if (!this.active) return
    this.remaining -= dt
    // Allow for rounding when a fixed step lands exactly on the deadline.
    if (this.remaining < 1e-9) {
      this.remaining = 0
      this.outcome = 'lost'
    } else if (this.count === this.targets.length && distance(player, this.exit) <= boardingRadius) {
      this.outcome = 'won'
    }
    if (this.outcome) this.active = false
  }
}
