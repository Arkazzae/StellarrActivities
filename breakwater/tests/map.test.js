import test from 'node:test'
import assert from 'node:assert/strict'
import { YardMap } from '../src/map.js'
import { jackets } from '../src/crew.js'
import { M } from '../src/materials.js'
import { WEST, EAST, WATERFRONT, QUAY, shore, trail } from '../src/geography.js'
import { World, SIZE, DEPTH, SCALE } from '../src/world.js'
import { Earth } from '../src/earth.js'
import { frame } from '../src/harbour.js'
import { caves } from '../src/caves.js'
import { sewers } from '../src/sewers.js'

// Record canvas placements while using the real voxel field and relief pass.
function chart(world) {
  const labels = new Map(), points = []
  const canvas = {
    ownerDocument: { createElement: () => ({ getContext: () => ctx }) },
    getContext: () => ctx,
  }
  const ctx = {
    canvas, uploads: 0,
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: text => ({ width: text.length * 10 }),
    putImageData(image,x,y,...region) { this.uploads++; this.region = region },
    fillText(text) { labels.set(text, this.fillStyle) },
    translate(x, y) { points.push([x, y]) },
    drawImage() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
    save() {}, restore() {}, rotate() {}, scale() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
  }
  return { map: new YardMap(canvas, world), ctx, labels, points }
}

const local = { x: WEST+10, z: 15, yaw: .3 }
const lift = { type: 'lift', x: WEST+4, z: 8, yaw: Math.PI / 2 }

test('one continuous chart follows the coastal path, city roads and harbour approach', () => {
  const { map, ctx, labels } = chart(new World())
  assert.equal(ctx.canvas.width, 1500)
  assert.equal(ctx.canvas.height, 900)
  map.draw(local, {}, 1)
  assert.equal(labels.size, 0)
  const rgb = (x,z) => {
    const offset = (Math.floor(x*SCALE) + Math.floor(z*SCALE)*SIZE)*4
    return Array.from(map.image.data.subarray(offset,offset+3))
  }
  // The western shoreline bends with the stepped coastal wall. Check
  // both branches of the dirt trail where they meet the city grid.
  for (const z of [4,23,36,55,72,97,125,141]) {
    const edge = shore(z)
    const surf = rgb(edge-.125,z)
    assert.ok(surf[1] > 170 && surf[2] > 150)
    assert.ok(rgb(edge,z)[0] > 140)
    if (edge > 1) assert.ok(rgb(edge-1,z)[2] > rgb(edge-1,z)[0]+35)
    assert.ok(rgb(trail(z),z)[0] > 160)
    assert.ok(rgb(trail(z)-2.3,z)[0] > 160)
    assert.ok(rgb(trail(z)-3,z)[0] < 95)
  }
  for (const z of [77.75,112.25]) {
    assert.ok(rgb(WEST-.25,z)[0] > 160)
    assert.ok(rgb(WEST+.25,z+.5)[0] < 50)
  }
  // Sample the asphalt beside the dashed centre line along the smooth bend.
  for (const [x,z] of [[137,25.5],[142,27.5],[146,29.5],[147,29.5]]) {
    assert.ok(rgb(WEST+x,z+.5)[0] < 50)
  }
  assert.ok(rgb(WEST+142,24)[0] > 65)
  assert.ok(rgb(WEST+155,26.5)[0] > 65)
  assert.ok(rgb(WEST+160,29.5)[0] > 60)
  for(const [x,z] of [[201.25,36],[197,95],[180,140.25],[191,77.75]]) {
    assert.ok(rgb(x,z)[0]<50,'quay asphalt at '+[x,z])
  }
  assert.ok(rgb(203,112.25)[0]>60)
  const basin = EAST+31
  for (const [x,z] of [[WATERFRONT,110],[basin,QUAY]]) assert.ok(rgb(x,z)[0] > 145)
  const deep = rgb(basin,110)
  assert.ok(deep[2] > deep[0]+30)
  assert.ok(rgb(WATERFRONT+1,110)[1] > deep[1])
  assert.ok(rgb(basin,QUAY+1)[1] > deep[1])
  for (const z of [60.25,77.75,112.25]) assert.ok(rgb(basin,z)[0] < 50 && rgb(basin,z)[2] > 55)
})

