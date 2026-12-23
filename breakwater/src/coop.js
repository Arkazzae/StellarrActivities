import { FORMAT, checkpoint, decodeEvent, departure, encodeRay, restore, uint, validEvent, validRay } from './codec.js'
import { siteOf, sites } from './sites.js'
import { slots, action as command } from './equipment.js'

const FRAME = 'breakwater.v'+FORMAT, HZ = 90, PAGE = 72, WINDOW = 32
const stamp = x => uint(x,Number.MAX_SAFE_INTEGER)
const bounded = (x,min,max) => Number.isFinite(x) && x >= min && x <= max

function poseOf(p,land) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z) || !land(p.x,p.z) || !bounded(p.y,-8,24) ||
      !Number.isFinite(p.yaw) || !bounded(p.pitch,-1.6,1.6) || !uint(p.tool,slots.length-1) ||
      !bounded(p.phase,0,1.1)) return null
  return {x:p.x,y:p.y,z:p.z,yaw:p.yaw%(2*Math.PI),pitch:p.pitch,tool:p.tool,phase:p.phase,
    using:p.using === true,torch:p.torch === true,paused:p.paused === true,crouched:p.crouched === true}
}

// Only the host chooses a tick and order for edits. Guests repeatedly send
// their unacknowledged input window and the next missing index in the event
// log. Every packet supersedes previous packets, including across packet loss.
export class Coop {
  peers = new Map()
  links = new Map()
  members = new Map()
  // A departed player can leave a vehicle or placed markers behind.
  owners = new Set()
  inherited = null
  round = 0
  seq = 0
  nextSend = 0
  nextSave = 0
  nextClaim = 0
  lastFrame = -Infinity
  events = []
  inputs = []
  outbox = []
  ack = 0
  tick = 0
  cursor = 0
  target = 0
  total = 0
  budget = 0
  replaying = false

  constructor(session, callbacks, site = sites.mill) {
    this.site = site
    this.land = (x,z) => site.contains(x,z)
    this.session = session
    this.callbacks = callbacks
    this.id = session.context.me.id
    this.boot = Math.max(1,Math.floor(session.now()*1000))
    this.interval = 1000/Math.min(18, (session.limits?.messagesPerSecond ?? 96)/4)
    this.roster()
    this.off = session.on(FRAME,(message,{from}) => this.receive(from,message))
    this.unwatch = session.state.subscribe?.(state => this.follow(state?.bw))
  }

  get host() { return this.leader === this.id }
  get seated() { return this.slot >= 0 }
  get count() { return this.members.size }
  get connected() { return !this.closed && this.session.connection.get() === 'connected' }
  get ready() {
    return this.connected && this.seated && !this.replaying && !!this.round &&
      (this.host || (this.members.has(this.leader) && this.events.length === this.total &&
        this.session.now()-this.lastFrame < 2000))
  }

  roster() {
    const {session} = this, seats = session.seats.get().slice(0,4)
    if (this.slot === -1 && seats.includes(this.id)) {
      this.boot = Math.max(this.boot+1,Math.floor(session.now()*1000))
      this.clearInputs()
      this.lastFrame = -Infinity
    }
    this.slot = seats.indexOf(this.id)
    this.members.clear()
    for (const p of session.participants.get()) {
      const slot = seats.indexOf(p.id)
      if (slot < 0 || !p.connected) continue
      const member = {slot,id:p.id,name:p.name?.slice(0,32) || 'Player'}
      this.members.set(p.id,member)
      if (this.peers.has(p.id)) Object.assign(this.peers.get(p.id),member)
    }
    for (const id of this.peers.keys()) if (!this.members.has(id)) this.peers.delete(id)
    // Keep input receipts during the SDK's reconnect grace period.
    for (const id of this.links.keys()) if (!seats.includes(id)) this.links.delete(id)
    if (!this.seated && seats.length < 4 && this.connected && session.now() >= this.nextClaim) {
      this.nextClaim = session.now()+2000
      session.seats.claim().catch(()=>{}) // Another spectator may have claimed first.
    }
    const leader = session.host.get()
    if (leader === this.leader) return
    this.leader = leader
    this.lastFrame = -Infinity
    this.links.clear()
    this.clearInputs()
    if (!this.host) return

    // A promoted guest normally has a newer transcript than the last save.
    // In a fresh frame, restore the latest complete checkpoint instead.
    const save = restore(session.state.get()?.bw,this.site)
    if (save && (save.round > this.round || save.round === this.round && save.tick > this.target)) {
      this.begin(save.round,save)
    }
    this.target = Math.max(this.target,this.events.at(-1)?.[0] ?? 0)
    this.total = this.events.length
    this.replaying = this.target > this.tick
    this.inherited = this.round ? [this.round,this.target,this.total] : null
    this.round = this.nextRound()
    this.nextSave = 0
  }

