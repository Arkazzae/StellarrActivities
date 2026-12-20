import {createEngine2D} from 'zorzajs/2d'
import {Pixels} from './pixels.js'
import {reef} from './ocean.js'
import {TAU,anatomy} from './body.js'
import {stream} from './species.js'

function bitmap(width,height=width) {
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  return canvas.getContext('2d')
}

export function preview(design,id=1) {
  return {design,id,body:anatomy(design.genome,[],true),mind:{push:.42},angle:0}
}
export function portrait(canvas,o,angle=0) {
  const {width:w,height:h}=canvas
  const p=new Pixels(canvas.getContext('2d'),w,h)
  p.organism(o,w*.54,h*.5,angle,Math.min(w,h)*.34/o.body.radius,0,false,true)
  p.flush()
}

function paintBay(ctx,habitat,seed) {
  const n=ctx.canvas.width,r=n/2,rand=stream(seed)
  const tones=habitat==='current' ? ['#174979','#09305a','#2c668a'] :
    habitat==='kelp' ? ['#116b65','#093956','#238073'] : ['#126081','#0c3658','#1e7391']
  const bg=ctx.createRadialGradient(r*.95,r*.8,r*.12,r,r,r)
  bg.addColorStop(0,tones[0]);bg.addColorStop(1,tones[1])
  ctx.fillStyle=bg
  ctx.beginPath();ctx.arc(r,r,r-2,0,TAU);ctx.fill()
  ctx.save()
  ctx.clip()
  for(let i=0;i<38;i++) {
    const x=rand()*n,y=rand()*n
    const light=ctx.createRadialGradient(x,y,0,x,y,r*.33)
    light.addColorStop(0,tones[2]+'88');light.addColorStop(1,tones[2]+'00')
    ctx.fillStyle=light
    ctx.fillRect(x-r*.34,y-r*.34,r*.68,r*.68)
  }
  for(let i=0;i<n*3;i++) {
    ctx.fillStyle=i%4 ? '#a9fbe12d' : '#0a263f35'
    const size=i%7 ? 1 : 2
    ctx.fillRect(Math.floor(rand()*n),Math.floor(rand()*n),size,size)
  }
  for(let i=0;i<n/4;i++) {
    const a=rand()*TAU,d=i%3 ? r-rand()*14 : r*Math.sqrt(rand())
    const x=r+Math.cos(a)*d,y=r+Math.sin(a)*d
    const size=rand()*8+3
    ctx.fillStyle='#0a244162'
    ctx.beginPath();ctx.ellipse(x,y+3,size*1.6,size*.7,0,0,TAU);ctx.fill()
    for(let k=-2;k<=2;k++) {
      const len=(.45+rand())*size
      for(let j=0;j<len;j++) {
        ctx.fillStyle=j<len*.6?'#0c4658':(i%9?'#218079':'#865e83')
        const bx=Math.floor(x+k*j*.54+Math.sin(j*.24+a))
        ctx.fillRect(bx,Math.floor(y-j),2,2)
      }
    }
  }
  ctx.restore()
  ctx.beginPath();ctx.arc(r,r,r-2,0,TAU);ctx.strokeStyle='#6ebfb4';ctx.lineWidth=3;ctx.stroke()
}

