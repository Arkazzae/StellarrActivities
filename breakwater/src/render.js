import { buildMesh, createAtmosphere, createEngine, geometry, lookAt } from 'zorzajs'
import { quat, vec3 } from 'zorzajs/core'
import { layout, boxes, chunkCenter, localChunkMesh, emptyChunk, clusterMesh, wreckMesh, GLASS_MATERIAL, LOOSE_MATERIAL, LOOSE_GLASS,
  reflectionTile, writePalette, writeVehicle } from './mesh.js'
import { MeshDispatch } from './mesh-dispatch.js'
import { Occlusion } from './occlusion.js'
import { Wrecks } from './wrecks.js'
import { handFinish, paint as buildPaint, quay as buildQuay, sea as buildSea, sky } from './shaders.js'
import { SCALE, sheet as metals } from './world.js'
import { configureLens, graphicsDefaults, graphicsSupport, fireDetail, lightingCode, particleDensity, waterDetail } from './graphics.js'
import { buildExtension } from './extension.js'
import { beach } from './coast.js'
import { buildUnderground, underground, apron, bay } from './undercroft.js'
import { colors, linear, M } from './materials.js'
import { animateFitting, fittings, tools, pose, tips } from './tools.js'
import { createFieldVisuals, fieldHook, fieldMeshes } from './field-visuals.js'
import { createWeather, weatherKinds } from './weather.js'
import { drawCables } from './cables.js'
import { createContact, contactKinds } from './contact.js'
import { crewMeshes, drawCrew } from './crew.js'
import { createDust, debrisKinds } from './dust.js'
import { createFlames, fireKinds, flameHook, flameMesh, hazeHook, smokeVolume, SMOKE, FLAME } from './flames.js'
import { createTorch, torchKinds, jetHook, jetMesh } from './torch.js'

const impactKinds = [
  {name:'dust',maxEmitters:3,capacity:90,texture:SMOKE,sheet:{columns:8,rows:8,fps:0},shape:{kind:'sphere',radius:.16},
    speed:[.25,2.1],spread:2.6,gravity:[.17,.2,0],drag:2.1,rotation:[0,6.28],spin:[-.8,.8],life:[.45,1.35],size:[.24,.6],
    sizeOverLife:[[0,.35],[.3,1.1],[1,2.1]],lit:true,soft:.12,blend:'premultiplied',
    color:[[0,.56,.46,.36,0],[.08,.52,.44,.35,.55],[.4,.44,.39,.33,.3],[1,.38,.35,.32,0]]},
  {name:'sparks',maxEmitters:3,capacity:120,life:[.1,.42],align:'velocity',stretch:.033,
    speed:[1,6],spread:2.5,size:[.012,.034],gravity:[0,-10,0],
    color:[[0,28,12,2,1],[.5,12,3,.1,.7],[1,5,.3,0,0]]},
]
const terrain = {
  weathered:0, hardware:1, ground:2, water:3, sky:4, chips:5, field:6, flame:7, hand:9, jet:10, soil:11,
}
const walls = [terrain.weathered,GLASS_MATERIAL,LOOSE_MATERIAL,LOOSE_GLASS]
function surfaceMaterials(paint,loose,quay,sea) {
  const materials = [
    {hook:paint.name,hookTextures:{yardField:0}}, {metallic:0.29,roughness:0.48},
    {hook:quay.name,hookTextures:{yardField:0}},
    {hook:sea.name}, {hook:sky.name,unlit:true,doubleSided:true,fog:false},
    {roughness:0.8}, {hook:fieldHook.name,alphaMode:'blend',unlit:true,doubleSided:true},
    {hook:flameHook.name,hookTextures:{flameSheet:FLAME},alphaMode:'blend',unlit:true,doubleSided:true,fog:false},
  ]
  materials[GLASS_MATERIAL] = {...materials[terrain.weathered],alphaMode:'blend'}
  materials[terrain.hand] = {hook:handFinish.name}
  materials[terrain.jet] = {hook:jetHook.name,alphaMode:'blend',unlit:true,doubleSided:true}
  materials[terrain.soil] = {hook:underground.name}
  materials[LOOSE_MATERIAL] = {hook:loose.name,hookTextures:{yardField:0}}
  materials[LOOSE_GLASS] = {...materials[LOOSE_MATERIAL],alphaMode:'blend'}
  return materials
}
function primitive(name, shape, material) {
  return buildMesh({name, ...shape, material})
}
function makeLights({lights}) {
  return [
    {kind:'directional',direction:[0.74,-0.56,-0.38],intensity:4.7,color:[1,0.772,0.51],
      castShadows:true,shadow:{distance:47,cascades:3,split:0.38,normalBias:1.15,depthBias:0.35}},
    {kind:'spot',position:[0,0,0],direction:[0,0,-1],innerAngle:.24,outerAngle:.54,range:16,
      color:[1,0.915,0.77],intensity:0,castShadows:true},
    ...lights.map(({x,y,z,range,color}) => ({
      kind:'point', position:[x,y,z], color:linear(color), range, intensity:0.5*range*range,
    })),
  ]
}