  // Another map is another round in a page of its own. The host leaves an empty
  // checkpoint that names it, and every player who reads it loads that map.
  async travel(id) {
    this.roster()
    if (!siteOf(id) || id === this.site.id || !this.host || !this.connected || !this.seated || this.moving) return false
    this.moving = true
    try {
      await this.session.state.set({bw:checkpoint(this.nextRound(),0,[],siteOf(id))})
    } catch {
      this.moving = false
      return false
    }
    this.close()
    this.callbacks.travel(id)
    return true
  }

  follow(save) {
    if (this.closed || this.moving || !siteOf(save?.map) || save.map === this.site.id || !(save.round > this.round)) return
    this.close()
    this.callbacks.travel(save.map)
  }

  nextRound() { return Math.max(this.round+1,Math.floor(this.session.now())) }

  clearInputs() {
    this.ack = this.inputs.length = this.outbox.length = 0
    this.nextSend = 0
  }

  begin(round,save) {
    if (this.round) this.callbacks.reset()
    this.inherited = null
    this.round = round
    this.events = save?.events ?? []
    this.tick = this.cursor = this.budget = 0
    this.target = save?.tick ?? 0
    this.total = this.events.length
    this.replaying = this.target > 0
    this.clearInputs()
    this.links.clear()
    this.peers.clear()
    this.owners.clear()
  }

  reset() {
    this.roster()
    if (!this.host || !this.connected || !this.seated) return false
    this.begin(this.nextRound())
    this.nextSave = 0
    this.persist()
    return true
  }

  submit(action) {
    if (!action || this.outbox.length >= WINDOW || this.inputs.length >= WINDOW*4) return false
    // Let a guest catching up release a grip, throttle or vehicle seat.
    // These commands are bound to the sender, independent of the old pose.
    const release = action.tool===73 || action.tool===8 || action.tool===command.release
    if (!this.ready && !(release && this.connected && this.seated && this.round && this.members.has(this.leader))) return false
    const ray = encodeRay(action,this.land)
    if (!ray) return false
    if (this.host) this.inputs.push([this.id,...ray])
    else this.outbox.push(ray)
    return true
  }

  receive(id,m) {
    if (!this.connected || !m || id === this.id || (m.map ?? 'mill') !== this.site.id || !stamp(m.boot) || !uint(m.seq) || !stamp(m.round)) return
    this.roster()
    if (!this.seated || !this.members.has(id)) return
    let link = this.links.get(id)
    if (link && !(id === this.leader && m.round > this.round) &&
        (m.boot < link.boot || m.boot === link.boot && m.seq <= link.seq)) return
    const now = this.session.now(), pose = poseOf(m.pose,this.land)
    if (id === this.leader) {
      if (!this.readFrame(m)) return
      link = this.links.get(id)
      this.lastFrame = now
    } else if (m.round !== this.round && !(this.host && !m.round)) return
    if (!link || m.boot !== link.boot) {
      link = {boot:m.boot,ack:0,have:0,tokens:link?.tokens ?? 10,at:now}
      this.links.set(id,link)
    }
    link.seq = m.seq
    if (!m.round) return // Reload with the same seat needs a page from index zero.
    if (pose) this.peers.set(id,{...this.members.get(id),...pose})
    if (!this.host || !uint(m.have,this.events.length)) return
    link.have = m.have
    if (!pose || !uint(m.first) || m.first > link.ack+1 || !Array.isArray(m.rays) ||
        m.rays.length > WINDOW || this.replaying) return
    // Limit bursts independently per SDK identity. Invalid commands are
    // acknowledged and discarded so they cannot wedge the client's window.
    link.tokens = Math.min(10,link.tokens+Math.max(0,now-link.at)*.018)
    link.at = now
    for (let i=0;i<m.rays.length;i++) {
      if (m.first+i <= link.ack) continue
      const ray = m.rays[i]
      // Limit bursts of the most expensive cuts. The normal tool timings
      // still fit the 18 token/s allowance, including a catch-up frame.
      const cost=ray?.[0]===command.crush ? 7 : ray?.[0]===command.bore || ray?.[0]===command.place ? 3 : 1
      if (link.tokens < cost || this.inputs.length >= WINDOW*4) break
      link.ack++
      if (!validRay(ray,false,this.land)) continue
      const {eye} = decodeEvent([0,id,...ray])
      if ((ray[0] < 8 || ray[0]>=command.crush && ray[0]!==command.release) &&
          Math.hypot(eye[0]-pose.x,eye[1]-pose.y,eye[2]-pose.z) > 7) continue
      this.inputs.push([id,...ray])
      link.tokens-=cost
    }
  }