// The body rasterizer is the texture artist. Zorza owns the orthographic
// camera, sprite transforms, sorting, culling and final compositing.
class Stage {
  constructor(canvas,gpu,scene) {
    this.canvas=canvas
    this.gpu=gpu
    this.scene=scene
    this.camera=gpu?.createCamera()
    this.ctx=gpu ? null : canvas.getContext('2d')
    this.textures=new Map()
    this.sprites=[]
    this.frame=0
    canvas.dataset.engine=gpu?.backend??'canvas2d'
    this.resize()
  }
  resize() {
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight
    if(!w || !h || (this.w===w && this.h===h)) return
    this.w=w;this.h=h
    if(this.gpu) this.gpu.resize(w,h,1)
    else {this.canvas.width=w;this.canvas.height=h}
    this.drop()
  }
  drop() {
    for(const s of this.sprites) s.remove()
    this.sprites=[]
    for(const t of this.textures.values()) if(t.texture) this.gpu.destroyTexture(t.texture)
    this.textures.clear()
  }
  begin(x,y,zoom) {
    this.x=x;this.y=y;this.zoom=zoom;this.used=0;this.frame++
    if(this.gpu) this.camera.setView(x,y,zoom)
    else {
      this.ctx.setTransform(1,0,0,1,0,0)
      this.ctx.fillStyle='#071e35'
      this.ctx.fillRect(0,0,this.w,this.h)
      this.ctx.imageSmoothingEnabled=false
      this.ctx.setTransform(zoom,0,0,zoom,this.w*.5-x*zoom,this.h*.5-y*zoom)
    }
  }
  end() {
    if(!this.gpu) return
    for(let i=this.used;i<this.sprites.length;i++) this.sprites[i].visible=false
    this.gpu.render(this.scene,this.camera)
  }
  texture(id,w,h,paint) {
    let t=this.textures.get(id)
    if(t) return t
    const ctx=bitmap(w,h)
    t={ctx,canvas:ctx.canvas}
    if(paint) paint(ctx,w,h)
    if(this.gpu) t.texture=this.gpu.createTexture({width:w,height:h,filter:'nearest',data:ctx.getImageData(0,0,w,h).data})
    this.textures.set(id,t)
    return t
  }
  put(t,x,y,width,height=width,alpha=1,rotation=0) {
    if(this.gpu) {
      let sprite=this.sprites[this.used]
      if(!sprite) {
        sprite=this.scene.addSprite({texture:t.texture,anchor:.5})
        this.sprites.push(sprite)
      }
      this.used++
      sprite.visible=true
      if(sprite.texture!==t.texture) sprite.texture=t.texture
      sprite.width=width;sprite.height=height;sprite.x=x;sprite.y=y
      sprite.rotation=rotation;sprite.alpha=Math.max(0,Math.min(1,alpha))
    } else {
      this.ctx.save()
      this.ctx.globalAlpha=alpha
      this.ctx.translate(x,y)
      this.ctx.rotate(rotation)
      this.ctx.drawImage(t.canvas,-width*.5,-height*.5,width,height)
      this.ctx.restore()
    }
  }
  swimmer(o,key,x,y,angle,scale,time,still,alpha=1) {
    const size=key[0]==='p' ? 248 : 136
    const t=this.texture(key,size,size)
    const p=t.pixels??=new Pixels(t.ctx,size,size)
    const span=2.65*o.body.radius+1.6*Math.max(...o.body.active.map(p=>p.r))
    const z=size/(2*span)
    p.data.fill(0)
    p.organism(o,size/2,size/2,angle,z,time,false,still,alpha)
    if(this.gpu) this.gpu.writeTexture(t.texture,p.frame.data)
    else p.flush()
    this.put(t,x,y,2*span*scale)
  }
  ring(color,x,y,r,alpha=1) {
    const t=this.texture(color,112,112,ctx=>{
      ctx.lineWidth=3
      ctx.strokeStyle=color
      ctx.setLineDash([6,5])
      ctx.beginPath();ctx.arc(56,56,52,0,TAU);ctx.stroke()
    })
    this.put(t,x,y,2.1*r,2.1*r,alpha)
  }
  aquarium(time,actors,edit,selected,still) {
    this.resize()
    this.begin(this.w/2,this.h/2,1)
    const w=this.w,h=this.h,unit=Math.max(2,w/550,h/340)
    const bg=this.texture('reef',Math.ceil(w/unit),Math.ceil(h/unit),reef)
    this.put(bg,w/2,h/2,w,h)
    const bubble=this.texture('air',10,10,c=>{
      c.strokeStyle='#88eff2';c.beginPath();c.arc(5,5,4,0,TAU);c.stroke()
      c.fillStyle='#edffdb';c.fillRect(2,2,2,2)
    })
    for(let n=0;n<36;n++) {
      const k=n*.61803399%1, x=w*(.04+k*.92)+9*Math.sin(time+n)
      const y=h*(1-((n*.27+time*(.018+k*.024))%1))
      this.put(bubble,x,y,5+n%6*2,5+n%6*2,.28+k*.48)
    }
    const mobile=w/h<.91
    if(edit) {
      const z=Math.min(w*.205,h*.174)/edit.body.radius
      const x=w*.5,y=h*.545
      this.edit={x,y,z}
      this.swimmer(edit,'portrait',x,y,0,z,time,still)
      const p=edit.body.parts[selected]
      if(edit.body.parts.length>1) this.ring('#fff9cf',x+p.x*z,y+p.y*z,p.r*z+3)
    } else {
      const draw=(i,x,y,r,angle,key=i)=>{
        const phase=time*.7+2*i
        const o=actors[i]
        this.swimmer(o,'p'+key,w*x+6*Math.sin(phase),h*y+6*Math.cos(phase*1.14),
          angle+.09*Math.sin(phase),Math.min(w*.72,h)*r/o.body.radius,time,still)
      }
      if(mobile) {
        draw(0,.26,.18,.146,-.1);draw(1,.17,.81,.114,-.59);draw(2,.80,.78,.158,3.55)
      } else {
        draw(0,.177,.49,.123,-.14);draw(1,.31,.74,.068,-.64)
        draw(2,.837,.519,.139,3.38);draw(1,.81,.158,.062,2.9,3)
      }
    }
    this.end()
  }
  world(w,training,still,overlay) {
    this.resize()
    const o=training?w.subject:w.player
    const zoom=training ? Math.min(this.w/25,this.h/30) :
      Math.max(12,Math.min(this.w/16,Math.max(this.w/30,this.h/32),this.h/15))
    this.begin(training ? 0:o.x,training ? 0:o.y,zoom)
    overlay?.(w,this)
    const bg=this.texture('bay-'+w.habitat,840,840,c=>paintBay(c,w.habitat,w.seed))
    this.put(bg,0,0,w.radius*2)
    const pool=this.texture('light',128,128,c=>{
      const g=c.createRadialGradient(64,64,3,64,64,63)
      g.addColorStop(0,'#fff79785');g.addColorStop(.83,'#ffec7855');g.addColorStop(1,'#ffda7800')
      c.fillStyle=g;c.fillRect(0,0,128,128)
      c.lineWidth=1.6;c.strokeStyle='#fff3aa82'
      c.beginPath();c.arc(64,64,57,0,TAU);c.stroke()
      for(let j=0;j<10;j++) {
        const x=63+Math.cos(j*2.39)*(12+j*4),y=64+Math.sin(j*2.39)*(12+j*4)
        c.fillStyle='#fff6a9';c.fillRect(x,y-2,1,5);c.fillRect(x-2,y,5,1)
      }
    })
    for(const z of w.suns) this.put(pool,z.x,z.y,2.2*z.r,2.2*z.r,.89,still?0:w.time*.08)
    for(const f of w.food) {
      if(Math.abs(f.x-this.x)>this.w/(2*zoom)+1 || Math.abs(f.y-this.y)>this.h/(2*zoom)+1) continue
      const t=this.texture(f.dead?'meat':'food',22,22,c=>{
        const p=new Pixels(c,22,22)
        if(f.dead) p.remains(11,11,8,true)
        else p.pellet(11,11,8)
        p.flush()
      })
      const size=f.dead?1.22:.79
      this.put(t,f.x,f.y,size)
    }
    // Reuse a texture per visible swimmer even as new generations replace
    // old ones in an indefinitely running voice session.
    let slot=0
    for(const a of w.animals) {
      const r=a.body.radius
      if(Math.abs(a.x-this.x)>this.w/(2*zoom)+r*3 || Math.abs(a.y-this.y)>this.h/(2*zoom)+r*3) continue
      if(a.strike) this.ring('#ff7564',a.x,a.y,r+1.1)
      if(a===o) this.ring('#fffad4',a.x,a.y,r+.23,.92)
      else if(a.origin==='kin') this.ring(a.tint??'#87ffc8',a.x,a.y,r+.15,a.sheltered ? .4 : .9)
      const scale=still || a.start===undefined ? 1 : .3+.7*Math.min(1,(w.time-a.start)*1.8)
      this.swimmer(a,'animal'+slot++,a.x,a.y,a.angle,scale,w.time,still,((w.tick%7)+1)/7)
    }
    if(!still) for(const e of w.events) {
      const t=(w.time-e.at)/.55
      this.ring(e.kind==='hit'?'#ff8e7c':'#baffde',e.x,e.y,.45+t*1.6,1-t)
    }
    this.end()
  }
}

export async function makeStage(canvas) {
  let engine
  try {
    engine=await createEngine2D(canvas,{powerPreference:'low-power'})
    const scene=engine.createScene({spriteCapacity:1536,batchTextures:true,clearColor:[.003,.013,.036]})
    await scene.ready
    return new Stage(canvas,engine,scene)
  } catch(error) {
    engine?.destroy()
    console.warn('Using software drawing for this device',error)
    const fresh=canvas.cloneNode()
    canvas.replaceWith(fresh)
    return new Stage(fresh)
  }
}
