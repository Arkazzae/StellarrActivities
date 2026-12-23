import { SCALE, HEIGHT, GRAVITY } from './world.js'

export const RADIUS = 0.275
const STANDING = 1.8, LOW = 1.12
const EPS = 1e-6
const floor = v => Math.floor((v+EPS)*SCALE)
const top = v => Math.floor((v-EPS)*SCALE)

// The player's horizontal footprint is square. Touching a wall or standing
// exactly on a cell face is legal, overlapping a cell by any distance is not.
function blocked(world,x,y,z,height) {
  if (y < (world.earth ? (1-world.earth.depth)/SCALE : 0)-EPS || !world.onLand(x,z,RADIUS)) return true
  const x1 = top(x+RADIUS), y1 = Math.min(HEIGHT-1,top(y+height)), z1 = top(z+RADIUS)
  for (let j = floor(y); j <= y1; j++)
    for (let k = floor(z-RADIUS); k <= z1; k++)
      for (let i = floor(x-RADIUS); i <= x1; i++)
        if (world.solid(i,j,k)) return true
  return false
}

export class Player {
  vx = 0
  vy = 0
  vz = 0
  speed = 0
  grounded = true
  crouched = false
  height = STANDING
  eyeHeight = STANDING-0.15
  jumpHeld = false
  jumpBuffer = 0
  grace = 0

  constructor({x,y=0,z,yaw=0,pitch=0}) {
    this.x = x
    this.y = y
    this.z = z
    this.yaw = yaw
    this.pitch = pitch
    this.grounded = y === 0
  }

  get eye() {
    return [this.x,this.y+this.eyeHeight,this.z]
  }

  get dir() {
    const c = Math.cos(this.pitch)
    return [Math.sin(this.yaw)*c,Math.sin(this.pitch),-Math.cos(this.yaw)*c]
  }

  step(world,keys,dt) {
    this.crouched = keys.has('KeyC') || keys.has('ControlLeft') || keys.has('ControlRight') ||
      (this.crouched && blocked(world,this.x,this.y,this.z,STANDING))
    this.height = this.crouched ? LOW : STANDING
    const forward = Number(keys.has('KeyW'))-Number(keys.has('KeyS'))
    const side = Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight')
    const pace = (this.crouched ? 2 : sprint ? 6.7 : 4.1) / Math.max(1,Math.hypot(forward,side))
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    const blend = 1-Math.exp(-dt*(this.grounded ? 18 : 4))
    this.vx += ((forward*s + side*c)*pace-this.vx)*blend
    this.vz += ((side*s - forward*c)*pace-this.vz)*blend

    const jump = keys.has('Space')
    this.jumpBuffer = jump && !this.jumpHeld ? 0.12 : this.jumpBuffer-dt
    this.jumpHeld = jump
    this.grace = this.grounded ? 0.09 : this.grace-dt
    if (this.jumpBuffer > 0 && this.grace > 0) {
      this.vy = 4.65
      this.grounded = false
      this.grace = this.jumpBuffer = 0
    }

    // Substeps prevent tunnelling through one-cell walls or thin catwalks.
    const n = Math.ceil(dt*180)
    for (let i = 0; i < n; i++) this.move(world,dt/n)
    this.speed = Math.hypot(this.vx,this.vz)
    this.eyeHeight += (this.height-0.15-this.eyeHeight)*(1-Math.exp(-dt*17))
    if (this.crouched) this.eyeHeight = Math.min(this.eyeHeight,this.height-0.05)
  }

  move(world,h) {
    if (this.vx && !this.slide(world,this.x+this.vx*h,this.z)) this.vx = 0
    if (this.vz && !this.slide(world,this.x,this.z+this.vz*h)) this.vz = 0
    const y = this.y+(this.vy-.5*GRAVITY*h)*h
    this.vy -= GRAVITY*h
    this.grounded = false
    if (blocked(world,this.x,y,this.z,this.height)) {
      if (this.vy < 0) {
        this.y = floor(this.y)/SCALE
        this.grounded = true
      } else {
        this.y = (top(this.y+this.height)+1)/SCALE-this.height
      }
      this.vy = 0
    } else this.y = y
  }

  // Co-op deposits identical rubble for all players. Resolve the local
  // overlap afterwards so one player's position never alters the field.
  separateFromDoor(world) {
    if(!blocked(world,this.x,this.y,this.z,this.height)) return
    // Leave through the nearest clear side of a moving leaf. A vertical
    // escape alone could carry a player all the way up to the roof.
    for(let i=1;i<=6;i++) {
      const step=i/SCALE
      for(const [dx,dz] of [[step,0],[-step,0],[0,step],[0,-step]]) {
        if(blocked(world,this.x+dx,this.y,this.z+dz,this.height)) continue
        this.x+=dx
        this.z+=dz
        return
      }
    }
    this.escapeRubble(world)
  }

  escapeRubble(world) {
    if (!blocked(world,this.x,this.y,this.z,this.height)) return
    let y = Math.ceil(this.y*SCALE)
    while (y<HEIGHT && blocked(world,this.x,y/SCALE,this.z,this.height)) y++
    this.y = y/SCALE
    this.vy = 0
  }

  slide(world,x,z) {
    if (blocked(world,x,this.y,z,this.height)) {
      if (!this.grounded) return false
      // Step up at most three cells. Check above the old footprint as
      // well, so a stair cannot push the player's head through the ceiling.
      let rise = 1/SCALE
      while (rise <= 3/SCALE && blocked(world,x,this.y+rise,z,this.height)) rise += 1/SCALE
      if (rise > 3/SCALE || blocked(world,this.x,this.y+rise,this.z,this.height)) return false
      this.y += rise
      this.eyeHeight -= rise
    }
    this.x = x
    this.z = z
    return true
  }
}
