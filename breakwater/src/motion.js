// Fixed-step motion keeps footfalls, tool sway and lens movement in phase.
// A continuous seeded noise curve avoids frame-to-frame random jumps.
function hash(i) {
  let n = Math.imul(i ^ 0x9e3779b9,0x45d9f3b)
  n = Math.imul(n ^ (n>>>16),0x45d9f3b)
  return ((n ^ (n>>>16))>>>0)/2147483648-1
}
function noise(t) {
  const i = Math.floor(t), f = t-i
  return hash(i)+(hash(i+1)-hash(i))*f*f*(3-2*f)
}

export class CameraMotion {
  stride = 0
  lean = 0
  down = 0
  velocity = 0
  tremor = 0

  land(speed) {
    this.velocity = Math.max(-2.2,this.velocity-Math.min(1.95,speed*.19))
  }
  collapse(point,count,player) {
    const d = Math.hypot(point[0]-player.x,point[1]-player.y,point[2]-player.z)
    const power = Math.min(1,Math.sqrt(count/1750))/(1+.008*d*d)
    this.tremor = Math.min(1,Math.hypot(this.tremor,power))
  }
  step(p,dt) {
    const weight = p.grounded ? Math.min(1.42,p.speed/4.15)*(p.crouched?.63:1) : 0
    this.stride += (weight-this.stride)*(1-Math.exp(-13*dt))
    const across = p.vx*Math.cos(p.yaw)+p.vz*Math.sin(p.yaw)
    this.lean += (across*.0017-this.lean)*(1-Math.exp(-7.5*dt))
    this.velocity -= dt*(this.down*233+this.velocity*18)
    this.down += this.velocity*dt
    this.tremor *= Math.exp(-4.3*dt)
  }
  sample(time,walk,shake) {
    const stride = this.stride, step = walk+.053*noise(time*1.41)
    const hit = Math.min(.058,shake+.029*this.tremor)
    const jolt = .73*noise(time*23)+.27*Math.sin(time*77)
    const sway = .71*noise(81+time*19)+.29*Math.sin(time*62)
    const rise = .5-.5*Math.cos(step*2)
    return {
      lateral:stride*(.021*Math.sin(step)+.006*noise(7+time*3)),
      vertical:this.down+stride*((rise-.5)*.045+.004*noise(time*5))+hit*.83*jolt,
      pitch:hit*jolt+this.down*.24+stride*(.0038*Math.sin(2*step-.4)+.0017*noise(6+time*4)),
      yaw:hit*sway*.72+stride*(.0032*Math.cos(step)+.0016*noise(time*3.1)),
      roll:-this.lean+hit*.34*noise(time*17)+stride*(.005*Math.sin(step-.45)+.0016*noise(15+time*3)),
    }
  }
}
