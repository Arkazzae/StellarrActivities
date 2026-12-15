import test from 'node:test'
import assert from 'node:assert/strict'
import { frame } from '../src/harbour.js'
import { streets } from '../src/streets.js'
import { M } from '../src/materials.js'

// Exercise every optional placement by giving the street builder clear
// sidewalks, then check its full boxes, including tree crowns and visors.
test('the boulevard is clear from kerb to kerb and has a walkable station approach',()=>{
  let trees=0, awning=0, crossings=0
  streets(frame({
    box(x,y,z,w,h,d,id) {
      if (z+d<=550 || z>=690) return
      const cell=[x,y,z].join(',')
      assert.ok(z+d<=586 || z>=658,'over the boulevard at '+cell)
      for (const centre of [257,580,942]) {
        assert.ok(x+w<=centre-36 || x>=centre+36,'over a cross street at '+cell)
      }
      if(z+d>553 && z<586 && y<20) {
        assert.ok(x+w<=52 || x>=67,'in the station approach at '+cell)
      }
      if ((id===M.Bark || id===M.Birch) && y===0 && h>=15) trees++
      if (id===M.RedLight && x>75 && x<114 && y>19 && z<586) awning++
      if (id===M.Yellow && y===8 && h===5) crossings++
    },
  },[]),{get:()=>0})
  assert.ok(trees>=8 && awning>0)
  assert.equal(crossings,12)
})
