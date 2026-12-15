import { WEST } from './geography.js'
import { M } from './materials.js'
import { SCALE } from './world.js'
const dx=WEST*SCALE
const at = ([x,y,z])=>[(x+.5)/SCALE,(y+.5)/SCALE,(z+.5)/SCALE]
const distance = (a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])

// Each action belongs to a physical button. Losing the button disables the
// action. Recolouring a surviving device never rebuilds destroyed cells.
export class Fixtures {
  music = false
  steam = 0
  nextBeat = 0
  beat = 0

  constructor(level,world) {
    this.world=world
    const {firstLight}=level.harbour
    const offset=level.harbour.offset-dx
    const buttons=[
      ['gallery',level.controls[0],'Retract winter garden supports'],
      ['tower',level.controls[1],'Retract water tower supports'],
      ['light',[254,11,109],'Turn off hotel lights','Turn on hotel lights'],
      ['power',[450,11,116],'Turn off power station lights','Turn on power station lights'],
      ['projector',[688,39,96],'Turn off projector','Turn on projector'],
      ['bell',[159,16,427],'Ring the tram bell'],
      ['hoist',[663,11,458],'Release the hoist'],
      ['phone',[115,11,330],'Call Arena 94'],
      ['phone',[627,11,777],'Call the clinic'],
      ['phone',[986,11,1008],'Call Hotel Square'],
      ['organ',[110,13,811],'Play the organ'],
      ['piano',[180,9,84],'Play the piano'],
      ['score',[803,11,854],'Drop the scoreboard'],
      ['crane',[1044,11,287],'Drop the container'],
      ['coffee',[70,14,165],'Brew coffee'],
      ['vinyl',[74,11,57],'Start the record player','Stop the record player'],
      ['hall',[offset+203,11,201],'Turn off Hall 07 lights','Turn on Hall 07 lights'],
      ['horn',[offset+317,11,336],'Sound the harbor horn'],
    ]
    this.buttons=buttons.map(([key,[x,y,z],label,other])=>{
      const cell=[x+dx,y,z]
      return {key,cell,pos:at(cell),label,other,active:false}
    })
    const start=level.eastStart
    this.circuits={
      light:{start:0,end:level.hotelLights,cells:level.lamps},
      hall:{start:firstLight,end:firstLight+4,cells:level.harbour.lamps},
      power:{start,end:start+2,cells:lampCells(world,dx+393,dx+531,9,153,160)},
    }
    const cells=lampCells(world,dx+628,dx+750,15,161,92)
    // Save the film colours once. Switching the projector on can only
    // relight surviving pixels of the physical screen.
    for(let x=dx+651;x<dx+727;x++) for(let y=10;y<48;y++) {
      const id=world.get(x,y,21)
      if(id && id!==M.Black) cells.push([x,y,21,id])
    }
    this.circuits.projector={start:start+2,end:start+4,cells}
  }
  disabled(i) {
    return this.buttons.some(b=>{
      const c=this.circuits[b.key]
      return c && b.active && i>=c.start && i<c.end
    })
  }
  nearby(p) {
    const eye=p.eye
    for(const b of this.buttons) {
      if(b.done || (b.active&&!b.other) || distance(eye,b.pos)>2.35) continue
      const material=this.world.get(...b.cell)
      if(material!==M.Tail && material!==M.Leaf) continue
      const ray=b.pos.map((v,i)=>v-eye[i])
      if(this.world.ray(eye,ray,Math.hypot(...ray)-.36)) continue
      return b
    }
    return null
  }
  use(game,player=game.player) {
    const b=this.nearby(player)
    if(!b) return false
    b.active=!b.active
    if (!game.replaying) game.sound.equip()
    const circuit=this.circuits[b.key]
    const on=circuit?!b.active:b.active
    if (b.key==='gallery' || b.key==='tower') {
      const [x,y,z] = b.cell
      for (let i=x;i<=x+1;i++) for (let j=y-1;j<=y;j++) {
        if (this.world.get(i,j,z)===M.Tail) this.world.set(i,j,z,M.Leaf)
      }
    } else this.world.set(...b.cell,on?M.Leaf:M.Tail)
    if(circuit) {
      for(const [x,y,z,lit=M.Lamp] of circuit.cells) {
        if(this.world.get(x,y,z)===(on?M.Black:lit)) this.world.set(x,y,z,on?lit:M.Black)
      }
    } else if(b.key==='bell') {
      b.wait=.8
      if (!game.replaying) for (const t of [0,.16]) {
        game.sound.voice?.('sine',1090,1060,.79,.19,t)
        game.sound.voice?.('sine',2175,2140,.32,.052,t)
      }
    } else if(b.key==='phone') {
      b.wait=2.4
      if(game.replaying) return true
      const phones=this.buttons.filter(p=>p.key==='phone')
      const receiver=phones[(phones.indexOf(b)+1)%phones.length]
      const connected=[M.Tail,M.Leaf].includes(this.world.get(...receiver.cell))
      const local=.2/(1+.08*distance(game.player.eye,b.pos)**2)
      const remote=.37/(1+.05*distance(game.player.eye,receiver.pos)**2)
      for(const t of [0,.16,.34]) game.sound.voice?.('sine',730,730,.1,local,t)
      for(const t of [.6,.83,1.65,1.88]) {
        game.sound.voice?.('sine',connected?430:245,connected?430:245,.14,local,t)
        if(connected) game.sound.voice?.('triangle',1090,1170,.23,remote,t)
      }
    } else if(b.key==='piano') {
      b.wait=2.6
      if(game.replaying) return true
      const gain=.12/(1+.075*distance(game.player.eye,b.pos)**2)
      // Check the ivory at each pitch. A broken key leaves a rest in the tune.
      for (const [i,note] of [0,7,10,14,12,10,7,3,0].entries()) {
        if(this.world.get(dx+179,8,76+note)!==M.White) continue
        const f=220*2**(note/12), t=i*.24
        game.sound.voice?.('triangle',f*1.003,f,.65,gain,t)
        game.sound.voice?.('sine',f*2.005,f*2,.24,gain*.46,t)
      }
    } else if(b.key==='horn') {
      b.wait=2.9
      if(!game.replaying) for(const t of [0,1.3]) {
        game.sound.voice?.('triangle',103,96,1.4,.22,t,.17)
        game.sound.voice?.('sine',154,144,1.6,.18,t,.21)
      }
    } else if(b.key==='organ') {
      b.wait=3
      if(!game.replaying) {
        const gain=.032/(1+.012*distance(game.player.eye,b.pos)**2)
        for(const [t,chord] of [[0,[146.83,220,349.23]],[.78,[130.81,196,329.63]],[1.56,[116.54,174.61,293.66]]]) {
          for(const note of chord) for(const stop of [1,2,4]) {
            game.sound.voice?.('sine',note*stop*.998,note*stop,1.26,gain/stop,t)
          }
        }
      }
    } else if(b.key==='hoist' || b.key==='crane' || b.key==='score') {
      const cut=[]
      const pins=b.key==='hoist'?[[697,32,462,2,1,2]]:b.key==='crane'?[[1016,80,314,2,1,2]]:
        [[731,20,848,3,4,3],[783,20,848,3,4,3]]
      for(const [i,j,k,w,h,d] of pins) {
        for(let x=dx+i;x<dx+i+w;x++) for(let y=j;y<j+h;y++) for(let z=k;z<k+d;z++) {
          if(this.world.get(x,y,z)!==M.Iron) continue
          this.world.set(x,y,z,M.Air)
          cut.push(this.world.index(x,y,z))
        }
      }
      this.world.release(cut,[0,-1,0])
      game.destroyed+=cut.length
      b.done=true
    } else if(b.key==='coffee'){
      this.steam=2.8
      if (game.replaying) return true
      game.sound.voice?.('noise',3700,1800,2.4,.29,.12,.31)
      game.sound.voice?.('sine',940,710,.17,.047)
    } else if(b.key==='vinyl'){
      this.music=b.active
      this.nextBeat=this.beat=0
    } else {
      b.wait=.42
      b.index=0
      if (!game.replaying) game.notify(b.key==='tower'?'Water tower · Retracting supports':'Hotel · Retracting supports')
    }
    return true
  }
  step(game,dt) {
    for(const button of this.buttons){
      if(!button.active || button.done) continue
      if(button.key==='gallery' || button.key==='tower') {
        button.wait-=dt
        if(button.wait>0) continue
        const tower=button.key==='tower'
        const [localX,z]=(tower ? [[310,228],[343,228],[310,261],[343,261]]:
          [[211,114],[262,114],[211,134],[262,134]])[button.index]
        // Retract each shoe in turn. Only remove the four-by-four section
        // inside the plinth. The support solver handles the entire load.
        const cut=[],y=tower?9:5,x=localX+dx
        for(let i=x;i<x+4;i++) for(let k=z;k<z+4;k++) for(let j=y;j<y+6;j++) {
          if(!this.world.get(i,j,k)) continue
          this.world.set(i,j,k,M.Air)
          cut.push(this.world.index(i,j,k))
        }
        if(cut.length) {
          this.world.release(cut,[0,-1,0])
          game.destroyed+=cut.length
          if (!game.replaying) {
            game.sound.collapse(cut.length)
            game.view?.fracture?.(at([x,y,z]),M.Concrete,cut.length,false)
          }
        }
        button.wait=.42
        if(++button.index===4) button.done=true
      }
      if(['bell','organ','phone','piano','horn'].includes(button.key) && (button.wait-=dt)<=0) {
        button.active=false
        if(this.world.get(...button.cell)===M.Leaf) this.world.set(...button.cell,M.Tail)
      }
      if(button.key==='coffee'){
        this.steam=Math.max(0,this.steam-dt)
        if(this.world.get(...button.cell)!==M.Leaf) this.steam=0
        if(!this.steam) {
          button.active=false
          if(this.world.get(...button.cell)===M.Leaf) this.world.set(...button.cell,M.Tail)
        }
      }
      if(button.key==='vinyl'&&this.music) {
        if(this.world.get(...button.cell)!==M.Leaf) {this.music=false;continue}
        this.nextBeat-=dt
        if(this.nextBeat<=0){
          const d=distance(game.player.eye,button.pos)
          const gain=.065/(1+.075*d*d)
          const steps=[0,7,10,14,15,10,7,3,-2,5,8,12,10,5,3,-2]
          const root=196*2**(steps[this.beat%steps.length]/12)
          if(d<18 && !game.replaying) {
            game.sound.voice?.('triangle',root*1.003,root,.62,gain)
            if(!(this.beat%4)) game.sound.voice?.('sine',root*.5,root*.5,.92,gain*1.45)
          }
          this.nextBeat+=.195
          this.beat++
        }
      }
    }
  }
}

export function lampCells(world,x0,x1,z0,z1,top) {
  const lamps=[]
  for(let y=0;y<top;y++) for(let z=z0;z<z1;z++){
    let i=world.index(x0,y,z)
    for(let x=x0;x<x1;x++,i++) if(world.data[i]===M.Lamp) lamps.push([x,y,z])
  }
  return lamps
}
