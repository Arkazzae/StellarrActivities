import { M } from './materials.js'

const neighbours=[[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,1,0]]

// A resting beam still bridges empty air. Rasterise the rotated piece in
// place and flood from contact with the terrain before releasing loose chips.
// No detached chunk should turn into independent columns of falling sand.
export function settle(world,cells,bottom,speed,player,scale,unpowered,detach) {
  if(cells.length<64) return cells
  const brittle=id=>id===M.Glass || id===M.Glow || id===M.Lamp || id===M.Tail
  const loadBearing=cells.reduce((sum,v)=>sum+!brittle(v[3]),0)
  if(loadBearing<.23*cells.length && speed>2 && cells[0][1]<=bottom+2) return cells
  const claimed=new Map(), ready=[], duplicates=[], loose=[]
  const lowest=cells[0][1]
  function insert(x,y,z,id) {
    if(y<bottom || !world.inside(x,Math.max(0,y),z) || !world.onLand((x+.5)/scale,(z+.5)/scale)) return false
    const key=world.index(x,y,z)
    if(claimed.has(key) || world.get(x,y,z) || world.reserved?.(x,y,z)) return false
    if(player && Math.abs((x+.5)/scale-player.x)<.4 && Math.abs((z+.5)/scale-player.z)<.4 &&
       y/scale<player.y+player.height && (y+1)/scale>player.y) return false
    const v=[x,y,z,id]
    claimed.set(key,v)
    if(y===bottom || world.get(x,y-1,z)) ready.push(key)
    return true
  }
  for(const cell of cells) {
    const [x,y,z,id]=cell
    // Loose splinters come mostly from the toe, where the compressive
    // shock entered the piece. Windows are more fragile than their frame.
    if(speed>3 && (brittle(id) || y<=lowest+2) &&
      world.random()<Math.min(.6,(speed-3)*(brittle(id)?.08:.025))) {
      loose.push(cell)
    } else if(!insert(x,y,z,id)) duplicates.push(cell)
  }
  // Quantising a rotation can put two cell centres in the same grid cell.
  // Fill a neighbouring hole before shedding any of that material.
  for(const cell of duplicates) {
    const [x,y,z,id]=cell
    if(!neighbours.some(([a,b,c])=>insert(x+a,y+b,z+c,id))) loose.push(cell)
  }
  const stride=[1,-1,world.width,-world.width,world.plane,-world.plane]
  function flood(seed) {
    const group=[claimed.get(seed)]
    claimed.delete(seed)
    for(let i=0;i<group.length;i++) {
      const [x,y,z]=group[i]
      const key=world.index(x,y,z)
      for(const dir of stride) {
        const v=claimed.get(key+dir)
        if(!v || Math.abs(v[0]-x)+Math.abs(v[1]-y)+Math.abs(v[2]-z)!==1) continue
        claimed.delete(key+dir)
        group.push(v)
      }
    }
    return group
  }
  for(const key of ready) {
    if(!claimed.has(key)) continue
    for(const [x,y,z,id] of flood(key)) world.set(x,y,z,unpowered(id))
  }
  // An overhang separated by the impact must keep falling in real time.
  // Never project an entire airborne section down to street level.
  for(const key of claimed.keys()) {
    const group=flood(key)
    if(group.length>=32 && detach(group)) continue
    for(const cell of group) loose.push(cell)
  }
  return loose.sort((a,b)=>a[1]-b[1])
}
