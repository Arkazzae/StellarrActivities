import test from 'node:test'
import assert from 'node:assert/strict'
import { World, SCALE } from '../src/world.js'
import { M } from '../src/materials.js'
import { Occlusion } from '../src/occlusion.js'

function setup(axis,reverse=false) {
  const w=new World(128,128)
  const eye=[48.5,48.5,48.5], target=[48,48,48], wall=[0,0,0], extent=[128,128,128]
  eye[axis]=reverse ? 112.5 : 15.5
  target[axis]=reverse ? 16 : 112
  wall[axis]=65
  extent[axis]=1
  w.box(...wall,...extent,M.Brick)
  const c=new Occlusion(w)
  const behind=w.chunk(...target), front=w.chunk(...eye)
  const changes=[]
  const lot=name=>({set cameraVisible(on) { changes.push([name,on]) }})
  const lots=new Map([[front,lot(99)],[behind,lot(22)]])
  const draw=()=>c.update(eye.map(x=>x/SCALE),lots)
  w.dirty.clear()
  return {w,c,draw,changes,eye}
}

for (const axis of [0,1,2]) for (const reverse of [false,true]) {
  test('a solid slice hides only the far tile along '+(reverse?'-':'+')+'XYZ'[axis],()=>{
    const {draw,changes,eye,c}=setup(axis,reverse)
    draw()
    assert.equal(c.culled,1)
    assert.deepEqual(changes,[[22,false]])
    eye[axis]+=.4
    draw()
    eye[axis]+=1
    draw()
    assert.equal(changes.length,1)
    eye[axis]=reverse ? 50 : 80
    draw()
    assert.deepEqual(changes.at(-1),[22,true])
  })
}

test('one off-centre missing voxel or a pane of glass preserves the view',()=>{
  const {w,c,draw,changes}=setup(2)
  w.set(53,45,65,M.Glass)
  draw()
  assert.equal(c.culled,0)
  w.set(53,45,65,M.Brick)
  c.invalidate(w.dirty)
  draw()
  assert.equal(c.culled,0,'a pending upload cannot conceal the old scene')
  c.committed()
  draw()
  assert.equal(c.culled,1)
  w.set(53,45,65,M.Air)
  c.invalidate(w.dirty)
  draw()
  assert.deepEqual(changes,[[22,false],[22,true]])
  c.committed()
  draw()
  assert.equal(c.culled,0)
})

test('camera clipping, a narrow post and a target beyond the wall search all fail open',()=>{
  const {w,c,draw,eye}=setup(0)
  eye[0]=64.9
  draw()
  assert.equal(c.culled,0)
  eye[0]=15.5
  w.box(65,0,0,1,128,128,M.Air)
  w.box(65,47,47,1,4,4,M.Timber)
  draw()
  assert.equal(c.culled,0)
  const far=new World(416,32)
  far.box(310,0,0,2,64,32,M.Brick)
  const controller=new Occlusion(far)
  controller.update([2,2,2],new Map([[far.chunk(400,16,16),{set cameraVisible(on) { assert.fail() }}]]))
  assert.equal(controller.culled,0)
})
