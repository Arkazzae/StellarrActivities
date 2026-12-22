import { quat } from 'zorzajs/core'

// Only the closest patches need individual emitters, point lights and
// volumetric smoke. Rank one stable anchor per chunk, then fill any free
// emitters with separated cells from the closest fires.
export class FireView {
  groups=[]
  flames=[]
  counts=[]
  columns=[]
  rotation=quat.create()
  visible=0

  select(fire,eye,yaw,budget) {
    const groups=this.groups, flames=this.flames, sizes=this.counts
    const sx=Math.sin(yaw), sz=-Math.cos(yaw)
    groups.length=flames.length=sizes.length=0
    for(const cells of fire.patches.values()) {
      if(!cells.length) continue
      const cell=cells[0], dx=cell.x-eye[0], dy=cell.y-eye[1], dz=cell.z-eye[2]
      const distance=dx*dx+dy*dy+dz*dz
      const behind=dx*sx+dz*sz < -4
      if(distance>170*170 || (behind && distance>18*18)) continue
      const score=distance+(behind?300:0)
      groups.push({cells,distance,score})
    }
    groups.sort((a,b)=>a.score-b.score)
    const add=(cell,n)=>{
      for(const p of flames) {
        if((cell.x-p.x)**2+(cell.z-p.z)**2+.36*(cell.y-p.y)**2 < .049) return
      }
      flames.push(cell)
      sizes.push(n)
    }
    for(const {cells,distance} of groups) {
      if(distance<32*32) add(cells[0],cells.length)
      if(flames.length===budget) break
    }
    for(const {cells,distance} of groups) {
      if(flames.length===budget) break
      if(distance>22*22) continue
      for(let i=1;i<cells.length && flames.length<budget;i++) add(cells[i],cells.length)
    }
    const nearest=groups[0]
    return nearest && nearest.distance<18*18 ? nearest.cells : []
  }

  // Draw the other streets as a crossed flame and rising, overlapping
  // smoke caps. No particle simulation, light slots or volume uploads.
  skyline(scene,time,yaw,pitch,budget) {
    let n=0
    const q=this.rotation
    for(const {cells,distance} of this.groups) {
      const c=cells[0]
      if(distance<12*12 && this.flames.includes(c)) continue
      if(n===budget*3) break
      let handles=this.columns[n]
      if(!handles) {
        handles=this.columns[n]=['jet','billow','billow','billow'].map(name=>
          scene.spawn(name,{visible:false,castShadows:false}))
      }
      if(n>=this.visible) for(const handle of handles) scene.setVisible(handle,true)
      n++
      const phase=(c.key%997)*.012, width=.42+Math.min(1.76,Math.sqrt(cells.length)*.14)
      const height=width*(1.55+.18*Math.sin(time*6+phase))
      quat.fromYawPitchRoll(q,phase,Math.PI/2,0)
      scene.setUser(handles[0],phase,.15,.86)
      scene.setTransformAxes(handles[0],c.x,c.y,c.z,...q,width*1.6,width*1.4,height)
      for(let i=1;i<=3;i++) {
        const handle=handles[i], t=(time*.24+phase+i/3)%1
        const rise=t*width
        const alpha=Math.min(1,t*8,(1-t)*3)
        quat.fromYawPitchRoll(q,-yaw,pitch,phase+i+t*1.3)
        scene.setUser(handle,phase+i,phase,Math.max(.01,c.y))
        scene.setTint(handle,.054,.048,.045,alpha*.85)
        scene.setTransform(handle,c.x+rise*rise*.67,c.y+width*.62+rise*4,c.z-rise*.42,
          ...q,width*(1.1+t*2.6))
      }
    }
    for(let i=n;i<this.visible;i++) for(const handle of this.columns[i]) scene.setVisible(handle,false)
    this.visible=n
  }
  clear(scene) {
    for(const row of this.columns) for(const handle of row) scene.despawn(handle)
    this.columns.length=this.groups.length=this.flames.length=this.counts.length=this.visible=0
  }
}
