import { M } from './materials.js'
import { SIZE, SCALE } from './world.js'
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
    const buttons=level.district ? [
      ['gallery',level.controls[0],'Opuść podpory ogrodu zimowego'],
      ['tower',level.controls[1],'Opuść podpory wieży'],
      ['light',[254,11,109],'Zgaś światło w hotelu','Włącz światło w hotelu'],
      ['coffee',[70,14,165],'Zaparz kawę'],
      ['vinyl',[74,11,57],'Włącz gramofon','Wyłącz gramofon'],
    ] : [
      ['light',[214,11,199],'Zgaś światło w hali','Włącz światło w hali'],
    ]
    this.buttons=buttons.map(([key,cell,label,other])=>({key,cell,pos:at(cell),label,other,active:false}))
    this.lamps=level.lamps
    this.channels=level.district?level.hotelLights:4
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
  use(game) {
    const b=this.nearby(game.player)
    if(!b) return false
    b.active=!b.active
    game.sound.equip()
    const on=b.key==='light'?!b.active:b.active
    if (b.key==='gallery' || b.key==='tower') {
      const [x,y,z] = b.cell
      for (let i=x;i<=x+1;i++) for (let j=y-1;j<=y;j++) {
        if (this.world.get(i,j,z)===M.Tail) this.world.set(i,j,z,M.Leaf)
      }
    } else this.world.set(...b.cell,on?M.Leaf:M.Tail)
    if(b.key==='light') {
      for(const cell of this.lamps) {
        const id=this.world.get(...cell)
        if(id===(on?M.Black:M.Lamp)) this.world.set(...cell,on?M.Lamp:M.Black)
      }
    } else if(b.key==='coffee'){
      this.steam=2.8
      game.sound.voice?.('noise',3700,1800,2.4,.29,.12,.31)
      game.sound.voice?.('sine',940,710,.17,.047)
    } else if(b.key==='vinyl'){
      this.music=b.active
      this.nextBeat=this.beat=0
    } else {
      b.wait=.42
      b.index=0
      game.notify(b.key==='tower'?'Wieża ciśnień · podpory w ruchu':'Hotel · podpory w ruchu')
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
        const [x,z]=(tower ? [[310,228],[343,228],[310,261],[343,261]]:
          [[211,114],[262,114],[211,134],[262,134]])[button.index]
        // Retract each shoe in turn. Only remove the four-by-four section
        // inside the plinth. The support solver handles the entire load.
        const cut=[],y=tower?9:5
        for(let i=x;i<x+4;i++) for(let k=z;k<z+4;k++) for(let j=y;j<y+6;j++) {
          if(!this.world.get(i,j,k)) continue
          this.world.set(i,j,k,M.Air)
          cut.push(i+SIZE*(k+SIZE*j))
        }
        if(cut.length) {
          this.world.release(cut,[0,-1,0])
          game.destroyed+=cut.length
          game.sound.collapse(cut.length)
          game.view?.fracture?.(at([x,y,z]),M.Concrete,cut.length,false)
        }
        button.wait=.42
        if(++button.index===4) button.done=true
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
          if(d<18) {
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
    let i=x0+SIZE*(z+SIZE*y)
    for(let x=x0;x<x1;x++,i++) if(world.data[i]===M.Lamp) lamps.push([x,y,z])
  }
  return lamps
}
