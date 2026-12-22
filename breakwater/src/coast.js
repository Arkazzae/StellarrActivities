import { buildMesh } from 'zorzajs'
import { DEPTH, WEST, shore } from './geography.js'

// A continuous strip with a stepped outline. Its lip sits at the same
// elevation as the roads, the wet sand below it descends into the sea.
export function beach(material,top=true,margin=0) {
  const positions=[],indices=[],normals=[]
  function quad(a,b,c,d,normal) {
    const n=positions.length/3
    positions.push(...a,...b,...c,...d)
    for(let i=0;i<4;i++) normals.push(...normal)
    indices.push(n,n+1,n+2,n,n+2,n+3)
  }
  for(let row=-margin*4;row<(DEPTH+margin)*4;row++) {
    const z=row/4, end=z+.25, left=shore(z)
    if(top) quad([left,0,z],[left,0,end],[WEST,0,end],[WEST,0,z],[0,1,0])
    // Keep the shallows just below the walkable edge.
    for(let i=0;i<5;i++) {
      const x=left-i*.25, y=-i*.16
      quad([x,y,z],[x,y-.16,z],[x,y-.16,end],[x,y,end],[-1,0,0])
      quad([x-.25,y-.16,z],[x-.25,y-.16,end],[x,y-.16,end],[x,y-.16,z],[0,1,0])
    }
    for(const dir of [-1,1]) {
      const k=dir>0?end:z
      const next=k===-margin||k===DEPTH+margin ? WEST : shore(z+dir*.25)
      if(next<=left) continue
      const q=dir>0 ? quad : (a,b,c,d,n)=>quad(d,c,b,a,n)
      for(let i=0;i<5;i++) {
        const x=left-i*.25, y=-i*.16, right=next===WEST ? WEST : next-i*.25
        q([x,y,k],[x,y-.16,k],[right,y-.16,k],[right,y,k],[0,0,dir])
      }
    }
  }
  return buildMesh({name:'beach',positions,indices,normals,material})
}
