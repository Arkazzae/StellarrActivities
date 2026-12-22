import { localChunkMesh, reflectionTile } from './mesh.js'
import { unpack } from './mesh-dispatch.js'

let field
self.onmessage=({data:packet})=>{
  const {world,local,key}=unpack(packet,field)
  field=world.data
  const mesh=localChunkMesh(world,local)
  mesh.name='dock'+key
  const pixels=new Uint8Array(32*32*4)
  reflectionTile(world,local,pixels)
  const {data}=packet
  self.postMessage({key,mesh,pixels,data},[mesh.vertices.buffer,mesh.indices.buffer,pixels.buffer,data.buffer])
}
