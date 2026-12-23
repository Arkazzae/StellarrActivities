import { Stepper } from 'zorzajs/core'
import { World, SCALE, sheet } from './world.js'
import { Player } from './player.js'
import { Fleet, driveMask } from './vehicles.js'
import { buildDistrict } from './district.js'
import { buildMole } from './mole.js'
import { sites } from './sites.js'
import { durations, contactPhase } from './tools.js'
import { action, slots } from './equipment.js'
import { FieldTools } from './field-tools.js'
import { M, density } from './materials.js'
import { Fire } from './fire.js'
import { Cable } from './cables.js'
import { CameraMotion } from './motion.js'
import { Fixtures } from './fixtures.js'
import { Doors } from './doors.js'

const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x))
const towards = (yaw,pitch) => [Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)]

const builders = {mill:buildDistrict,mole:buildMole}

export class Game {
  keys = new Set()
  constructor(sound, notify, error, site = sites.mill) {
    this.site = site
    this.world = new World(site.width*SCALE,site.depth*SCALE)
    this.world.site = site
    this.fire = new Fire(this.world)
    this.level = builders[site.id](this.world)
    this.fleet = new Fleet(this.world,this.level.parking)
    this.doors = new Doors(this.world)
    this.lift = this.fleet.vehicles[0]
    this.sound = sound
    this.notify = notify
    this.error = error
    this.world.track()
    this.fire.onBurn = count=>{this.destroyed += count}
    this.world.onFracture = (point,id,count,tree) => {
      this.displaced += count
      if (this.replaying) return
      if (tree) return sound.tree?.(false,point,this.player)
      this.motion.collapse(point,count*.4,this.player)
      this.view?.fracture?.(point,id,count,false)
      if(count>140) sound.collapse?.(count,id,point,this.player)
    }
    // A joint gave way. The wall groans and sheds dust before it falls.
    this.world.onCrack = (point,id,faces) => {
      if (this.replaying) return
      this.view?.crack?.(point,id,faces)
      sound.crack?.(faces,id,point,this.player)
    }
    this.world.onSettle = () => { this.overlap = true }
    this.world.onImpact = (point,id,count,tree,impactSpeed=8) => {
      if (this.coop) this.overlap = true
      if (this.replaying) return
      // Express kinetic energy as the equivalent number of ordinary cells
      // striking at 8 m/s. A yielding canopy absorbs most of its own fall.
      const energy = count*(tree ? .025 : density[id])*(impactSpeed/8)**2
      if (!(energy>0)) return
      this.motion.collapse(point,energy,this.player)
      if (tree) sound.tree?.(true,point,this.player,energy)
      else sound.collapse?.(energy,id,point,this.player,true)
      this.view?.fracture?.(point,id,energy,true)
    }
    this.reset()
  }
  reset() {
    // Alone, a collapse that is too much for the machine plays a little slower
    // instead of stuttering. In company everyone has to keep the same time.
    this.clock = new Stepper({rate:90,maxSteps:this.coop?12:4},dt => this.fixed(dt))
    this.keys.clear()
    this.pendingUse = null
    const {world,level} = this
    if (this.player) {
      world.resetStructure()
      world.restore()
      world.seed = 7463
      this.fleet.reset()
      this.doors.reset()
      this.sound.drive(false,0)
      this.sound.spray(-1)
      this.sound.fire(0)
      this.fire.reset()
      this.view?.reset()
    }
    world.survey()
    this.orbit = this.tilt = this.lookTime = 0
    this.lastInput = this.resend = 0
    for (const car of this.fleet.vehicles) {
      car.onSmash = (hit,count)=>this.contact(hit,count,2,this.driving===car)
    }
    this.cables = level.cables.map(pins=>new Cable(pins))
    this.motion = new CameraMotion()
    this.fixtures = new Fixtures(level,world)
    this.player = new Player(level.spawn)
    this.overlap = false
    this.sharedTime = 0
    if (this.coop) this.spawnAtSeat()
    this.tool = this.requested = 0
    this.swap = this.phase = this.walk = this.time = this.shake = 0
    this.resistance = 0
    this.displaced = this.destroyed = this.swayX = this.swayY = this.hitPulse = 0
    this.attacking = this.torch = false
    this.field = new FieldTools(this)
    this.holding = this.placing = false
    this.sprayTime = this.cutTime = 0
    this.cutPoint = null
  }
  surface() {
    if(this.driving || this.player.y>=-.4) return
    this.keys.clear()
    this.attacking=false
    this.pendingUse=null
    this.player=new Player(this.level.spawn)
    // The spawn pavement may itself have been mined. Find intact footing.
    const p=this.player
    for(let i=0;i<80;i++) {
      const z=this.level.spawn.z+i*.4
      if(this.world.get(Math.floor(p.x*8),-1,Math.floor(z*8))) { p.z=z; break }
    }
    p.escapeRubble(this.world)
    this.view?.engine.cut()
    this.notify('Back on the surface')
  }
  spawnAtSeat() {
    this.player = new Player(this.level.spawn)
    this.player.x += [0,1.35,-1.35,2.7][this.coop.slot] ?? 0
    this.player.escapeRubble(this.world)
    this.view?.engine.cut()
  }
  pose(paused) {
    const {x,y,z,yaw,pitch,crouched} = this.player
    return {x,y,z,yaw,pitch,crouched,paused,tool:this.tool,phase:this.phase,torch:this.torch,using:this.spraying}
  }
  submit(tool) {
    return this.coop.submit({tool,eye:this.player.eye,dir:this.player.dir})
  }
  command(tool) {
    if (this.coop) return this.submit(tool)
    this.applyAction({id:this.localId,tool,eye:this.player.eye,dir:this.player.dir})
    return true
  }
  get charges() { return this.field.charges }
  get placed() { return this.field.count(this.localId) }
  trigger() {
    if (!this.driving && (this.placed || this.tool===9)) this.command(action.pulse)
  }
  beam(id=this.localId) {
    if (id===this.localId) {
      return this.spraying ? this.field.beam(id,this.tool,this.player.eye,this.player.dir) : null
    }
    const p=this.coop?.peers?.get(id)
    if (!p?.using || p.paused || this.fleet.driving(id)) return null
    return this.field.beam(id,p.tool,[p.x,p.y+(p.crouched?.97:1.65),p.z],towards(p.yaw,p.pitch))
  }
  get localId() { return this.coop?.id ?? 'solo' }
  get driving() { return this.fleet.driving(this.localId) }
  driveInput(dt) {
    const car = this.driving
    if (!car) return
    const mask = driveMask(this.keys)
    this.resend-=dt
    if (mask===this.lastInput && (!mask || this.resend>0)) return
    if (this.coop) {
      if (!this.submit(8+mask)) return
    } else car.input(mask)
    this.lastInput = mask
    this.resend = .26
  }
  select(i) {
    if (!slots[i] || this.driving || this.requested === i) return
    this.requested = i
    this.cutTime = this.sprayTime = 0
    this.phase = 0
    this.sound.equip()
  }
  device(player=this.player) {
    const button=this.fixtures.nearby(player)
    // At a switch next to a door, aiming at the opening wins. Players
    // can still use the switch while crossing the threshold.
    return this.doors.nearby(player,!!button) ?? button
  }
  use(device,player,local) {
    if(!device) return false
    if(device.key) return this.fixtures.use(this,player)
    return this.doors.use(this,device,player.eye,local)
  }
  interact() {
    const {player} = this
    if (!this.driving) {
      const device = this.device()
      if (device) {
        const net = this.coop
        if (!net) this.use(device,player,true)
        else if (!this.pendingUse && !this.submit(5) && !net.ready && net.connected && net.seated && !net.host && net.round) {
          // A frame from the host can start catch-up between showing [E]
          // and receiving the key. Keep just one unsent press for this seat.
          this.pendingUse = {device,active:device.active,net,boot:net.boot,round:net.round,until:performance.now()+600}
        }
        return
      }
      if (!this.fleet.nearby(player)) return
    }
    if (this.coop) this.submit(this.driving?73:7)
    else this.applyAction({id:this.localId,tool:7,eye:player.eye})
  }
  retryUse() {
    const pending = this.pendingUse
    const {device,active,net,boot,round,until} = pending
    this.pendingUse = null
    if (this.coop!==net || !net.connected || !net.seated || net.host || net.boot!==boot || net.round!==round ||
        this.driving || device.active!==active || this.device()!==device) return
    if (performance.now() >= until) {
      this.notify('Still syncing. Press E again.')
    } else if (!net.ready || !this.submit(5)) this.pendingUse = pending
  }
  startSwing() {
    if (slots[this.tool].continuous || this.phase || this.swap || this.driving) return
    if (this.tool===9) {
      if (this.placing) return
      this.placing=true
    }
    this.resistance = 0
    this.phase = 0.0001
    this.sound.swing(this.tool)
  }
  contact(hit,count,tool,local=true) {
    if (count === 0) return
    this.destroyed += count
    if (this.replaying) return
    if (local) {
      this.shake = {0:.011+this.resistance*.011,1:.008,2:.046,5:.059,6:.024,9:.074}[tool] ?? .01
      this.hitPulse = 0.11
    }
    this.sound.impact(tool,hit.id,count)
    this.view?.impact(hit.point,hit.id,count,tool===1)
  }
  target() {
    return this.field.target(this.player.eye,this.player.dir,this.tool)
  }
  strike(hit,tool,dir) {
    if (hit.vehicle) return hit.vehicle.strike(hit,tool,dir)
    return hit.body ? this.world.strike(hit,tool,dir) : this.world.hit(hit,tool,dir)
  }
  get spraying() {
    return !!slots[this.tool].continuous && !this.swap && !this.driving && this.attacking
  }
  continuous(dt) {
    this.phase = clamp(this.phase+(this.spraying ? dt : -dt)/durations[this.tool],0,.5)
    this.sprayTime = Math.max(0,this.sprayTime-dt)
    if (!this.spraying) this.cutPoint = null
    this.cutTime = Math.max(0,this.cutTime-dt)
    if (!this.spraying || this.sprayTime>1e-8) return
    this.sprayTime = this.coop ? .1 : .085
    if (this.tool>=6) {
      this.sprayTime=this.tool===6 ? .2 : .1
      if (this.tool===7) {
        if ((this.holding || this.target()) && this.command(action.grip)) this.holding=true
      } else if (this.target()) this.command(slots[this.tool].command)
      return
    }
    const hit = this.target()
    if (this.tool===3) {
      if (!hit) { this.cutPoint = null; return }
      if (!sheet.has(hit.id) && !hit.vehicle) {
        this.cutPoint = null
        if (this.coop) this.submit(3)
        else if (this.fire.ignite(hit)) this.view.impact(hit.point,hit.id,2,true)
        return
      }
      if (!this.cutPoint || Math.hypot(...hit.point.map((v,i)=>v-this.cutPoint[i]))>.16) {
        this.cutPoint = hit.point
        this.cutTime = .16
      } else if (!this.cutTime) {
        this.cutPoint = null
        if (this.coop) this.submit(6)
        else {
          this.destroyed += this.strike(hit,3)
          this.hitPulse = .07
        }
      }
    } else {
      if (this.coop) this.submit(4)
      else this.extinguish(this.player.eye,this.player.dir,hit)
    }
  }
  extinguish(eye,dir,hit) {
    const end = hit?.distance ?? slots[4].range
    for (let t=.3;t<end;t+=.45) this.fire.extinguish(eye.map((v,i)=>v+dir[i]*t),.28+t*.16)
    if (hit) this.fire.extinguish(hit.point,.67+end*.08)
  }
  // Apply the same ray on the same simulation tick for every participant.
  // Local camera and tool animations never write to the shared field.
  applyAction({id,tool,eye,dir}) {
    const local = this.localId === id
    if (tool>=action.crush) {
      if (!this.fleet.driving(id)) this.field.apply({id,tool,eye,dir})
      return
    }
    if (tool>=7) {
      if (tool===72) this.field.leave(id)
      const changed = this.fleet.action(id,tool,eye,local?this.player:null)
      if (tool===7 && changed) this.field.release(id)
      if ((tool!==7 && tool!==73) || !local) return
      if (!changed) {
        if(!this.replaying) this.notify(this.driving?'No room to exit':'Vehicle unavailable')
        return
      }
      this.orbit = this.tilt = this.lookTime = 0
      this.lastInput = this.resend = this.phase = 0
      this.attacking = this.torch = this.holding = this.placing = false
      this.view?.engine.cut()
      return
    }
    if (this.fleet.driving(id)) return
    if (tool===5) return this.use(this.device({eye,dir}),{eye,dir},local)
    const hit = this.fleet.ray(eye,dir,slots[tool===6?3:tool].range)
    if (tool===4) return this.extinguish(eye,dir,hit)
    if (!hit) return
    if (tool===3) {
      if (!hit.vehicle && this.fire.ignite(hit) && !this.replaying) this.view?.impact(hit.point,hit.id,2,true)
    } else if (tool===6) {
      if (!sheet.has(hit.id) && !hit.vehicle) return
      this.destroyed += this.strike(hit,3)
      if (local && !this.replaying) this.hitPulse = .07
    } else this.contact(hit,this.strike(hit,tool),tool,local)
  }
  sharedStep(dt,actions,replay=false) {
    this.replaying = replay
    this.sharedTime += dt
    for (const action of actions) this.applyAction(action)
    this.field.step(dt)
    this.fleet.step(dt)
    this.driving?.seat(this.player)
    this.fixtures.step(this,dt)
    this.doors.step(this,dt)
    this.world.step(dt,this.coop ? null : this.player)
    this.fire.step(dt)
    if (this.overlap && !replay && !this.driving) {
      this.player.separateFromDoor(this.world)
      this.overlap = false
    }
    this.replaying = false
  }
  turn(dx,dy) {
    const p = this.player
    if (this.driving) {
      this.orbit=clamp(this.orbit+dx,-Math.PI,Math.PI)
      this.tilt=clamp(this.tilt-dy,-.72,.29)
      this.lookTime=.88
      return
    }
    p.yaw += dx
    p.pitch = clamp(p.pitch-dy,-1.47,1.47)
    this.swayX = clamp(this.swayX+dx*.44,-.1,.1)
    this.swayY = clamp(this.swayY-dy*.44,-.1,.1)
  }
  fixed(dt) {
    const {player:p,world,keys} = this
    this.time += dt
    this.hitPulse = Math.max(0,this.hitPulse-dt)
    this.swayX *= Math.exp(-12*dt)
    this.swayY *= Math.exp(-12*dt)
    this.shake *= Math.exp(-13*dt)
    if (!this.driving) {
      const falling = p.vy
      p.step(world,keys,dt)
      if (p.grounded && falling < -3.4) {
        this.motion.land(-falling)
        this.shake = .019
        this.sound.land()
      }
      if (p.grounded && p.speed>.2) {
        const prev = Math.floor(this.walk/Math.PI)
        this.walk += p.speed*2.15*dt
        if (Math.floor(this.walk/Math.PI) !== prev) this.sound.step(p.speed>5)
      }
      const dx = Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'))
      const dy = Number(keys.has('ArrowDown'))-Number(keys.has('ArrowUp'))
      if (dx || dy) this.turn(dx*dt*1.9,dy*dt*1.5)
      if (this.tool !== this.requested) {
        this.swap = Math.min(1,this.swap+dt*9)
        if (this.swap === 1) this.tool = this.requested
      } else this.swap = Math.max(0,this.swap-dt*7)
      if (this.attacking) this.startSwing()
      else this.placing=false
      if (this.holding && !(this.spraying && this.tool===7) && this.command(action.release)) {
        this.holding=false
        this.sprayTime=0
      }
      if (slots[this.tool].continuous) this.continuous(dt)
      else if (this.phase) {
        const prev = this.phase
        this.phase += dt/durations[this.tool]
        if (prev < contactPhase && this.phase >= contactPhase) {
          const hit = this.target()
          // Predict only the local arm and camera. World edits still
          // wait for the host, so latency cannot trigger a second swing.
          if (hit && this.tool===0) {
            const hard = sheet.has(hit.id) || [M.Brick,M.Stone,M.Concrete].includes(hit.id)
            this.resistance = hard ? 1 : hit.id===M.Glass ? .18 : .68
            this.motion.strike(this.resistance)
          }
          if (hit) this.command(slots[this.tool].command)
        }
        if (this.phase >= 1) this.phase = 0
      }
    }
    if (!this.driving) {
      for (const car of this.fleet.vehicles) if(car.voxels.length) car.avoid(world,p)
    } else {
      if (!this.coop) this.driveInput(dt)
      this.lookTime-=dt
      if (this.lookTime<0 && Math.abs(this.driving.speed)>1) {
        this.orbit*=Math.exp(-dt*5)
        this.tilt*=Math.exp(-dt*5)
      }
    }
    this.motion.step(p,dt)
    if (!this.coop) this.sharedStep(dt,[])
    for (const cable of this.cables) cable.step(world,dt,this.time)
  }
  tick(dt) {
    this.clock.advance(dt)
    if (this.pendingUse) this.retryUse()
    this.sound.drive(!!this.driving?.power,this.driving?.speed ?? 0)
    this.sound.spray(this.spraying ? this.tool : -1)
  }
  camera(home, motion, time) {
    const p = this.player, lift = this.driving, eye = p.eye
    let yaw = p.yaw, pitch = p.pitch, roll = 0
    if (home) {
      yaw -= .064 + (motion ? .028*Math.sin(time*.15) : 0)
      pitch = .237
      eye[1] += .55
    } else if (lift) {
      yaw=lift.yaw+this.orbit
      const sn = Math.sin(yaw), cs = Math.cos(yaw)
      const anchor = [lift.x,lift.type==='lift'?2.7:1.75,lift.z]
      const arm = [-sn*7*Math.cos(this.tilt),2.8-7*Math.sin(this.tilt),cs*7*Math.cos(this.tilt)]
      const length = Math.hypot(...arm)
      const wall = this.world.ray(anchor,arm,length)
      const fraction = wall ? Math.max(.05,(wall.distance-.22)/length) : 1
      if (fraction < .43) {
        eye[0] += sn*2.28
        eye[2] -= cs*2.28
        pitch = -.25
      } else {
        for (let i=0;i<3;i++) eye[i] = anchor[i]+arm[i]*fraction
        pitch = -.31+this.tilt*.88
        if (motion) roll = lift.steer * lift.speed * -.0012
      }
    } else if (motion) {
      const shift = this.motion.sample(this.time,this.walk,this.shake)
      eye[0] += Math.cos(yaw)*shift.lateral
      eye[2] += Math.sin(yaw)*shift.lateral
      eye[1] += shift.vertical
      pitch += shift.pitch
      yaw += shift.yaw
      roll = shift.roll
    }
    return {
      eye,dir:towards(yaw,pitch),yaw,pitch,roll,torch:this.torch,
      showTool:!home && !lift, tool:this.tool, phase:this.phase, swap:this.swap,
      resistance:this.resistance,
      walk:this.walk, speed:motion?p.speed:0, time:this.time,
      swayX:motion?this.swayX:0, swayY:motion?this.swayY:0,
    }
  }
}
