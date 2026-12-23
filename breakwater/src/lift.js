import { forkBounds } from './harbour.js'
import { M } from './materials.js'
import { SCALE, HEIGHT } from './world.js'

const HALF_PI = Math.PI/2
const clamp = (x,lo,hi) => Math.max(lo,Math.min(x,hi))
const approach = (x,target,rate) => x + clamp(target-x,-rate,rate)
const MAX_DROP = 3 // cells, matching the walkable curb height

function roadLevel(earth,x,z) {
  if (!earth) return 0
  const i = Math.floor(x*SCALE), k = Math.floor(z*SCALE)
  if (!earth.open.has(i+k*earth.width)) return 0
  for (let drop=1; drop<=MAX_DROP; drop++)
    if (earth.get(i,-drop-1,k)) return -drop
  return -Infinity
}

// Keep the original axle footprints even on damaged vehicles. A tyre can
// bridge a narrow crack as long as part of its tread still rests on road.
function tyrePatches(voxels) {
  const patches = [[],[],[],[]]
  for (const [f,y,r,id] of voxels)
    if (id===M.Rubber && y<1/SCALE) patches[(f>0?1:0)+(r>0?2:0)].push([f,r])
  return patches
}

// A parked machine is a rigid body, separate from the destructible yard.
// In model space the forks point along +X and the driver's right is +Z.
export class Lift {
  voxels = []
  yaw = HALF_PI
  rx = 0
  ry = 0
  rz = 0
  y = 0
  driving = false
  speed = 0
  steer = 0
  cooldown = 0
  entrySide = 1

  constructor(world,custom=false,origin=forkBounds) {
    this.world = world
    if (custom) return
    const {w,d,h} = forkBounds
    const {x,z} = origin
    this.x = (x+13.5)/SCALE
    this.z = (z+d/2)/SCALE
    const skin = []
    // Keep an exact collision skin instead of treating the gap between
    // fork tines and the empty space above them as a solid cuboid.
    for (let j = 0; j < h; j++) for (let k = z; k < z+d; k++) for (let i = x; i < x+w; i++) {
      const id = world.get(i,j,k)
      if (!id) continue
      const a = (i+0.5)/SCALE-this.x, b = (k+0.5)/SCALE-this.z
      this.voxels.push([a,(j+0.5)/SCALE,b,id])
      if (!world.get(i-1,j,k) || !world.get(i+1,j,k) ||
          !world.get(i,j,k-1) || !world.get(i,j,k+1)) skin.push([a,b,j])
    }
    world.box(x,0,z,w,h,d,0)
    // Prefer a broad contact at bumper height when many cells hit at once.
    skin.sort((a,b) => Math.abs(a[2]-10)-Math.abs(b[2]-10))
    this.skin = new Float32Array(skin.flat())
    world.reserved = (i,j,k) => {
      if (j < 0 || j >= h) return false
      const [f,r] = this.local((i+0.5)/SCALE,(k+0.5)/SCALE)
      return f > -1.75 && f < 2.3 && Math.abs(r) < 1.25 ||
        j < 3 && f > 2.1 && f < 3.9 && Math.abs(r) < 0.95
    }
  }

