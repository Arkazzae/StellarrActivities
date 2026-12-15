import test from 'node:test'
import assert from 'node:assert/strict'
import { scenery, buildHorizon } from '../src/horizon.js'
import { EAST, WATERFRONT, QUAY, WIDTH, DEPTH } from '../src/geography.js'

test('both levels of the skyline stay entirely outside the playable footprint',()=>{
  const keys=new Set()
  const counts=[0,0]
  scenery((id,model)=>{
    assert.ok(!keys.has(id))
    keys.add(id)
    for(const far of [false,true]) {
      let n=0
      model((x,y,z,w,h,d,c,glow=0)=>{
        assert.ok([x,y,z,w,h,d,c,glow].every(Number.isFinite))
        assert.ok(w>0 && h>0 && d>0)
        assert.ok(x>=WIDTH || z>=DEPTH || x+w<=0 || z+d<=0 || x>=WATERFRONT && z>=QUAY,id)
        n++
      },far)
      assert.ok(n>0,id)
      counts[Number(far)]+=n
    }
  })
  assert.ok(keys.size>20)
  assert.ok(counts[1]<counts[0]/2)
})

test('camera movement swaps a single model per sector with hysteresis and no shadow casters',()=>{
  const meshes=[], byName=new Map()
  const spawn=buildHorizon(meshes,6)
  let calls=0
  const update=spawn({
    spawn(name,options) {
      assert.equal(options.castShadows,false)
      byName.set(name,options)
      return options
    },
    setVisible(instance,visible) { instance.visible=visible; calls++ },
  })
  assert.equal(meshes.length,byName.size)
  for(const eye of [[5,2,58],[112,8,90],[225,2,47],[30,4,137]]) {
    update(eye)
    const n=calls
    update(eye)
    assert.equal(calls,n)
    for(const [name,state] of byName) {
      if(!name.startsWith('near-')) continue
      const far=byName.get('far-'+name.slice(5))
      assert.notEqual(far.visible,state.visible)
      assert.deepEqual(far.position,state.position)
    }
  }
  assert.ok(calls>meshes.length/2)
})