// Pipelines for the pieces of a collapse have to exist before the first one.
function skinnedSeed() {
  return wreckMesh({name:'wreck0',cells:[0,1],ids:[M.Brick,M.Glass],sizes:[2],origin:[0,0,0],width:8,plane:64})
}

// Keep light fixtures tied to their luminous cells. Remove their influence
// on the next geometry revision when the last piece has fallen.
function fixtureCells(world, {x,y,z}) {
  const cells = []
  for (let j=-2;j<=6;j++) for (let i=-3;i<=3;i++) for (let k=-3;k<=3;k++) {
    const p = [Math.floor(8*x)+i,Math.floor(8*y)+j,Math.floor(8*z)+k]
    if (world.get(...p)===M.Lamp) cells.push(p)
  }
  return cells
}

function priority(world,eye,queue,revision) {
  const close=[], oldest=queue.values().next().value
  for(const key of queue) {
    const [x,y,z]=chunkCenter(world,key)
    const d=(x-eye[0])**2+(y-eye[1])**2+(z-eye[2])**2
    if(d<32*32) close.push({key,d})
  }
  close.sort((a,b)=>a.d-b.d)
  const keys=close.map(c=>c.key)
  if(oldest!==undefined) keys.splice(revision%3 ? 1 : 0,0,oldest)
  return new Set(keys.concat([...queue]))
}

// The packed file goes to the engine, which decodes it off the main thread.
async function sheet(name) {
  const response=await fetch(new URL('fx/'+name+'.webp',document.baseURI))
  if(!response.ok) throw new Error('Could not load '+name+' ('+response.status+')')
  return {name,usage:'color',mime:'image/webp',bytes:new Uint8Array(await response.arrayBuffer())}
}

const frame = () => new Promise(resolve=>requestAnimationFrame(resolve))

// The first picture of the city. Workers mesh it in parallel. Where they are
// not allowed, the same tiles are built here between progress updates.
async function buildCity(world,jobs,atlas,pixels,progress) {
  const meshes=new Array(world.chunkCount), {atlasWidth,tileXY}=atlas, keys=[]
  const offset=k=>{ const {x,y}=tileXY(k); return 4*(x+y*atlasWidth) }
  for(let k=0;k<world.chunkCount;k++) {
    if(world.built && !world.built.has(k) && !world.edits.has(k)) meshes[k]=emptyChunk(k)
    else keys.push(k)
  }
  const column=k=>k%world.columns+world.columns*(Math.floor(k/world.columns)%world.rows)
  keys.sort((a,b)=>column(a)-column(b) || a-b)
  const total=keys.length
  let done=0, sent=0, shown=performance.now()
  const show=async()=>{
    if(performance.now()-shown<95) return
    progress(15+Math.round(52*done/total))
    await frame()
    shown=performance.now()
  }
  while(done<total && !jobs.disabled) {
    while(sent<total && jobs.batches.length<3 && jobs.submit(keys.slice(sent,sent+42))) sent+=42
    if(jobs.disabled) break
    const batch=jobs.take()
    if(!batch) { await new Promise(resolve=>{jobs.wake=resolve}); continue }
    for(const {key,mesh,pixels:tile} of batch.results) {
      meshes[key]=mesh
      const at=offset(key)
      for(let y=0;y<32;y++) pixels.set(tile.subarray(128*y,128*y+128),at+4*atlasWidth*y)
      done++
    }
    jobs.published=batch.serial
    await show()
  }
  jobs.wake=null
  for(const k of keys) if(!meshes[k]) {
    meshes[k]=localChunkMesh(world,k)
    reflectionTile(world,k,pixels,atlasWidth,offset(k))
    done++
    await show()
  }
  return meshes
}

