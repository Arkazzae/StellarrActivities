import { buildMesh } from 'zorzajs'
import { quat } from 'zorzajs/core'
import { SCALE } from './world.js'

// The shallow cap intersects walls gradually. Normals tilt much more than
// the four faces so a moving light can shade each puff as a hemisphere.
export function billowMesh(material) {
  const corner = Math.sqrt(.46)
  return buildMesh({
    name: 'billow', material,
    positions: [-.5,-.5,0, .5,-.5,0, .5,.5,0, -.5,.5,0, 0,0,.19],
    normals: [-corner,-corner,.28, corner,-corner,.28, corner,corner,.28, -corner,corner,.28, 0,0,1],
    uvs: [0,0, 1,0, 1,1, 0,1, .5,.5],
    indices: [0,1,4, 1,2,4, 2,3,4, 3,0,4],
  })
}

// The random offset travels with the cap. A second octave drifts through
// the coarse lobes while the puff rotates, giving the edges a slow curl.
export const billowHook = {
  name: 'billow',
  wgsl: /* wgsl */ `
fn wispHash(p: vec2f) -> f32 {
  var a = fract(vec3f(p.x, p.y, p.x) * vec3f(.1031,.1030,.0973));
  a = a + vec3f(dot(a,a.yzx + vec3f(33.33)));
  return fract((a.x + a.y) * a.z);
}
fn wispField(p: vec2f) -> f32 {
  let i = floor(p);
  let u = fract(p);
  let f = u * u * (vec2f(3.0) - 2.0 * u);
  return mix(mix(wispHash(i),wispHash(i+vec2f(1.0,0.0)),f.x),
             mix(wispHash(i+vec2f(0.0,1.0)),wispHash(i+vec2f(1.0)),f.x),f.y);
}
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  var o = s;
  let p = s.uv * 2.0 - vec2f(1.0);
  let drift = s.user.xy + vec2f(0.0,-0.27)*s.time;
  let coarse = wispField(p*2.7 + drift);
  let fine = wispField(p*7.1 + drift.yx*2.1);
  let turb = coarse * 0.62 + fine * 0.38;
  let d = length(p);
  let edge = 0.58 + 0.41 * turb;
  o.alpha = s.alpha * (1.0 - smoothstep(edge-0.44, edge, d)) * (0.50 + 0.50 * turb);
  o.base = s.base * (0.64 + 0.62*turb);
  o.occlusion = 0.78 + 0.21*turb;
  if (s.user.z > 0.0) {
    // The smoke remembers the elevation of its source as it rises.
    // Warm light fades from the underside even as each cap spins.
    let lift = max(0.0,s.world.y-s.user.z);
    let heat = 1.0-smoothstep(0.05,1.14,lift);
    o.emissive = vec3f(1.47,0.266,0.034)*heat*heat*(0.37+0.74*turb);
  }
  return o;
}`,
}

const rand = () => Math.random() - .5
const capacity = 144, smokeLimit = 102
export class Billows {
  active = []
  rotation = quat.create()
  smokeCount = 0

  constructor(scene, world) {
    this.scene = scene
    this.world = world
  }

  add(x,y,z,vx,vy,vz,life,size,foam) {
    if (this.active.length >= capacity) return
    const handle = this.scene.spawn('billow',{castShadows:false,visible:false})
    this.scene.setUser(handle,Math.random()*100,Math.random()*100,foam ? 0 : Math.max(.001,y))
    this.active.push({ handle,x,y,z,vx,vy,vz,life,size,foam,
      angle:rand()*6.28, spin:rand()*2.2, age:0, hit:false })
    if (!foam) this.smokeCount++
  }

  smoke(x,y,z,dx,dz,heat) {
    if (this.smokeCount >= smokeLimit) return
    this.add(x,y+.13,z,dx*.56+rand()*.37,.85+Math.random()*.61,dz*.56+rand()*.34,
      1.8+1.6*Math.random(), .72+Math.random()*.54+heat*.14, false)
  }

  foam(position,aim) {
    const speed = (9.5+Math.random()*3.7) / Math.hypot(...aim)
    this.add(...position,aim[0]*speed+rand()*1.7,aim[1]*speed+rand()*1.4,aim[2]*speed+rand()*1.7,
      .43+Math.random()*.21,.65+Math.random()*.62,true)
  }

  advance(p,dt) {
    if (p.foam) {
      // Break into a cloud along the surface instead of spraying through it.
      p.vy -= 3.2*dt
      if (!p.hit) {
        const velocity = [p.vx,p.vy,p.vz]
        const hit = this.world.ray([p.x,p.y,p.z],velocity,Math.hypot(...velocity)*dt)
        if (hit) {
          p.hit = true
          const [a,b,c] = hit.normal
          p.x = hit.point[0]+a*.06
          p.y = hit.point[1]+b*.06
          p.z = hit.point[2]+c*.06
          p.vx = 1.4*a+rand()*2.5
          p.vy = 1.4*b+rand()*2.5
          p.vz = 1.4*c+rand()*2.5
        }
      }
    } else {
      const wind = .35+.31*Math.sin(p.age*4+p.angle)
      p.vx += (wind-p.vx)*dt
      p.vz += (.3*Math.cos(p.age*3+p.angle)-p.vz)*dt
      p.vy += .38*dt
      if (this.world.get(Math.floor(p.x*SCALE),Math.floor((p.y+p.vy*dt)*SCALE),Math.floor(p.z*SCALE))) {
        p.vy = 0
        p.vx += .85*dt
      }
    }
    p.x += p.vx*dt
    p.y = Math.max(.02,p.y+p.vy*dt)
    p.z += p.vz*dt
    p.angle += dt*p.spin
  }

  update(eye,dt,yaw,pitch) {
    let count = 0
    for (const p of this.active) {
      if (!p.age) this.scene.setVisible(p.handle,true)
      p.age += dt
      if (p.age >= p.life) {
        this.scene.despawn(p.handle)
        if (!p.foam) this.smokeCount--
        continue
      }
      this.active[count++] = p
      this.advance(p,dt)
      const t = p.age/p.life
      const size = p.size * (p.foam ? .045+1.32*t+(p.hit ? .22 : 0) : .15+1.52*t)
      const proximity = Math.hypot(p.x-eye[0],p.y-eye[1],p.z-eye[2])/size
      const alpha = Math.min(1,t*7,(1-t)*2.1,Math.max(0,proximity-.25))
      quat.fromYawPitchRoll(this.rotation,-yaw,pitch,p.angle)
      this.scene.setTransform(p.handle,p.x,p.y,p.z,...this.rotation,size)
      if (p.foam) this.scene.setTint(p.handle,.73,.84,.9,alpha*.67)
      else {
        const v = .019 + .079*t
        this.scene.setTint(p.handle,v,v*.95,v*.92,alpha*.88)
      }
    }
    this.active.length = count
  }

  clear() {
    for (const p of this.active) this.scene.despawn(p.handle)
    this.active.length = this.smokeCount = 0
  }
}
