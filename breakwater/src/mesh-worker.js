import { localChunkMesh, reflectionTile, wreckMesh } from './mesh.js'
import { Yard } from './mesh-dispatch.js'
import { digSurface } from './undercroft.js'

let yard
const send=(message,mesh,...more)=>self.postMessage(message,mesh ? [mesh.vertices.buffer,mesh.indices.buffer,...more] : more)
self.onmessage=({data})=>{
  const {serial,key,wreck,ground,fresh,tiles,slot}=data
  if(ground) {
    const result=digSurface(ground)
    return send({serial,ground:true,...result},result.mesh)
  }
  if(wreck) {
    const mesh=wreckMesh(wreck)
    return send({serial,wreck:wreck.id,mesh},mesh)
  }
  yard??=new Yard()
  if(fresh) yard.data.fill(0)
  for(const t of tiles) yard.write(t.slot,t.bytes)
  const mesh=localChunkMesh(yard,slot)
  mesh.name='dock'+key
  const pixels=new Uint8Array(32*32*4)
  reflectionTile(yard,slot,pixels)
  send({serial,key,mesh,pixels},mesh,pixels.buffer)
}