export async function makeView(canvas, game, progress, preferences=graphicsDefaults) {
  const {world, level, site} = game
  const {chunkCount:CHUNKS} = world
  const width = world.width/SCALE, depth = world.depth/SCALE
  const atlas = layout(world), {atlasHeight,atlasWidth,tileXY} = atlas
  const jobs = new MeshDispatch(world)
  const paint = buildPaint(world), loose = buildPaint(world,true), quay = buildQuay(world), sea = buildSea(site)
  const materials = surfaceMaterials(paint,loose,quay,sea)
  const options = new URLSearchParams(location.search)
  const backend = options.get('backend') || 'auto'
  const engine = await createEngine(canvas,{tier:'high',backend})
  const camera = engine.createCamera({near:0.025})
  const support = graphicsSupport(engine)
  const graphics = {...graphicsDefaults}
  const controls = Object.keys(graphics)
  for (const id of controls) graphics[id] = preferences[id] ?? graphics[id]
  const exposure = configureLens(engine,camera,graphics,support)
  const pixels = new Uint8Array(atlasWidth*atlasHeight*4)
  writePalette(pixels,atlas)
  const fleet=game.fleet
  function nearest(x,z) {
    let closest, distance=Infinity
    for(const car of fleet.vehicles) {
      const d=(x-car.x)**2+(z-car.z)**2
      if(car.voxels.length && d<distance) { closest=car; distance=d }
    }
    return closest ?? game.lift
  }
  let reflected=nearest(level.spawn.x,level.spawn.z)
  const strip={x:0,y:atlas.liftRow,width:atlasWidth,height:atlasHeight-atlas.liftRow}
  const stripPixels=new Uint8Array(strip.width*strip.height*4)
  writeVehicle(reflected.voxels,pixels,atlas)
  jobs.start()
  const sheets = Promise.all([sheet('smoke'),sheet('flame')])
  const meshes = await buildCity(world,jobs,atlas,pixels,progress)
  // Keep the original meshes for a restart after a large burn. Reuse
  // their immutable vertex buffers only while the whole map is pristine.
  // A late join can start with an already edited district.
  const pristine=world.edits.size ? null : meshes.slice()
  world.dirty.clear()
  const spawnUnderground=buildUnderground(world,meshes,terrain)
  meshes.push(
    ...(site.apron ? [beach(terrain.ground,false,site.apron),apron(terrain.ground,site)] : []),
    bay(terrain.water,site),
    primitive('sky',geometry.sphere(620,32,20),terrain.sky),
    primitive('chip',geometry.box(),terrain.chips),
    primitive('wire',geometry.box(.079,.079,1.04),terrain.chips),
    flameMesh(terrain.flame), jetMesh(terrain.jet), skinnedSeed(), ...fieldMeshes(terrain.field),
    ...tools.map((parts,i)=>boxes('tool'+i,parts,terrain.hand)),
    ...Object.entries(fittings).map(([i,f])=>boxes('fit'+i,f.parts,terrain.hardware)),
  )
  if (game.coop) meshes.push(...crewMeshes())
  const cars=fleet.vehicles.map((body,i)=>{
    const label='car'+i, index=meshes.length
    meshes.push(clusterMesh(body.voxels,label))
    return {body,index,label,version:body.revision}
  })
  const extension = await buildExtension(meshes,async value=>{
    progress(value)
    await frame()
  },level.surroundings)
  const lights = makeLights(level)
  const fixtures = level.lights.map(lamp=>fixtureCells(world,lamp))
  // The lens position and beam intensity both follow the surviving lamps.
  const beams=[]
  for(let i=0;i<(game.coop?4:1);i++) {
    beams.push({index:lights.length,power:0})
    lights.push({kind:'spot',position:[0,-10,0],direction:[0,0,-1],innerAngle:.24,outerAngle:.58,
      range:13,color:[1,.88,.68],intensity:0})
  }
  const hotLight = lights.length
  lights.push({kind:'point',position:[0,-10,0],range:1.12,intensity:0})
  const fireLight = lights.length
  for(let i=0;i<5;i++) lights.push({kind:'point',position:[0,-25,0],color:[1,.34,.075],range:5,intensity:0})
  progress(76)
  // Haze that hangs between the houses and thins out above the roofs.
  const air = createAtmosphere({
    position:[width/2,15,depth/2],halfSize:[width/2+4,17,depth/2+4],size:{width:Math.min(56,Math.ceil(width/2)),height:12,depth:Math.min(36,Math.ceil(depth/2))},
    medium:{extinction:.021,scattering:[.96,.84,.69],anisotropy:.24},
    cloudBase:9,cloudTop:32,fog:.62,coverage:.26,wind:[.55,.18],detailSize:21,budget:2016,
    sun:{kind:'directional',direction:lights[0].direction,intensity:lights[0].intensity},localLightSteps:4,
  })
  const smoke = smokeVolume()
  const scene = await engine.createScene({
    meshes, materials, lights,
    textures:[{usage:'orm',editable:true,image:{width:atlasWidth,height:atlasHeight,data:pixels},mipmaps:false},...await sheets],
  },{
    editable:true, dynamicCapacity:CHUNKS+world.layer+1900, maxLights:Math.max(32,lights.length+4),
    hooks:[paint,loose,quay,sea,sky,flameHook,handFinish,jetHook,fieldHook,underground],
    fog:{density:0.012,color:[0.93,0.75,0.52]},
    ambient:{sky:[0.76,0.84,1],ground:[0.66,0.49,0.35],intensity:0.85},
    particles:[...impactKinds,...weatherKinds,...fireKinds,...torchKinds,...contactKinds,...debrisKinds],
    volumes:[{...air.volume,name:'air'},smoke],
    screen:hazeHook,
  })
  progress(96)
  scene.envIntensity = 0.21
  scene.exposure = exposure
  const precipitation = createWeather(scene,world)
  const fire = createFlames(scene,game,fireLight,smoke)
  const nozzle = createTorch(scene)
  const contact = createContact(scene,hotLight)
  const clouds = createDust(scene)
  const cables = drawCables(scene,game)
  const effects=createFieldVisuals(scene,game)
  const crew = game.coop && drawCrew(scene,game.coop,fleet,effects.beam)
  if (site.apron) for (const name of ['apron','beach']) scene.add(name,{castShadows:false})
  for(const {name,position} of extension) scene.add(name,{position})
  const soil=spawnUnderground(scene)
  const water = scene.add('sea',{position:[0,-.65,0],castShadows:false})
  scene.add('sky',{position:[width/2,0,depth/2],castShadows:false})
  for(const car of cars) car.object=scene.add('fall'+car.label)
  // Empty slots stay editable, but do not submit any geometry or shadows.
  const lots = new Map()
  const occlusion = options.get('occlusion')==='0' ? null : new Occlusion(world)
  // The dynamic culling sphere is centred at the instance position.
  // Vertices stay within ±2 m of that point, even on a remote roof.
  const occupiedChunk = mesh => mesh.aabbMax[1]>-10
  const spawnChunk = k => lots.set(k,scene.add(k,{position:chunkCenter(world,k)}))
  for (let i=0;i<CHUNKS;i++) if (occupiedChunk(meshes[i])) spawnChunk(i)
  const held = tools.map((_,i)=>scene.add('tool'+i,{castShadows:false,visible:false}))
  const moving = tools.map((_,i)=>fittings[i] && scene.add('fit'+i,{castShadows:false,visible:false}))
  const partRotation = quat.create(), arm = vec3.create()
  const spin = {speed:0,angle:0}
  function setTool(i,visible) {
    if (i<0) return
    held[i].visible=visible
    if (moving[i]) moving[i].visible=visible
  }
  function heldPart(i,t,position,q,scale,dt) {
    move(held[i],position,q,scale)
    const {params}=scene.materials[terrain.hand]
    params.originScale=[...position,1/scale]
    params.invRot=[-q[0],-q[1],-q[2],q[3]]
    params.kind=i
    if (!fittings[i]) return
    animateFitting(i,t,dt,spin,arm,partRotation)
    quat.mul(partRotation,q,partRotation)
    vec3.transformQuat(arm,arm,q)
    move(moving[i],position.map((v,k)=>v+arm[k]*scale),partRotation,scale)
  }
  const powder = Array.from({length:3},()=>scene.addEmitter('dust')), hot = powder.map(()=>scene.addEmitter('sparks'))
  let strikes = 0
  let density = particleDensity[graphics.particles]
  function fracture(point,id,count,landing) {
    clouds.burst(point,id,count,landing,density)
  }
  function crack(point,id,faces) {
    clouds.crack(point,id,faces,density)
  }
  function impact(point, id, count, cut) {
    if(count>135) fracture(point,id,count,false)
    const turn=strikes++%powder.length
    powder[turn].position.set(...point)
    powder[turn].burst(Math.ceil(density*Math.min(20,Math.sqrt(count)*1.1)))
    if (cut || metals.has(id)) {
      hot[turn].position.set(...point)
      hot[turn].burst(Math.ceil(density*(cut?22:9)))
    }
  }
  // Everything that changed the city in one frame is published by one scene
  // edit: rebuilt tiles, their reflections and the pieces that broke away.
  let busy = false, revision = 0
  const wrecks = new Wrecks(scene,world,jobs)
  const tile = new Uint8Array(32*32*4)
  const chips = []
  const rotation = quat.create(), viewRotation = quat.create(), offset = vec3.create()
  function move(object,p,q,scale) {
    object.position.set(p[0],p[1],p[2])
    object.quaternion.set(q[0],q[1],q[2],q[3])
    object.scale=scale
  }
  function place(object, {x,y,z,rx,ry,rz}, scale = 1) {
    quat.fromEuler(rotation,rx,ry,rz)
    object.position.set(x,y,z)
    object.quaternion.set(rotation[0],rotation[1],rotation[2],rotation[3])
    object.scale=scale
  }
  function drawChips() {
    const parts = world.particles
    const count = Math.ceil(parts.length*density)
    while (chips.length < count) chips.push(scene.add('chip',{castShadows:false}))
    for (let i=0;i<chips.length;i++) {
      const p = i<count ? parts[i] : null, chip = chips[i]
      if (chip.shown !== !!p) chip.visible = chip.shown = !!p
      if (!p) continue
      place(chip,p,p.size)
      if (chip.coat !== p.id) chip.tint = [...colors[chip.coat = p.id],1]
    }
  }
  // Hand the damage to the workers. A section that broke off travels with
  // the tiles it was cut from, the rest follows from near to far.
  function dispatch(eye) {
    const fresh = wrecks.waiting.filter(job=>!job.sent)
    const dug = world.earth.dirty.size>0 || world.earth.surfaceChanged
    if (jobs.disabled || jobs.batches.length>=3 || (!fresh.length && !world.dirty.size && !dug)) return
    if (pristine && !world.edits.size && world.dirty.size) return
    const keys = new Set(), wanted = new Set()
    for (const job of fresh) wrecks.tiles(job,wanted)
    for (const k of wanted) if (world.dirty.has(k)) keys.add(k)
    const room = 10*jobs.size
    if (keys.size<room) for (const k of priority(world,eye,world.dirty,revision)) {
      if (keys.size>=room) break
      if (!jobs.pending.has(k)) keys.add(k)
    }
    if (!keys.size && !fresh.length && !dug) return
    for (const job of fresh) job.sent = true
    if (!jobs.submit([...keys],fresh,soil.jobs(8))) for (const job of wrecks.waiting) job.sent = false
  }
  function publish(eye) {
    if (busy) return
    const moving = game.driving ?? nearest(eye[0],eye[2])
    const changed = cars.filter(c=>c.body.revision!==c.version)
    const restore = pristine && !world.edits.size && world.dirty.size>0
    const dug = world.earth.dirty.size>0 || world.earth.surfaceChanged
    const alone = jobs.disabled && (world.dirty.size || wrecks.waiting.length || dug)
    const batch = restore ? null : jobs.take()
    if (!batch && !restore && !alone && !changed.length && reflected===moving && wrecks.released.length<12) return
    const edit = scene.edit()
    const commitUnderground=soil.apply(edit,restore || alone ? soil.build() : batch?.results.filter(r=>r.ground) ?? [])
    for (const car of changed) {
      edit.replaceMesh(car.index,clusterMesh(car.body.voxels,car.label))
      car.version=car.body.revision
    }
    if (moving!==reflected || changed.some(c=>c.body===moving)) {
      stripPixels.fill(0)
      writeVehicle(moving.voxels,stripPixels,{...atlas,liftRow:0})
      edit.writeTextureRegion(0,strip,stripPixels)
    }
    const lotsChanged=[], arrived=[]
    let serial = batch?.serial ?? 0
    function replace(k,mesh,pixels) {
      const occupied=occupiedChunk(mesh)
      if (occupied || lots.has(k)) edit.replaceMesh(k,mesh)
      if (occupied!==lots.has(k)) lotsChanged.push([k,occupied])
      edit.writeTextureRegion(0,tileXY(k),pixels)
    }
    if (batch) for (const {key,wreck,ground,mesh,pixels} of batch.results) {
      if (ground) continue
      if (key!==undefined) { replace(key,mesh,pixels); continue }
      const job = wrecks.waiting.find(j=>j.id===wreck)
      if (job) { wrecks.stage(edit,job,mesh); arrived.push(job) }
    }
    if (restore || alone) {
      // No workers, or a new round that puts the first meshes back.
      serial = ++jobs.serial
      const deadline = performance.now()+(restore?6:4)
      let built = 0
      for (const job of wrecks.waiting) {
        if (restore || (built++ && performance.now()>=deadline)) break
        wrecks.stage(edit,job,wreckMesh({...job,width:world.width,plane:world.plane}))
        arrived.push(job)
      }
      for (const k of restore ? world.dirty : priority(world,eye,world.dirty,revision)) {
        if (built && performance.now()>=deadline) break
        world.dirty.delete(k)
        built++
        reflectionTile(world,k,tile)
        replace(k,restore ? pristine[k] : localChunkMesh(world,k),tile)
      }
    }
    if (wrecks.released.length) edit.release({meshes:wrecks.released.splice(0)})
    busy = true
    edit.commit().then(() => {
      if (serial) jobs.published = Math.max(jobs.published,serial)
      for (const job of arrived) {
        if (wrecks.waiting.includes(job)) wrecks.show(job)
        else wrecks.released.push(job.mesh)
      }
      commitUnderground()
      reflected=moving
      occlusion?.committed()
      if (jobs.pending.size) occlusion?.invalidate(jobs.pending.keys())
      for(const [k,occupied] of lotsChanged) {
        if(occupied) spawnChunk(k)
        else {
          if (occlusion) occlusion.hidden[k]=0
          lots.get(k).remove()
          lots.delete(k)
        }
      }
      revision++
      for (let i=0;i<fixtures.length;i++) {
        const on = !game.fixtures.disabled(i) && (!fixtures[i].length || fixtures[i].some(p=>world.get(...p)===M.Lamp))
        if (lit[i]!==on) scene.lights[2+i].set({intensity:(lit[i]=on) ? lights[2+i].intensity : 0})
      }
      busy = false
    }).catch(game.error)
  }
  const lit = []
  function param(ids,name,value) {
    for (const id of ids) scene.materials[id].params[name] = value
  }

  let flash = 0, previousTool = -1, climate, hotPoint = [0,0,0], heat = 0, breeze = 0
  function applyGraphics(config) {
    if (!controls.some(id=>config[id]!=null && config[id]!==graphics[id])) return support
    for (const id of controls) graphics[id] = config[id] ?? graphics[id]
    scene.exposure = configureLens(engine,camera,graphics,support)
    density = particleDensity[graphics.particles]
    // Re-publish the light descriptors and hook parameters on the next
    // draw, including when a flashlight is already on in a paused scene.
    climate = undefined
    flash = -1
    return support
  }
  function draw(state,weather='clear',dt=0) {
    const {eye,dir,yaw,pitch,tool,showTool,torch} = state
    if (climate !== weather) {
      climate = weather
      const clear = weather === 'clear'
      const dusk = weather === 'dusk'
      const {direction,intensity,color}=dusk ? {direction:[.2,-.168,1],intensity:1.74,color:[1,.34,.12]} :
        {...lights[0],...(clear ? {} : {intensity:1.45,color:[.74,.83,1]})}
      scene.lights[0].set({direction,intensity,color,castShadows:graphics.shadows!=='off'})
      scene.volumes.air.medium={...air.volume.medium,extinction:site.haze*(clear?.021:dusk?.026:.05)}
      scene.fog.density = (.4+.6*site.haze)*(clear?.0094:dusk?.014:weather==='rain'?.023:.033)
      scene.fog.color.set(clear?[.93,.75,.52]:dusk?[.245,.145,.17]:[.57,.65,.71])
      scene.ambient.intensity = dusk?.42:.85
      scene.ambient.sky.set(dusk?[.39,.53,.98]:[.76,.84,1])
      scene.ambient.ground.set(dusk?[.43,.22,.21]:[.66,.49,.35])
      scene.envIntensity = dusk?.095:.21
      water.tint=dusk?[.73,.54,.81,1]:[1,1,1,1]
      param([terrain.sky],'overcast',clear?0:1)
      param([terrain.sky,terrain.water],'dusk',dusk?1:0)
      param([terrain.ground,...walls],'lighting',lightingCode(weather,graphics))
      param([terrain.water],'overcast',clear||dusk?0:1)
      param([terrain.water],'detail',waterDetail[graphics.water])
      engine.cut()
    }
    const live = dt*scene.particles.timeScale
    precipitation(weather,eye,live,density)
    air.update(breeze+=live,scene,0)
    const front=fire.update(eye,live,yaw,pitch,fireDetail[graphics.fire],density)
    param([terrain.ground],'firePos',front && front.d<40 ?
      [front.x,front.y+.4,front.z,Math.min(1.5,.4*front.power)*(.87+.13*Math.cos(state.time*28))] : [0,0,0,0])
    const spraying = game.spraying && (tool===3 || tool===4)
    const aimed = game.spraying && (spraying || tool===8) ? game.target() : null
    const hot = aimed && tool!==4 ? aimed : null
    const point = hot ? hot.point.map((v,i)=>v+.058*hot.normal[i]) : null
    if (hot) { hotPoint = hot.point; heat = 1 }
    else heat = Math.max(0,heat-live*.72)
    param(walls,'hotSpot',[...hotPoint,heat])
    contact.update(point,live)
    clouds.exhaust(fleet.vehicles,live)
    clouds.update(live,game.fixtures.steam?level.steam:null)
    cables()
    crew?.(dt)
    lookAt(camera,...eye,eye[0]+dir[0],eye[1]+dir[1],eye[2]+dir[2])
    const roll = state.roll || 0
    vec3.transformQuat(camera.up,[0,1,0],quat.fromYawPitchRoll(viewRotation,-yaw,pitch,roll))
    param([terrain.ground,...walls],'vehicle',[reflected.x,reflected.z,Math.sin(reflected.yaw),Math.cos(reflected.yaw)])
    if (engine.post.depthOfField) {
      // The centre and four nearby sightlines keep the lens from hunting
      // when the crosshair passes over a thin edge, a cable or a gap.
      const depths = []
      for (let i=0;i<5;i++) {
        const a = i*2.399963, r = .012*Math.sqrt(i)
        const ray = [dir[0]+r*Math.cos(a)*Math.cos(yaw),dir[1]+r*Math.sin(a),dir[2]+r*Math.cos(a)*Math.sin(yaw)]
        depths.push(world.ray(eye,ray,50)?.distance ?? 50)
      }
      const focus = Math.max(.42,depths.sort((a,b)=>a-b)[2])
      engine.post.focusDistance += (focus-engine.post.focusDistance)*(1-Math.exp(-11*dt))
    }
    // Reduce spill off close walls and keep the held tool out of the cone.
    const distance = torch ? world.ray(eye,dir,6)?.distance ?? 6 : 0
    const power = torch ? Math.min(24,.16+distance*distance*.83) : 0
    if (Math.abs(power-flash)>.12 || (!power && flash)) {
      flash = power
      scene.lights[1].set({intensity:flash,castShadows:graphics.shadows==='high'})
    }
    if (torch) {
      const advance=Math.min(.48,distance*.3)
      scene.lights[1].position.set(eye[0]+advance*dir[0],eye[1]+advance*dir[1],eye[2]+advance*dir[2])
      scene.lights[1].direction.set(...dir)
    }
    let lamp=0
    for(const {object,body} of cars) {
      place(object,body)
      if(!body.driving || !body.power || !body.beam) continue
      const slot=beams[lamp++], intensity=body.beam*38, light=scene.lights[slot.index]
      if(intensity!==slot.power) light.intensity=slot.power=intensity
      const [f,h,r]=body.lightOrigin, [x,z]=body.point(f+.26,r)
      light.position.set(x,h,z)
      light.direction.set(Math.sin(body.yaw),-.108,-Math.cos(body.yaw))
    }
    for(;lamp<beams.length;lamp++) {
      const slot=beams[lamp]
      if(!slot.power) continue
      scene.lights[slot.index].intensity=slot.power=0
    }
    const active = showTool ? tool : -1
    if (previousTool !== active) {
      setTool(previousTool,false)
      setTool(active,true)
      spin.speed = 0
      previousTool = active
    }
    if (showTool) {
      const hand = pose(tool,state)
      quat.fromEuler(rotation,...hand.rotation,'ZYX')
      quat.mul(rotation,viewRotation,rotation)
      // Keep the grip anchored to the bottom of the view as FOV changes.
      const zoom = Math.tan(camera.fovY/2)/Math.tan(34*Math.PI/180)
      hand.position[0] *= zoom
      hand.position[1] *= zoom
      vec3.transformQuat(offset,hand.position,viewRotation)
      // Scale the model and its distance equally to keep it clear of walls.
      const k = 0.23
      const position = eye.map((v,i)=>v+k*offset[i])
      heldPart(tool,state.phase,position,rotation,k*.8,live)
      if(spraying) nozzle.spray(state,position,rotation,k*.8,live,aimed)
      if((tool===7 || tool===8) && game.spraying) {
        vec3.transformQuat(offset,tips[tool],rotation)
        effects.beam(game.localId,position.map((v,i)=>v+k*.8*offset[i]))
      }
    }
    if(!spraying || !showTool || tool!==3) nozzle.off()
    effects.update(live,yaw,pitch)
    if (world.dirty.size) occlusion?.invalidate(world.dirty)
    drawChips()
    wrecks.collect()
    dispatch(eye)
    publish(eye)
    // The solver runs on every other tick of the game clock.
    wrecks.update(live,((world.beat?0:1)+game.clock.fraction)/2)
    occlusion?.update(eye,lots)
  }
  function resize() {
    const {clientWidth:w,clientHeight:h} = canvas
    engine.resize(w,h,Math.min(devicePixelRatio,1.5,1920/w,1200/h))
  }
  resize()
  window.addEventListener('resize',resize)
  function reset() {
    jobs.stop()
    wrecks.reset()
    effects.reset()
    fire.reset()
    nozzle.reset()
    contact.reset()
    clouds.reset()
    heat = 0
    spin.angle = 0
  }
  return {engine,scene,camera,impact,fracture,crack,pulse:effects.pulse,draw,resize,reset,applyGraphics,
    get revision(){return revision}, get culledChunks(){return occlusion?.culled ?? 0}}
}