test('the yard and city share landmarks, physical switches and the crew riding in vehicles', () => {
  const world = new World(SIZE, DEPTH)
  const { map, ctx, labels, points } = chart(world)
  world.track()
  const offset = EAST * SCALE
  const fixtures = { buttons: [
    { key:'hall', cell:[offset+203,11,201] },
    { key:'horn', cell:[offset+317,11,336] },
  ] }
  const level = { landmarks: [
    {x:34*SCALE, z:52*SCALE, title:'Hilltop Shelter'},
    {x:16*SCALE, z:15*SCALE, title:'Pine Ridge'},
    {x:13*SCALE, z:88*SCALE, title:'Birch Bay'},
    {x:16*SCALE, z:124*SCALE, title:'Dunes'},
    {x:WEST*SCALE+692, z:310, title:'Fountain Square'},
    {x:WEST*SCALE+1064, z:76, title:'Fish Market'},
    {x:WEST*SCALE+1088, z:314, title:'Crane'},
    {x:offset+165, z:322, title:'North Shipyard'},
    {x:offset+225, z:120, title:'Hall 07'},
    {x:offset+40, z:136, title:'Warehouse'},
    {x:offset+300, z:307, title:'Dock Office'},
  ] }
  const coop = { peers: new Map([['guest', { ...local, slot: 2, name: 'Rita' }]]) }
  const fleet = { vehicles: [lift, {...lift,x:EAST+16,z:33.75}, ...['hatch', 'van', 'pickup'].map((type, i) =>
    ({ type, x: WEST + 42 + i * 10, z: 52, yaw: i, driver: i === 1 ? 'guest' : null }))] }
  const draw = revision => map.draw(local, level, revision, coop, fleet, fixtures)
  draw(0)
  assert.ok(labels.has('FOUNTAIN SQUARE'))
  assert.equal(labels.get('Rita'), jackets[2])
  const metre = 816 * SCALE / DEPTH
  for (const v of fleet.vehicles) {
    const matches = points.filter(([x, y]) => x === v.x * metre && y === v.z * metre)
    assert.equal(matches.length, v.driver ? 2 : 1)
  }
  const x = SIZE-1, z = QUAY*SCALE-1
  world.set(x,84,z,M.Iron)
  world.set(...fixtures.buttons[0].cell,M.Leaf)
  world.set(...fixtures.buttons[1].cell,M.Tail)
  labels.clear()
  draw(1)
  assert.equal(map.id[x + z*SIZE], M.Iron)
  assert.equal(labels.get('HALL LIGHTS'), '#ffc02c')
  assert.equal(labels.get('HARBOR HORN'), '#ffc02c')
  for (const {title} of level.landmarks) assert.ok(labels.has(title.toUpperCase()),title)
  labels.clear()
  world.restore()
  draw(2)
  assert.equal(map.id[x + z*SIZE], M.Air)
  assert.ok(!labels.has('HALL LIGHTS'))
  assert.ok(!labels.has('HARBOR HORN'))
  assert.equal(ctx.uploads, 3)
})

test('city zoom follows the player, clips markers and pans to each corner without rebuilding relief',()=>{
  const world = new World(SIZE,DEPTH)
  const {map,ctx,labels} = chart(world)
  const buttons = ['organ','score','crane'].map((key,i)=>({key,cell:[WEST*SCALE+60+i*460,11,60+i*500]}))
  buttons.push({key:'horn',cell:[SIZE-60,11,228]})
  for (const {cell} of buttons) world.set(...cell,M.Tail)
  const draw = ()=>{
    labels.clear()
    map.draw(local,{},1,null,null,{buttons})
  }
  draw()
  assert.deepEqual([...labels.keys()],['ORGAN','SCOREBOARD','CRANE','HARBOR HORN'])
  map.zoomBy(1,local)
  map.zoomBy(1,local)
  draw()
  assert.deepEqual([...labels.keys()],['ORGAN'])
  map.pan(60,0)
  draw()
  assert.deepEqual([...labels.keys()],['HARBOR HORN'])
  map.pan(0,60)
  draw()
  assert.equal(labels.size,0)
  map.pan(-6,0)
  draw()
  assert.deepEqual([...labels.keys()],['CRANE'])
  map.reset()
  draw()
  assert.equal(labels.size,4)
  assert.equal(ctx.uploads,1)
})

test('a hillside edit redraws only its relief and propagates shadow across chunk boundaries', () => {
  const world = new World(192,192)
  for (let x=125; x<132; x++) world.box(x,0,20,1,x-112,8,M.Turf)
  world.box(80,0,80,68,19,68,M.Moss)
  world.set(89,159,89,M.Fir)
  world.track()
  const {map,ctx} = chart(world)
  const draw = revision => map.draw(local, {}, revision)
  const top = 120+120*world.width
  draw(0)
  assert.equal(map.id[top],M.Moss)
  assert.equal(map.height[top],19)
  const original = map.image.data.slice()
  // The two-metre contour crosses a smooth slope at the tile boundary.
  const contour = 4*(128+24*world.width)
  assert.ok(original[contour]+16 < original[contour+4])
  const layer = map.base
  world.set(120,12,120,M.Stone)
  draw(1)
  assert.equal(ctx.uploads,1)
  world.set(120,159,120,M.Birch)
  draw(2)
  assert.equal(map.height[top],160)
  assert.equal(ctx.uploads,2)
  assert.ok(ctx.region[2]<64 && ctx.region[3]<64)
  const shadow = 4*(153+153*world.width)
  assert.ok(map.image.data[shadow] < original[shadow])
  const fresh = chart(world).map
  fresh.draw(local,{},2)
  assert.deepEqual(map.image.data,fresh.image.data)
  world.restore()
  draw(3)
  assert.equal(map.base,layer)
  assert.deepEqual(map.image.data,original)
})

