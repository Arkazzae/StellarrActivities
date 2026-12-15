import test from 'node:test'
import assert from 'node:assert/strict'
import { axles, buildCar } from '../src/cars.js'
import { M } from '../src/materials.js'

for (const type of ['hatch','pickup','van']) {
  for(let n=0;n<(type==='van'?3:4);n++) test(type+' '+n+' has connected bodywork and cargo',()=>{
    const cells=buildCar(type,n), half=type==='hatch'?16:20
    const model=new Set(), materials=new Set(Object.values(M))
    for (const [x,y,z,id] of cells) {
      assert.ok([x,y,z].every(Number.isInteger))
      assert.ok(Math.abs(x)<=half && y>=0 && Math.abs(z)<=8)
      assert.ok(materials.has(id) && id!==M.Air)
      model.add([x,y,z].join(','))
    }
    assert.equal(model.size,cells.length)
    const stack=[cells[0]]
    while (stack.length) {
      const [x,y,z]=stack.pop()
      if (!model.delete([x,y,z].join(','))) continue
      for (const s of [-1,1]) stack.push([x+s,y,z],[x,y+s,z],[x,y,z+s])
    }
    assert.equal(model.size,0,'detached component at '+model.values().next().value)
  })

  test(type+' rolls on four tyres and has front lamps, rear lights and a glazed cab',()=>{
    const cells=buildCar(type), [rear,front]=axles[type]
    assert.ok(rear<0 && front>0)
    const ground=cells.filter(([,y])=>y===0)
    assert.ok(ground.every(([,,,id])=>id===M.Rubber))
    for (const side of [-1,1]) {
      for (const axle of [rear,front])
        assert.ok(ground.some(([x,,z])=>x===axle && z*side>0))
      assert.ok(cells.some(([x,,z,id])=>x>front && z*side>0 && id===M.Lamp))
      assert.ok(cells.some(([x,,z,id])=>x<rear && z*side>0 && id===M.Tail))
      assert.ok(cells.some(([,y,z,id])=>y>6 && z*side>0 && id===M.Glass))
    }
    assert.ok(cells.some(([,y,,id])=>y<4 && id===M.Iron))
    assert.ok(cells.some(([x,,,id])=>x>0 && id===M.Steel))
  })
}