  readFrame(m) {
    if (!m.round || m.round < this.round || !uint(m.tick) || !uint(m.total) ||
        !uint(m.start,m.total) || !Array.isArray(m.page) || m.page.length > PAGE ||
        m.start+m.page.length > m.total || !uint(m.ack) || !stamp(m.recipient)) return false
    const fresh = m.round !== this.round
    if (fresh && m.start !== 0 || !fresh && (m.tick < this.target || m.total < this.total ||
        m.start > this.events.length)) return false
    let min = m.start ? this.events[m.start-1][0] : 1
    for (const event of m.page) {
      if (!validEvent(event,min,m.tick,this.land)) return false
      min = event[0]
    }
    // On host migration a confirmed prefix is still identical. Carry on in
    // place unless the successor had to roll back to an older checkpoint.
    const prev = m.inherited
    if (fresh && this.round && Array.isArray(prev) && prev[0] === this.round &&
        uint(prev[1],m.tick) && prev[1] >= this.target && uint(prev[2],m.total) &&
        prev[2] >= this.events.length) {
      this.round = m.round
      this.clearInputs()
    } else if (fresh) {
      const state = this.session.state.get()?.bw
      const save = state?.round === m.round && state.tick <= m.tick ? restore(state,this.site) : null
      this.begin(m.round,save && save.events.length <= m.total ? save : null)
    }
    // A page can overlap an earlier response to the same receipt. Never
    // simulate through a tick still split across two pages.
    const suffix = m.page.slice(this.events.length-m.start)
    if (suffix.length && suffix[0][0] <= this.target) return false
    this.events.push(...suffix)
    this.total = m.total
    if (this.total === this.events.length) this.target = m.tick
    else if (suffix.length) this.target = this.events.at(-1)[0]-1
    if (m.recipient === this.boot && m.ack >= this.ack && m.ack <= this.ack+this.outbox.length) {
      this.outbox.splice(0,m.ack-this.ack)
      this.ack = m.ack
    }
    this.replaying = this.events.length < this.total || this.target-this.tick > 30
    return true
  }

  send(pose) {
    const {session} = this
    const base = {boot:this.boot,seq:++this.seq,round:this.round,map:this.site.id,pose:poseOf(pose,this.land)}
    if (!this.host) {
      // Broadcast poses directly for low-latency remote interpolation.
      session.send(FRAME,{...base,have:this.events.length,first:this.ack+1,rays:this.outbox.slice()},{latest:true})
      return
    }
    for (const id of this.members.keys()) {
      if (id === this.id) continue
      const link = this.links.get(id), start = link?.have ?? 0
      session.send(FRAME,{...base,tick:this.target,total:this.events.length,start,inherited:this.inherited,
        page:this.events.slice(start,start+PAGE),recipient:link?.boot ?? 0,ack:link?.ack ?? 0},
        {latest:true,to:id})
    }
  }

  persist() {
    const {session} = this, now = session.now()
    if (this.saving || this.moving || now < this.nextSave || this.replaying) return
    this.nextSave = now+5000
    const bw = checkpoint(this.round,this.tick,this.events,this.site)
    if (!bw) return
    this.saving = true
    session.state.set({bw}).catch(()=>{}).finally(()=>{ this.saving = false })
  }

  step(replay) {
    const actions = []
    this.tick++
    while (this.cursor < this.events.length && this.events[this.cursor][0] === this.tick) {
      const action = decodeEvent(this.events[this.cursor++])
      if (action.tool === 72) this.owners.delete(action.id)
      else if (action.tool >= 7 && action.tool <= 73 || action.tool === command.place) this.owners.add(action.id)
      actions.push(action)
    }
    this.callbacks.step(1/HZ,actions,replay)
  }

  update(dt,pose) {
    if (this.closed) return
    this.roster()
    if (!this.connected || !this.seated || !this.members.has(this.leader)) return
    if (this.replaying) {
      // Budget heavy fire and collapse catch-up across several render frames.
      const end = performance.now()+6
      while (this.tick < this.target && performance.now() < end) this.step(true)
      this.replaying = this.tick < this.target || this.events.length < this.total
    } else {
      this.budget += bounded(dt,0,1) ? Math.min(12,dt*HZ) : 0
      let steps = Math.floor(this.budget)
      this.budget -= steps
      if (this.host && steps) {
        for (const input of this.inputs) this.events.push([this.tick+1,...input])
        // A departure is a command in the simulation's timeline. Inferring
        // exits from each guest's live roster would break historical replay.
        for (const id of this.owners) if (!this.members.has(id)) {
          this.events.push(departure(this.tick+1,id))
          this.owners.delete(id)
        }
        this.inputs.length = 0
        this.total = this.events.length
        this.target += steps
      } else if (!this.host && this.target-this.tick > 10) steps++
      while (steps-- > 0 && this.tick < this.target) this.step(false)
    }
    const now = this.session.now()
    if (now >= this.nextSend && !(this.host && this.inputs.length)) {
      this.nextSend = now+this.interval
      this.send(pose)
    }
    if (this.host) this.persist()
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.off()
    this.unwatch?.()
    this.peers.clear()
    this.links.clear()
  }
}