test('below one metre the chart follows the real tunnel network and only underground crew', () => {
  const world = new World()
  world.earth = new Earth(world)
  const g = frame(world,[])
  caves(g)
  sewers(g)
  const {map,ctx,labels,points} = chart(world)
  const player = { x:36,z:61.5,y:-4.5,yaw:0 }
  const coop = { peers:new Map([
    ['above',{...local,name:'Street',slot:1,y:0}],
    ['below',{...local,name:'Miner',slot:2,y:-4.5,x:90,z:77.75}],
  ]) }
  const level = {landmarks:[{x:1344,z:215,title:'Surface'}]}
  const cell = [550,4,50]
  world.set(...cell,M.Tail)
  world.track()
  const draw = () => {
    labels.clear()
    points.length=0
    map.draw(player,level,1,coop,{vehicles:[lift]},{buttons:[{key:'horn',cell}]})
  }
  draw()
  assert.equal(map.underground,true)
  assert.equal(map.base,undefined)
  for (const title of ['MINE ENTRANCE','SEWER STEPS','EAST DRAIN']) assert.equal(labels.get(title),'#ffc02c',title)
  for (const title of ['CRYSTAL GROTTO','ORE GALLERY','NORTH PUMP','SOUTH PUMP','CENTRAL JUNCTION']) {
    assert.ok(labels.has(title),title)
  }
  assert.equal(labels.get('Miner'),jackets[2])
  for (const title of ['Street','SURFACE','HARBOR HORN']) assert.ok(!labels.has(title))
  const metre=816*SCALE/DEPTH
  assert.ok(points.some(([x,z])=>x===player.x*metre && z===player.z*metre))
  assert.ok(!points.some(([x,z])=>x===lift.x*metre && z===lift.z*metre))
  const uploads=ctx.uploads
  map.zoomBy(1,player)
  map.zoomBy(1,player)
  draw()
  assert.ok(labels.has('CRYSTAL GROTTO'))
  assert.ok(!labels.has('EAST DRAIN'))
  map.pan(60,12)
  draw()
  assert.ok(!labels.has('CRYSTAL GROTTO'))
  assert.equal(ctx.uploads,uploads)
  map.reset()
  player.y=-1
  draw()
  assert.equal(map.underground,false)
  assert.ok(labels.has('SURFACE') && labels.has('HARBOR HORN'))
  assert.ok(!labels.has('NORTH PUMP'))
  player.y=-1.01
  draw()
  assert.equal(map.underground,true)
  assert.equal(ctx.uploads,uploads+1)
})

test('a new excavation changes only local map tiles and undo erases the hole', () => {
  const world=new World(224,160)
  world.earth=new Earth(world)
  world.box(102,-36,70,19,21,16,M.Air)
  // Two small voids stacked vertically cannot accommodate a standing player.
  world.box(106,-24,70,4,1,16,M.Stone)
  world.box(116,-15,70,4,15,16,M.Air)
  world.track()
  const {map,ctx,labels}=chart(world)
  const draw=()=>map.draw({x:14,y:-4.5,z:10,yaw:0},{},0)
  const tiles=new Map()
  ctx.putImageData=(image,x,z)=>{
    tiles.set(x+z*world.width,image.data.slice())
    ctx.uploads++
  }
  const pixel=(x,z)=>{
    const data=tiles.get((x&~31)+(z&~31)*world.width)
    const i=4*((x&31)+(z&31)*32)
    return data.slice(i,i+4)
  }
  draw()
  assert.equal(ctx.uploads,1)
  assert.equal(labels.size,0)
  const low=pixel(108,73), open=pixel(118,73), passage=pixel(112,73)
  assert.ok(passage[1]>low[1]+70 && passage[1]>passage[0]+70)
  assert.ok(open[0]>open[1] && open[0]>open[2]+100)
  assert.equal(pixel(101,73)[3],0)
  world.set(108,-24,73,M.Air)
  world.box(140,-14,78,3,14,3,M.Air)
  world.earth.dirty.clear() // The renderer may have uploaded both before Tab.
  draw()
  assert.equal(ctx.uploads,3)
  assert.deepEqual(pixel(108,73),passage)
  assert.ok(pixel(141,79)[0]>200)
  world.restore()
  draw()
  assert.equal(ctx.uploads,5)
  assert.deepEqual(pixel(108,73),low)
  assert.equal(pixel(141,79)[3],0)
})
