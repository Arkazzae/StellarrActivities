import { DT } from './sea.js'
import { clamp } from './species.js'
import { eggOf } from './egg.js'
import { reef,join,leave,evolve,settleEgg,packDesign,unpackDesign,perspective,sharedWorld,swimTogether } from './reef.js'
import { checkpoint,frame,readFrame,restore } from './packets.js'
import { bodies,charter,enroll,farFrame,learn,nearFrame,number,pack,readFar,readNear,refresh,shell,unpack,validCharter } from './wide.js'
import { almanac,track } from './almanac.js'
import { tally } from './ecosystem.js'
import { NATURAL,SPEEDS,near,watch } from './tides.js'
import { valid } from './worlds.js'

const INPUT='reef.input', SNAP='reef.frame', DENIED='reef.denied'
// Large maps: near water, distant creatures, bodies, one creature, the history and everybody's whereabouts.
const NEAR='sea.near', FAR='sea.far', BODY='sea.body', CARD='sea.card', PAGE='sea.page', ROLL='sea.roll'
const BODIES=3.4            // pixels per unit from which guests get bodies instead of dots
const RATE=70               // bytes per millisecond spent on one guest's distant creatures
const colors=['#7cedd9','#ffa6cd','#9dbdff','#ffbf7e','#c5f490','#ceaeff','#80dbff']
const alike=(a,b)=>!!a && !!b && ['size','evolving','mutation','food','seed'].every(k=>a[k]===b[k])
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
    this.seq=this.dashes=0
    this.links=new Map()
    this.drawing=new Map()
    this.lastPublished=-1
    this.accumulator=this.nextSend=this.nextSave=this.nextRoll=this.nextLife=this.nextAsk=0
    this.lastFrame=-Infinity
    this.speed=1
    this.paused=false
    this.eye=null
    this.memo={}
    this.others=[]
    const fromHost=(kind,read)=>session.on(kind,(m,{from})=>{
      if(!this.host && from===session.host.get() && this.world?.atlas) read(this.world,m)
    })
    this.off=[
      fromHost(NEAR,(w,m)=>{if(m instanceof Uint8Array && readNear(w,m)) this.lastFrame=session.now()}),
      fromHost(FAR,(w,m)=>{if(m instanceof Uint8Array && readFar(w,m,session.now()/1000)) this.lastFrame=session.now()}),
      fromHost(BODY,learn),
      fromHost(CARD,(w,m)=>{this.card=m}),
      fromHost(PAGE,(w,m)=>{this.pageCopy=m}),
      fromHost(ROLL,(w,m)=>this.hear(w,m)),
      session.on(INPUT,(m,{from})=>{if(this.host) this.accept(from,m)}),
      session.on(SNAP,(m,{from})=>{
        if(this.host || from!==session.host.get() || !this.world || this.world.atlas) return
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
  // A large map has to be read back before a new host can run it.
  get ready() {return !!this.world && (!this.world.atlas || this.world===this.own)}
  get wide() {return !!this.world?.atlas}
  get player() {return this.world?.roster.get(this.me)}
  get connected() {return this.session.connection.get()==='connected'}
  get waiting() {
    return !this.connected || !this.world || !this.members.get(this.leader)?.connected ||
      (this.host ? !this.ready : (this.wide ? this.player || this.eye : this.world.roster.size) && this.session.now()-this.lastFrame>2500)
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
  // A new map for everyone. Whoever is in the water comes along.
  renew(rules) {
    if(!this.canSetPvp || !valid(rules)) return false
    const old=this.world,w=sharedWorld(rules)
    w.pvp=old.pvp
    w.epoch=w.layout=old.layout+1
    for(const [id,o] of old.roster) join(w,id,o.design)
    this.world=w
    this.own=w.atlas ? w : null
    this.speed=1
    this.paused=false
    this.memo={}
    this.nextSend=this.nextRoll=0
    this.nextLife=this.session.now()+2500
    this.persist(this.session.now())
    return true
  }
  pace({speed=this.speed,paused=this.paused}) {
    if(!this.canSetPvp || this.world.roster.size || !SPEEDS.includes(speed)) return
    this.speed=speed
    this.paused=!!paused
    this.nextRoll=0
  }
  load(save) {
    if(!save || this.host && this.world && this.leader===this.me) return
    const large=save.version===2,{layout,tick}=large ? save : save.frame??{}
    if(this.world && (layout<this.world.layout ||
       layout===this.world.layout && tick<=this.world.tick)) return
    if(!large) {
      const restored=restore(save)
      if(!restored) return
      this.world=restored
    } else {
      if(!validCharter(save)) return
      let w=this.world
      if(!w?.designs || w.epoch!==save.epoch) w=shell(save)
      enroll(w,save)
      this.world=w
      this.speed=SPEEDS.includes(save.speed) ? save.speed : 1
      this.paused=save.paused===true
    }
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
    this.nextSend=this.nextSave=this.nextRoll=this.accumulator=0
    this.lastPublished=-1
    this.dashes=0
    if(this.host && !this.world) this.world=reef(seedOf(s.context.sessionId))
    if(!this.wide) return
    if(this.host) {if(!this.ready) this.revive()}
    else if(this.own) {
      // Somebody else runs this ocean now. Keep only what a guest needs.
      const save=charter(this.world,this)
      this.own=null
      this.world=shell(save)
      enroll(this.world,save)
    }
    this.world.nearSeq=this.world.farSeq=-1
  }
  async revive() {
    const view=this.world,{life}=this.session.state.get()
    let w
    try {
      if(!alike(life?.rules,view.choice)) throw Error('No saved ocean')
      w=await unpack({rules:view.choice},life.data)
    } catch(error) {
      console.warn('Starting this ocean over',error)
      w=sharedWorld(view.choice)
    }
    if(!this.host || this.world!==view) return
    refresh(w,view)
    w.serial=Math.max(w.serial,...view.animals.map(o=>o.id),...view.sleepers.map(o=>o.id))+500
    enroll(w,charter(view))
    w.epoch=view.epoch
    w.layout=view.layout+1
    this.world=this.own=w
    this.nextLife=this.session.now()+4000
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
    if(op.kind==='lay') return settleEgg(w,id,op.actor)
    const d=unpackDesign(op.body)
    if(!d) return false
    return op.kind==='join' ? join(w,id,d) : op.kind==='evolve' && evolve(w,id,op.actor,d)
  }
  accept(id,m) {
    if(!this.host || !this.connected || !this.ready || !this.members.get(id)?.connected ||
       !m || !whole(m.boot) || !whole(m.seq) || !whole(m.actor)) return
    const now=this.session.now()
    const {input,op}=m
    if(input!==null && (!Array.isArray(input) || input.length!==4 ||
       (input[0]!==null && !Number.isFinite(input[0])) || !Number.isFinite(input[1]) ||
       !whole(input[3]))) return
    let link=this.links.get(id)
    if(link && (m.boot<link.boot || m.boot===link.boot && m.seq<=link.seq)) return
    if(!link || m.boot!==link.boot) {
      link={boot:m.boot,lastOp:0,dashes:0}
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
    this.look(link,m,now)
    const player=this.world.roster.get(id)
    if(!input || !player || m.actor!==player.id) {
      link.control=null
      return
    }
    const [angle,push,brake,dashes]=input
    link.control={angle:angle===null?undefined:angle%(Math.PI*2),push:clamp(push,0,1),brake:brake===true,
      dash:dashes>link.dashes || !!link.control?.dash}
    link.dashes=dashes
  }
  controls(now) {
    const inputs=new Map()
    for(const [id,link] of this.links) {
      if(!this.members.has(id)) {this.links.delete(id);continue}
      if(!this.members.get(id).connected || now-link.at>1400 || !link.control) continue
      inputs.set(id,{...link.control})
      link.control.dash=false
    }
    return inputs
  }
  // What a guest's camera shows, and which bodies it has never seen.
  look(link,m,now) {
    const {eye}=m
    if(Array.isArray(eye) && eye.length===7 && eye.every(Number.isFinite)) {
      const [x,y,wide,high,zoom,pick,lit]=eye
      link.eye={x:clamp(x,-1000,1000),y:clamp(y,-1000,1000),wide:clamp(wide,1,2000),high:clamp(high,1,2000),
        half:Math.max(1,Math.hypot(wide,high)),zoom,pick,lit,at:now}
    } else link.eye=null
    if(m.page) link.page=now
    if(this.wide && Array.isArray(m.want) && m.want.length) link.want=m.want
  }
  // Everybody who watches right now, the host included.
  eyes(now) {
    const w=this.world,list=[]
    if(this.eye && !w.roster.has(this.me)) list.push({...this.eye,id:this.me})
    for(const [id,link] of this.links) if(id!==this.me && link.eye && now-link.eye.at<3000 && !w.roster.has(id) && this.members.get(id)?.connected)
      list.push({...link.eye,id})
    return list
  }
  // Hand every guest the part of a large map in front of their eyes.
  serve(now,eyes) {
    const {session:s,world:w}=this,seq=Math.floor(now)%2**32
    let guests=0
    for(const [id,person] of this.members) {
      if(id===this.me || !person.connected) continue
      const link=this.links.get(id),p=w.roster.get(id),eye=eyes.find(e=>e.id===id)
      if(!link) continue
      const {want}=link
      link.want=null
      if(want) s.send(BODY,bodies(w,want),{to:id})
      if(!p && !eye) continue
      guests++
      // Someone resting only needs to know that the host is still there.
      if(p?.sheltered && now-(link.sent??0)<900) continue
      link.sent=now
      if(p) {
        s.send(NEAR,nearFrame(w,seq,{x:p.x,y:p.y,wide:36,high:32,zoom:20}),{to:id,latest:true})
        continue
      }
      if(eye.half<=60) s.send(NEAR,nearFrame(w,seq,eye),{to:id,latest:true})
      if(now>=(link.nextFar??0)) {
        const data=farFrame(w,seq,eye,eye.zoom>=BODIES)
        s.send(FAR,data,{to:id,latest:true})
        link.nextFar=now+clamp(data.length/RATE,near(eye).length && this.speed<=NATURAL ? 700 : 240,1500)
      }
      if(eye.pick && now>=(link.nextCard??0)) {
        link.nextCard=now+240
        const memo=link.memo??={}
        memo.id=eye.pick
        const card=track(w,memo)
        s.send(CARD,card ? {...card,design:card.owner ? packDesign(card.design) : number(w,card.design),pick:eye.pick} : {pick:eye.pick,none:true},{to:id,latest:true})
      }
      if(now-(link.page??-9e9)<1500 && now>=(link.nextPage??0)) {
        link.nextPage=now+1800
        const page=almanac(w)
        s.send(PAGE,{...page,clans:page.clans.map(c=>({...c,design:number(w,c.design)}))},{to:id,latest:true})
      }
    }
    if(now>=this.nextRoll && guests) {
      this.nextRoll=now+450
      s.send(ROLL,{epoch:w.epoch,speed:this.speed,paused:this.paused,tick:w.tick,beat:w.beat,colonies:w.colonies,counts:tally(w),
        crew:[...w.roster].map(([id,o])=>[id,o.id,Math.round(o.x*10),Math.round(o.y*10),o.generation,+!!o.sheltered]),
        eyes:eyes.map(e=>[e.id,Math.round(e.x*10),Math.round(e.y*10),Math.round(e.zoom*10),e.pick])},{latest:true})
    }
    // Members share one budget of messages per second.
    this.nextSend=now+Math.max(75,14*guests)
  }
  hear(w,m) {
    if(!m || m.epoch!==w.epoch || !Array.isArray(m.crew) || !Array.isArray(m.eyes)) return
    this.fresh=this.fresh || this.speed!==m.speed || this.paused!==m.paused
    this.speed=m.speed;this.paused=m.paused
    this.tallied=m.counts
    w.colonies=m.colonies
    if(!this.eye && !this.player) {w.beat=m.beat;w.tick=m.tick}
    for(const [id,actor,x,y,generation,sheltered] of m.crew) {
      const o=w.roster.get(id)
      if(o?.id!==actor || w.animals.includes(o)) continue
      Object.assign(o,{x:x/10,y:y/10,generation,sheltered:!!sheltered})
    }
    this.others=m.eyes.map(([id,x,y,zoom,pick])=>({id,x:x/10,y:y/10,zoom:zoom/10,pick}))
  }
  persist(now) {
    const w=this.world
    if(this.wide) this.persistLife(now)
    if(this.saving || (this.lastPublished===w.layout && (now<this.nextSave || w.tick===this.savedTick))) return
    const save=w.atlas ? charter(w,this) : checkpoint(w)
    this.saving=true
    this.nextSave=now+3500
    this.savedTick=w.tick
    this.lastPublished=w.layout
    this.session.state.set(w.atlas ? {reef:save} : {reef:save,life:null}).catch(()=>{
      this.lastPublished=-1
      this.error='roomSync'
    }).finally(()=>{this.saving=false})
  }
  // Thousands of creatures take a moment to write down, so do it rarely.
  persistLife(now) {
    const w=this.world
    if(this.storing || now<this.nextLife || w.beat===this.storedBeat) return
    this.storing=true
    this.nextLife=now+12000
    this.storedBeat=w.beat
    pack(w).then(data=>this.host && this.world===w && this.session.state.set({life:{rules:w.choice,data}}))
      .catch(()=>{this.storedBeat=-1}).finally(()=>{this.storing=false})
  }
  update(dt,input) {
    this.elect()
    const s=this.session,now=s.now()
    if(!this.connected || !this.leader) return
    if(input?.dash) this.dashes++
    const sendNow=now>=this.nextSend || input?.dash || (!!input)!==this.playing
    this.playing=!!input
    if(this.host || (sendNow && (this.player || this.pending || this.eye))) {
      const m={boot:this.boot,seq:++this.seq,actor:this.player?.id??0,op:this.pending??null,
        input:input?[input.angle??null,input.push??0,!!input.brake,this.dashes]:null}
      if(this.host) this.accept(this.me,m)
      else {
        if(this.eye && !this.player) {
          const e=this.eye
          m.eye=[e.x,e.y,e.wide,e.high,e.zoom,e.pick,e.lit]
          m.page=this.reading===true
        }
        const wanted=this.world?.wanted
        if(wanted?.size && now>=this.nextAsk) {
          this.nextAsk=now+260
          m.want=[...wanted].slice(-140)
          wanted.clear()
        }
        s.send(INPUT,m,{to:this.leader,latest:!m.want})
        this.nextSend=now+(this.pending?160:input?50:this.eye?110:500)
      }
    }
    const w=this.world
    if(this.host && this.ready) {
      for(const id of w.roster.keys()) if(!this.members.has(id)) leave(w,id)
      const eyes=w.atlas ? this.eyes(now) : []
      if(w.atlas && !w.roster.size) {
        // Only onlookers: time runs as fast as the host likes.
        if(!eyes.length || this.paused) this.accumulator=0
        else this.accumulator=watch(w,this.accumulator+clamp(dt,0,.25)/DT*this.speed,eyes.flatMap(near),this.speed,
          globalThis.document?.hidden ? 45 : 11)
      } else {
        this.accumulator+=clamp(dt,0,.25)
        const cameras=eyes.flatMap(near)
        while(this.accumulator>=DT) {
          swimTogether(w,this.controls(now),cameras)
          this.accumulator-=DT
        }
      }
      if(sendNow && this.members.size>1) {
        if(w.atlas) this.serve(now,eyes)
        else if(w.roster.size) {
          s.send(SNAP,frame(w),{latest:true})
          this.nextSend=now+75
        }
      }
      if(w.roster.size || eyes.length || this.lastPublished!==w.layout) this.persist(now)
    }
    if(this.pending && w) {
      const {kind,actor}=this.pending
      if(kind==='leave' ? !this.player : kind==='join' ? !!this.player :
        kind==='lay' ? this.player?.id!==actor || eggOf({eggs:w.eggs,player:this.player}) : this.player && this.player.id!==actor)
        this.pending=null
    }
  }
  // Draw a damped interpolation of authoritative samples. A small velocity
  // lead masks jitter without ever running a second food or combat simulation.
  view(dt) {
    if(!this.player) return
    const view=perspective(this.world,this.me)
    return this.host ? view : this.smooth(view,dt)
  }
  smooth(view,dt) {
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
  tint(id) {return colors[Math.max(0,[...this.members.keys()].indexOf(id))%colors.length]}
  nameOf(id) {return this.members.get(id)?.name}
  // The shared ocean as something to watch. Guests see what the host sends,
  // and only the host decides how fast time runs. While somebody swims in
  // it, time is real for everyone.
  sight() {
    const room=this
    let scene=null
    const others=()=>room.host ? room.eyes(room.session.now()) : room.others
    return {
      shared:true,
      get w() {return scene??room.world},
      get rules() {return room.world.choice},
      get leads() {return room.canSetPvp && !room.world.roster.size},
      get speed() {return room.world.roster.size ? 1 : room.speed},
      get paused() {return room.paused && !room.world.roster.size},
      get fresh() {return room.fresh || this.crew!==room.world.roster.size || this.led!==room.host},
      set fresh(value) {room.fresh=value;this.crew=room.world.roster.size;this.led=room.host},
      set reading(value) {room.reading=value;if(!value) room.pageCopy=null},
      advance(dt,eye) {
        room.eye=eye
        for(const o of room.world.roster.values()) o.tint=room.tint(o.owner)
        if(room.host) {scene=null;return}
        room.world.glide=room.session.now()/1000
        scene=room.smooth({...room.world},dt)
      },
      step(eye) {watch(room.world,near(eye).length ? 6 : 45,near(eye),1,50)},
      set:change=>room.pace(change),
      card() {
        if(room.host) {
          room.memo.id=room.eye?.pick
          return room.memo.id ? track(room.world,room.memo) : null
        }
        const c=room.card
        if(!c || c.pick!==room.eye?.pick) return
        if(c.none) return null
        const design=c.owner ? unpackDesign(c.design) : room.world.designs.get(c.design)
        if(design) return {...c,design}
        room.world.wanted.add(c.design)
      },
      counts:()=>room.host ? tally(room.world) : room.tallied??{graze:0,bask:0,hunt:0},
      page() {
        if(room.host) return almanac(room.world)
        const page=room.pageCopy
        if(!page) return
        const clans=page.clans.map(c=>({...c,design:room.world.designs.get(c.design),no:c.design}))
        for(const c of clans) if(!c.design) room.world.wanted.add(c.no)
        return {...page,clans:clans.filter(c=>c.design)}
      },
      company() {
        const swimmers=[...room.world.roster].map(([id,o])=>({id,x:o.x,y:o.y,swims:true}))
        return [...swimmers,...others()].filter(p=>p.id!==room.me).slice(0,14)
          .map(p=>({...p,name:room.nameOf(p.id)??'',tint:room.tint(p.id)}))
      },
      nameOf:id=>room.nameOf(id),
      close() {room.eye=null;room.reading=false},
    }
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