  local(x,z) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    return [(x-this.x)*s-(z-this.z)*c, (x-this.x)*c+(z-this.z)*s]
  }

  point(f,r) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    return [this.x+f*s+r*c,this.z-f*c+r*s]
  }

  near(p) {
    if (this.driving || p.y > 3.5 || p.eye[1] < .5) return false
    const [f,r] = this.local(p.x,p.z)
    if (Math.hypot(f,r) > 3.25) return false
    // Do not allow climbing through a workshop wall into the cab.
    const dest = [this.x-p.x,1.9-p.eye[1],this.z-p.z]
    return !this.world.ray(p.eye,dest,Math.hypot(...dest))
  }

  toggle(world,p) {
    if (!this.driving) {
      if (!this.near(p)) return false
      this.entrySide = Math.sign(this.local(p.x,p.z)[1]) || 1
      this.driving = true
      this.seat(p)
    } else {
      const exit = this.exit(world)
      if (!exit) return false
      this.driving = false
      this.speed = this.steer = this.rx = this.rz = 0
      ;[p.x,p.y,p.z] = exit
      p.grounded = true
      p.yaw = this.yaw
      p.pitch = 0
    }
    p.vx = p.vy = p.vz = p.speed = p.jumpBuffer = p.grace = 0
    p.height = 1.8
    p.eyeHeight = 1.65
    p.crouched = false
    return true
  }

  exit(world) {
    const side = this.entrySide*1.78
    for (const [f,r] of [[0,side],[0,-side],[-1,side],[-1,-side],[1,side],[1,-side],[-2.4,0]]) {
      const [x,z] = this.point(f,r)
      if (!world.onLand(x,z,.3)) continue
      if (this.blockedExit?.(x,z)) continue
      const delta = [x-this.x,0,z-this.z]
      if (world.ray([this.x,1.7,this.z],delta,Math.hypot(...delta))) continue
      // Look for both a floor and full standing clearance over the footprint.
      const floor = roadLevel(world.earth,x,z)
      if (floor < -MAX_DROP) continue
      for (let level = floor; level <= 4; level++) {
        if (clear(world,x,level/SCALE,z,1.8)) return [x,level/SCALE,z]
      }
    }
    return null
  }

  seat(p) {
    p.x = this.x
    p.z = this.z
    p.y = 1.2
    p.yaw = this.yaw
    p.pitch = 0
    p.grounded = false
  }

  // Resolve a walking player against the cab in its own coordinate system,
  // sliding along its sides. The low tines can be jumped over.
  avoid(world,p) {
    if (p.y+p.height <= this.y) {
      this.lastWalk = null
      return
    }
    const [f,r] = this.local(p.x,p.z)
    const box = this.bounds
    const forks = !box && f > 2.59 && f < 4.18 && p.y < 0.26 && Math.abs(r) < 1.23
    const back = box?.back ?? -2.04, front = box?.front ?? 2.59, width = forks ? 1.23 : box?.width ?? 1.55
    if (p.y < (box?.height ?? 3.45) && f > back && f < front && Math.abs(r) < width || forks) {
      const fEdge = forks ? 4.18 : f > (front+back)/2 ? front : back
      const rEdge = r >= 0 ? width : -width
      const [x,z] = Math.abs(f-fEdge) < Math.abs(r-rEdge) ? this.point(fEdge,r) : this.point(f,rEdge)
      if (clear(world,x,p.y,z,p.height)) {
        p.x = x
        p.z = z
      } else if (this.lastWalk) {
        p.x = this.lastWalk[0]
        p.z = this.lastWalk[1]
      }
    }
    this.lastWalk = [p.x,p.z]
  }

  step(world,p,keys,dt) {
    if (!this.driving) {
      this.avoid(world,p)
      return
    }
    const throttle = Number(keys.has('KeyW'))-Number(keys.has('KeyS'))
    const turn = Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight')
    const brake = keys.has('Space') || throttle*this.speed < 0
    const oldSpeed = this.speed
    this.steer = approach(this.steer,turn+(this.drift ?? 0),dt*5.6)
    const power = this.power ?? 1
    const goal = (throttle > 0 ? (sprint ? 11 : 8) : throttle*5.2)*power
    this.speed = approach(this.speed,brake ? 0 : goal,dt*(brake ? 15 : throttle && power ? 6.4*Math.max(.5,power) : 4.7))
    this.cooldown = Math.max(0,this.cooldown-dt)
    // Steering occurs around the front axle. The tail swings out as on a
    // rear-steering lift truck. Bound travel of the outermost fork tip.
    const turnRate = this.steer*clamp(this.speed/2.5,-1.85,1.85)
    const n = Math.ceil((Math.abs(this.speed) + 4*Math.abs(turnRate))*dt/0.085)
    for (let i = 0; i < n; i++) {
      if (!this.advance(world,turnRate*dt/n,this.speed*dt/n)) break
    }
    const load = clamp((oldSpeed-this.speed)*0.004,-0.032,0.032)
    const lean = -this.steer*this.speed*0.0025
    this.rx = approach(this.rx,lean*Math.sin(this.yaw)+load*Math.cos(this.yaw),dt*0.35)
    this.rz = approach(this.rz,-lean*Math.cos(this.yaw)+load*Math.sin(this.yaw),dt*0.35)
    this.ry = HALF_PI-this.yaw
    this.seat(p)
  }

  // Debris at rest is shoved aside when it weighs less than the machine.
  // Larger sections stop it like a wall.
  push(world,i,j,k,dir) {
    this.stuck = null
    const body = world.loose(i,j,k)
    if (!body) return true
    if (body.mass > 1900 || Math.abs(this.speed) < .3) {
      this.stuck = body
      return false
    }
    this.speed *= 1-Math.min(.45,body.mass/3600)
    world.space.thaw(body)
    return true
  }

  advance(world,turn,distance) {
    const yaw = this.yaw+turn
    const s = Math.sin(yaw), c = Math.cos(yaw)
    const pivot = this.bounds ? -0.91 : 0.86
    const x = this.x+s*distance+pivot*(Math.sin(this.yaw)-s)
    const z = this.z-c*distance-pivot*(Math.cos(this.yaw)-c)
    if (world.earth?.open.size) {
      this.patches ??= tyrePatches(this.original ?? this.voxels)
      for (const patch of this.patches) {
        let supported = false
        for (const [f,r] of patch) {
          if (roadLevel(world.earth,x+s*f+c*r,z-c*f+s*r) >= -MAX_DROP) {
            supported = true
            break
          }
        }
        if (!supported) {
          this.speed = 0
          return false
        }
      }
    }
    if (this.collide?.(x,z,yaw)) return false
    const skin = this.skin
    for (let k = 0; k < skin.length; k += 3) {
      const i = Math.floor((x+s*skin[k]+c*skin[k+1])*SCALE)
      const j = skin[k+2]
      const u = Math.floor((z-c*skin[k]+s*skin[k+1])*SCALE)
      if (!world.onLand((i+.5)/SCALE,(u+.5)/SCALE)) {
        this.speed = 0
        return false
      }
      const id = world.get(i,j,u)
      if (!id && this.push(world,i,j,u,[s,0,-c])) continue
      if (!id && !this.stuck || (j === 0 && !world.get(i,1,u))) continue
      if (Math.abs(this.speed) < 2.6) this.speed = 0
      else if (!this.cooldown) {
        const axis = Math.abs(s) >= Math.abs(c) ? 0 : 2
        const normal = [0,0,0]
        normal[axis] = -Math.sign((axis === 0 ? s : -c)*this.speed)
        const point = [(i+0.5+normal[0]*0.5)/SCALE,(j+0.5)/SCALE,(u+0.5+normal[2]*0.5)/SCALE]
        const hit = {point,normal,id,distance:0}
        const count = this.stuck ? world.strike({...hit,body:this.stuck,id:this.stuck.nodes[0].ids[0]},2,[s,0,-c]) : world.hit(hit,2)
        this.crumple?.(point,Math.abs(this.speed))
        this.speed *= 0.85-Math.min(0.25,count*0.0001)
        this.cooldown = 0.085
        this.onSmash?.(hit,count)
      }
      return false
    }
    this.x = x
    this.z = z
    this.yaw = yaw
    return true
  }
}

function clear(world,x,y,z,height) {
  if (!world.onLand(x,z,.275)) return false
  const top = Math.min(HEIGHT,Math.ceil((y+height-1e-6)*SCALE))
  for (let j = Math.floor((y+1e-6)*SCALE); j < top; j++)
    for (let i = Math.floor((x-0.275)*SCALE); i < (x+0.275)*SCALE; i++)
      for (let k = Math.floor((z-0.275)*SCALE); k < (z+0.275)*SCALE; k++)
        if (world.solid(i,j,k)) return false
  return true
}
