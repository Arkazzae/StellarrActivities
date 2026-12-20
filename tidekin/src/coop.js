import { DT } from './sea.js'
import { clamp } from './species.js'
import { reef,join,leave,evolve,packDesign,unpackDesign,perspective,swimTogether } from './reef.js'
import { checkpoint,frame,readFrame,restore } from './packets.js'

const INPUT='reef.input', SNAP='reef.frame', DENIED='reef.denied'
const whole=n=>Number.isSafeInteger(n) && n>=0
const active=person=>person.connected
function seedOf(id) {
  let seed=13
  for(const c of id) seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0
  return seed
}

// Only the SDK-elected host advances physics. Clients send absolute steering
// and increasing button counters. Replacing a pending packet cannot lose a
// click, replay a dash, or let a client choose any other player's position.
export class Channel {
  constructor(session) {
    this.session=session
    this.me=session.context.me.id
    this.boot=Math.floor(session.now()*1000)
    this.seq=this.bites=this.dashes=0
    this.links=new Map()
    this.drawing=new Map()
    this.lastPublished=-1
    this.accumulator=this.nextSend=this.nextSave=0
    this.lastFrame=-Infinity
    this.off=[
      session.on(INPUT,(m,{from})=>{if(this.host) this.accept(from,m)}),
      session.on(SNAP,(m,{from})=>{
        if(this.host || from!==session.host.get() || !this.world) return
        if((m?.layout===this.world.layout && m.tick===this.world.tick) || readFrame(this.world,m))
          this.lastFrame=session.now()
      }),
      session.on(DENIED,(seq,{from})=>{
        if(from===session.host.get() && seq===this.pending?.seq) this.reject()
      }),
      session.state.subscribe(s=>this.load(s.reef)),
    ]
    this.elect()
  }
  get host() {return this.me===this.session.host.get()}
  get canSetPvp() {return this.host && this.leader===this.me && this.connected && !!this.world}
  get player() {return this.world?.roster.get(this.me)}
  get connected() {return this.session.connection.get()==='connected'}
  get waiting() {
    return !this.connected || !this.world || !this.members.get(this.leader)?.connected ||
      (!this.host && this.world.roster.size && this.session.now()-this.lastFrame>2500)
  }
  get count() {return [...this.members.values()].filter(active).length}
  // Room rules never travel through the input channel. Publish a new
  // checkpoint even when every swimmer is paused and the tick is unchanged.
  setPvp(enabled) {
    if(!this.canSetPvp || typeof enabled!=='boolean' || this.world.pvp===enabled) return false
    this.world.pvp=enabled
    this.world.layout++
    this.nextSend=0
    this.persist(this.session.now())
    return true
  }
  load(save) {
    if(!save || this.host && this.world && this.leader===this.me) return
    const f=save.frame
    if(this.world && (f?.layout<this.world.layout ||
       f?.layout===this.world.layout && f.tick<=this.world.tick)) return
    const restored=restore(save)
    if(!restored) return
    this.world=restored
    this.lastFrame=this.session.now()
  }
  elect() {
    const s=this.session
    this.members=new Map(s.participants.get().map(p=>[p.id,p]))
    const leader=s.host.get()
    if(this.leader===leader) return
    // A promoted guest usually has live positions newer than the checkpoint.
    this.load(s.state.get()?.reef)
    this.leader=leader
    this.links.clear()
    this.nextSend=this.nextSave=this.accumulator=0
    this.lastPublished=-1
    this.bites=this.dashes=0
    if(this.host && !this.world) this.world=reef(seedOf(s.context.sessionId))
  }
  request(kind,design) {
    if(this.pending) return
    this.pending={kind,actor:this.player?.id??0,seq:++this.seq,body:design?packDesign(design):null}
    this.nextSend=0
  }
  reject() {
    this.pending=null
    this.error='roomDenied'
  }
  change(id,op) {
    const w=this.world
    const player=w.roster.get(id)
    if(op.kind==='leave') return !player || (player.id===op.actor && leave(w,id))
    if(op.kind==='join' && player) return true
    if(op.kind==='evolve' && player && player.id!==op.actor) return true // already processed
    const d=unpackDesign(op.body)
    if(!d) return false
    return op.kind==='join' ? join(w,id,d) : op.kind==='evolve' && evolve(w,id,op.actor,d)
  }
  accept(id,m) {
    if(!this.host || !this.connected || !this.world || !this.members.get(id)?.connected ||
       !m || !whole(m.boot) || !whole(m.seq) || !whole(m.actor)) return
    const now=this.session.now()
    const {input,op}=m
    if(input!==null && (!Array.isArray(input) || input.length!==5 ||
       (input[0]!==null && !Number.isFinite(input[0])) || !Number.isFinite(input[1]) ||
       !whole(input[3]) || !whole(input[4]))) return
    let link=this.links.get(id)
    if(link && (m.boot<link.boot || m.boot===link.boot && m.seq<=link.seq)) return
    if(!link || m.boot!==link.boot) {
      link={boot:m.boot,lastOp:0,bites:0,dashes:0}
      this.links.set(id,link)
    }
    link.seq=m.seq
    if(op && whole(op.seq) && op.seq<=m.seq) {
      if(op.seq>link.lastOp) {
        link.lastOp=op.seq
        link.denied=!this.change(id,op)
      }
      // The reply itself can be lost. Answer a retry without applying the operation twice.
      if(link.denied && op.seq===link.lastOp) {
        if(id===this.me) this.reject()
        else this.session.send(DENIED,op.seq,{to:id})
      }
    }
    link.at=now
    const player=this.world.roster.get(id)
    if(!input || !player || m.actor!==player.id) {
      link.control=null
      return
    }
    const [angle,push,brake,bites,dashes]=input
    link.control={angle:angle===null?undefined:angle%(Math.PI*2),push:clamp(push,0,1),brake:brake===true,
      bite:bites>link.bites || !!link.control?.bite,dash:dashes>link.dashes || !!link.control?.dash}
    link.bites=bites;link.dashes=dashes
  }
  controls(now) {
    const inputs=new Map()
    for(const [id,link] of this.links) {
      if(!this.members.has(id)) {this.links.delete(id);continue}
      if(!this.members.get(id).connected || now-link.at>1400 || !link.control) continue
      inputs.set(id,{...link.control})
      link.control.bite=link.control.dash=false
    }
    return inputs
  }
  persist(now) {
    const w=this.world
    if(this.saving || (this.lastPublished===w.layout && (now<this.nextSave || w.tick===this.savedTick))) return
    const save=checkpoint(w)
    this.saving=true
    this.nextSave=now+3500
    this.savedTick=w.tick
    this.lastPublished=w.layout
    this.session.state.set({reef:save}).catch(()=>{
      this.lastPublished=-1
      this.error='roomSync'
    }).finally(()=>{this.saving=false})
  }
  update(dt,input) {
    this.elect()
    const s=this.session,now=s.now()
    if(!this.connected || !this.leader) return
    if(input?.bite) this.bites++
    if(input?.dash) this.dashes++
    const sendNow=now>=this.nextSend || input?.bite || input?.dash || (!!input)!==this.playing
    this.playing=!!input
    if(this.host || (sendNow && (this.player || this.pending))) {
      const m={boot:this.boot,seq:++this.seq,actor:this.player?.id??0,op:this.pending??null,
        input:input?[input.angle??null,input.push??0,!!input.brake,this.bites,this.dashes]:null}
      if(this.host) this.accept(this.me,m)
      else {
        s.send(INPUT,m,{to:this.leader,latest:true})
        this.nextSend=now+(this.pending?160:input?50:500)
      }
    }
    const w=this.world
    if(this.host) {
      for(const id of w.roster.keys()) if(!this.members.has(id)) leave(w,id)
      this.accumulator+=clamp(dt,0,.25)
      while(this.accumulator>=DT) {
        swimTogether(w,this.controls(now))
        this.accumulator-=DT
      }
      if(sendNow && w.roster.size && this.members.size>1) {
        s.send(SNAP,frame(w),{latest:true})
        this.nextSend=now+75
      }
      if(w.roster.size || this.lastPublished!==w.layout) this.persist(now)
    }
    if(this.pending && w) {
      const {kind,actor}=this.pending
      if(kind==='leave' ? !this.player : kind==='join' ? !!this.player : this.player && this.player.id!==actor)
        this.pending=null
    }
  }
  // Draw a damped interpolation of authoritative samples. A small velocity
  // lead masks jitter without ever running a second food or combat simulation.
  view(dt) {
    if(!this.player) return
    const view=perspective(this.world,this.me)
    if(this.host) return view
    const age=clamp((this.session.now()-this.lastFrame)/1000,0,.12)
    const previous=this.drawing
    this.drawing=new Map()
    view.time+=age
    view.animals=view.animals.map(o=>{
      const prev=previous.get(o.id)
      const factor=1-Math.exp(-dt*(o.owner===this.me ? 32 : 19))
      const q={...o}
      if(prev && Math.hypot(o.x-prev.x,o.y-prev.y)<5) {
        q.x=prev.x+factor*(o.x+age*o.vx-prev.x)
        q.y=prev.y+factor*(o.y+age*o.vy-prev.y)
        const da=o.angle-prev.angle
        q.angle=prev.angle+factor*Math.atan2(Math.sin(da),Math.cos(da))
      }
      if(o.owner===this.me) view.player=q
      this.drawing.set(o.id,q)
      return q
    })
    return view
  }
  yieldHost() {
    const now=this.session.now()
    if(!this.host || !this.connected || now<this.transferAfter) return
    const next=[...this.members.values()].find(p=>{
      const link=this.links.get(p.id)
      return p.id!==this.me && p.connected && link?.control && now-link.at<1400
    })
    if(next) {
      this.transferAfter=now+5000
      this.session.host.transfer(next.id).catch(()=>{})
    }
  }
  close() {
    for(const off of this.off) off()
  }
}
