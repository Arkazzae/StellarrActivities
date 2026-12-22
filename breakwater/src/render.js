import { buildMesh, createEngine, geometry, lookAt } from 'zorzajs'
import { quat, vec3 } from 'zorzajs/core'
import { layout, boxes, chunkCenter, localChunkMesh, emptyChunk, clusterMesh, GLASS_MATERIAL, reflectionTile, writePalette, writeVehicle } from './mesh.js'
import { MeshDispatch } from './mesh-dispatch.js'
import { Occlusion } from './occlusion.js'
import { handFinish, paint as buildPaint, quay as buildQuay, sea, sky } from './shaders.js'
import { SCALE } from './world.js'
import { EXTENSION, WEST } from './geography.js'
import { configureLens, graphicsDefaults, graphicsSupport, fireDetail, lightingCode, particleDensity, waterDetail } from './graphics.js'
import { buildExtension } from './extension.js'
import { beach } from './coast.js'
import { buildUnderground, underground, apron, bay } from './undercroft.js'
import { colors, linear, M } from './materials.js'
import { animateFitting, fittings, tools, pose, tips } from './tools.js'
import { createFieldVisuals, fieldHook, fieldMeshes } from './field-visuals.js'
import { createWeather, weatherKinds } from './weather.js'
import { billowMesh, billowHook } from './billows.js'
import { drawCables } from './cables.js'
import { createContact, contactKinds } from './contact.js'
import { crewMeshes, drawCrew } from './crew.js'
import { createDust, debrisKinds } from './dust.js'
import { createCombustion, smokeVolume, combustionKinds, billows, jetHook, jetMesh } from './combustion.js'

const FALLING = 64
const dust = {
  name:'dust', maxEmitters:1, capacity:460, shape:{kind:'sphere',radius:0.23},
  speed:[0.18,2.1], spread:2.6, gravity:[0.17,0.3,0], drag:2,
  spin:[-1,1], life:[0.35,1.35], size:[0.19,0.75], sizeOverLife:[[0,0.3],[0.3,1],[1,1.65]],
  color:[[0,0.62,0.48,0.33,0.35],[0.35,0.39,0.33,0.26,0.21],[1,0.24,0.23,0.2,0]],
  blend:'premultiplied', sort:true,
}
const sparks = {
  name:'sparks', maxEmitters:1, capacity:200, life:[0.1,0.42], align:'velocity', stretch:0.033,
  speed:[1,6], spread:2.5, size:[0.012,0.034], gravity:[0,-10,0],
  color:[[0,28,12,2,1],[0.5,12,3,0.1,0.7],[1,5,0.3,0,0]],
}
const terrain = {
  weathered:0, hardware:1, ground:2, water:3, sky:4, chips:5, field:6, billow:7, hand:9, jet:10, soil:11,
}
function surfaceMaterials(paint,quay) {
  const materials = [
    {hook:paint.name,hookTextures:{yardField:0}}, {metallicFactor:0.29,roughnessFactor:0.48},
    {hook:quay.name,hookTextures:{yardField:0}},
    {hook:sea.name}, {hook:sky.name,unlit:true,doubleSided:true,fog:false},
    {roughnessFactor:0.8}, {hook:fieldHook.name,alphaMode:'blend',unlit:true,doubleSided:true},
    {hook:billowHook.name,alphaMode:'blend',roughnessFactor:1},
  ]
  materials[GLASS_MATERIAL] = {...materials[terrain.weathered],alphaMode:'blend'}
  materials[terrain.hand] = {hook:handFinish.name}
  materials[terrain.jet] = {hook:jetHook.name,alphaMode:'blend',unlit:true,doubleSided:true}
  materials[terrain.soil] = {hook:underground.name}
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

export async function makeView(canvas, game, progress, preferences=graphicsDefaults) {
  const {world, level} = game
  const {chunkCount:CHUNKS} = world
  const width = world.width/SCALE, depth = world.depth/SCALE
  const atlas = layout(world), {atlasHeight,atlasWidth,tileXY} = atlas
  const paint = buildPaint(world), quay = buildQuay(world)
  const materials = surfaceMaterials(paint,quay)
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
  const meshes = []
  let nextPaint=performance.now()+95
  for (let k=0;k<CHUNKS;k++) {
    if (world.built && !world.built.has(k) && !world.edits.has(k)) {
      meshes.push(emptyChunk(k))
      continue
    }
    meshes.push(localChunkMesh(world,k))
    const {x,y} = tileXY(k)
    reflectionTile(world,k,pixels,atlasWidth,4*(x+y*atlasWidth))
    if (performance.now()>=nextPaint) {
      progress(15+Math.round(52*(k+1)/CHUNKS))
      await new Promise(resolve => requestAnimationFrame(resolve))
      nextPaint=performance.now()+95
    }
  }
  // Keep the original meshes for a restart after a large burn. Reuse
  // their immutable vertex buffers only while the whole map is pristine.
  // A late join can start with an already edited district.
  const pristine=world.edits.size ? null : meshes.slice()
  world.dirty.clear()
  for (let i=0;i<FALLING;i++) meshes.push(clusterMesh([],i))
  const spawnUnderground=buildUnderground(world,meshes,terrain)
  meshes.push(
    beach(terrain.ground,false,EXTENSION), apron(terrain.ground),
    bay(terrain.water),
    primitive('sky',geometry.sphere(620,32,20),terrain.sky),
    primitive('chip',geometry.box(),terrain.chips),
    primitive('wire',geometry.box(.079,.079,1.04),terrain.chips),
    billowMesh(terrain.billow), jetMesh(terrain.jet), ...fieldMeshes(terrain.field),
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
    await new Promise(resolve=>requestAnimationFrame(resolve))
  })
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
  progress(76)
  const scene = await engine.createScene({
    meshes, materials, lights,
    textures:[{usage:'orm',editable:true,image:{width:atlasWidth,height:atlasHeight,data:pixels},mipmaps:false},billows()],
  },{
    editable:true, stretch:['jet','linkBeam'], dynamicCapacity:CHUNKS+world.layer+1900, maxLights:Math.max(32,lights.length+4),
    hooks:[paint,quay,sea,sky,billowHook,handFinish,jetHook,fieldHook,underground],
    fog:{density:0.012,color:[0.93,0.75,0.52]},
    ambient:{sky:[0.76,0.84,1],ground:[0.66,0.49,0.35],intensity:0.85},
    particles:[dust,sparks,...weatherKinds,...combustionKinds,...contactKinds,...debrisKinds],
    volumes:[{
      position:[width/2,10,depth/2],halfSize:[width/2+4,12,depth/2+4],size:{width:4,height:4,depth:4},
      medium:{extinction:.008,scattering:[.96,.83,.68],anisotropy:.21},
      density:new Uint8Array(64).fill(255),receiveShadows:true,localLights:true,localLightSteps:4,
    },smokeVolume],
  })
  progress(96)
  scene.envIntensity = 0.21
  scene.exposure = exposure
  const precipitation = createWeather(scene,world)
  const fire = createCombustion(scene,game,lights.length)
  const contact = createContact(scene,hotLight)
  const clouds = createDust(scene,world)
  const cables = drawCables(scene,game)
  const effects=createFieldVisuals(scene,game)
  const crew = game.coop && drawCrew(scene,game.coop,fleet,effects.beam)
  scene.spawn('apron',{castShadows:false})
  for(const {name,position} of extension) scene.spawn(name,{position})
  const updateUnderground=spawnUnderground(scene)
  const seaId = scene.spawn('sea',{position:[0,-.65,0],castShadows:false})
  scene.spawn('beach',{castShadows:false})
  scene.spawn('sky',{position:[width/2,0,depth/2],castShadows:false})
  for(const car of cars) car.handle=scene.spawn('fall'+car.label)
  // Empty slots stay editable, but do not submit any geometry or shadows.
  const lots = new Map()
  const occlusion = options.get('occlusion')==='0' ? null : new Occlusion(world)
  // The dynamic culling sphere is centred at the instance position.
  // Vertices stay within ±2 m of that point, even on a remote roof.
  const occupiedChunk = mesh => mesh.aabbMax[1]>-10
  const spawnChunk = k => lots.set(k,scene.spawn(k,{position:chunkCenter(world,k)}))
  for (let i=0;i<CHUNKS;i++) if (occupiedChunk(meshes[i])) spawnChunk(i)
  const held = tools.map((_,i)=>scene.spawn('tool'+i,{castShadows:false,visible:false}))
  const moving = tools.map((_,i)=>fittings[i] && scene.spawn('fit'+i,{castShadows:false,visible:false}))
  const partRotation = quat.create(), arm = vec3.create()
  const spin = {speed:0,angle:0}
  function setTool(i,visible) {
    if (i<0) return
    scene.setVisible(held[i],visible)
    if (fittings[i]) scene.setVisible(moving[i],visible)
  }
  function heldPart(i,t,position,q,scale,dt) {
    scene.setTransform(held[i],...position,...q,scale)
    scene.setHookParam(terrain.hand,'originScale',...position,1/scale)
    scene.setHookParam(terrain.hand,'invRot',-q[0],-q[1],-q[2],q[3])
    scene.setHookParam(terrain.hand,'kind',i)
    if (!fittings[i]) return
    animateFitting(i,t,dt,spin,arm,partRotation)
    quat.mul(partRotation,q,partRotation)
    vec3.transformQuat(arm,arm,q)
    scene.setTransform(moving[i],position[0]+arm[0]*scale,position[1]+arm[1]*scale,
      position[2]+arm[2]*scale,...partRotation,scale)
  }
  const powder = scene.particles.addEmitter('dust'), hot = scene.particles.addEmitter('sparks')
  let density = particleDensity[graphics.particles]
  function fracture(point,id,count,landing) {
    clouds.burst(point,id,count,landing,density)
  }
  function impact(point, id, count, cut) {
    if(count>135) fracture(point,id,count,false)
    scene.particles.setEmitterPosition(powder,...point)
    scene.particles.burst(powder,Math.ceil(density*Math.min(66,Math.sqrt(count)*2.5)))
    if (cut || [M.Iron,M.Steel,M.Tin,M.Roof].includes(id)) {
      scene.particles.setEmitterPosition(hot,...point)
      scene.particles.burst(hot,Math.ceil(density*(cut?22:9)))
    }
  }
  // Mesh replacements and reflection tiles publish in the same scene edit.
  // Changes arriving while an upload is in flight stay in the dirty set.
  let busy = false, revision = 0
  const jobs=new MeshDispatch(world)
  const clusterSlots = new Map(), tile = new Uint8Array(32*32*4)
  const free = Array.from({length:FALLING},(_,i)=>i)
  const chips = []
  const rotation = quat.create(), viewRotation = quat.create(), offset = vec3.create()
  function place(id, obj, scale = 1) {
    quat.fromEuler(rotation,obj.rx,obj.ry,obj.rz)
    scene.setTransform(id,obj.x,obj.y,obj.z,...rotation,scale)
  }
  function updateField(eye) {
    let retired
    for (const [body, slot] of clusterSlots) {
      if (slot.handle) place(slot.handle,body)
      if (!busy && !world.clusters.includes(body)) {
        // A fractured wall remains on screen while the child meshes or
        // settled cells upload. The edit can reuse its slot, since the mesh
        // replacement and the instance switch publish between frames.
        retired ??= []
        retired.push(slot.handle)
        clusterSlots.delete(body)
        free.push(slot.index)
      }
    }
    const parts = world.particles
    const count = Math.ceil(parts.length*density)
    while (chips.length > count) scene.despawn(chips.pop())
    while (chips.length < count) chips.push(scene.spawn('chip',{castShadows:false}))
    for (let i=0;i<count;i++) {
      const p = parts[i]
      place(chips[i],p,p.size)
      scene.setTint(chips[i],...colors[p.id],1)
    }
    if(!busy && (game.fire.patches.size>32 || jobs.worker)) jobs.fill(eye)
    if (busy) return
    const moving = game.driving ?? nearest(eye[0],eye[2])
    const changed = cars.filter(c=>c.body.revision!==c.version)
    if (!retired && !jobs.ready.length && !world.dirty.size && !world.earth.dirty.size && clusterSlots.size === world.clusters.length &&
        !changed.length && reflected===moving) return
    const edit = scene.edit()
    const commitUnderground=updateUnderground(edit)
    for (const car of changed) {
      edit.replaceMesh(car.index,clusterMesh(car.body.voxels,car.label))
      car.version=car.body.revision
    }
    if (moving!==reflected || changed.some(c=>c.body===moving)) {
      stripPixels.fill(0)
      writeVehicle(moving.voxels,stripPixels,{...atlas,liftRow:0})
      edit.writeTextureRegion(0,strip,stripPixels)
    }
    const lotsChanged=[]
    function replace(k,mesh,pixels) {
      const occupied=occupiedChunk(mesh)
      if (occupied || lots.has(k)) edit.replaceMesh(k,mesh)
      if (occupied!==lots.has(k)) lotsChanged.push([k,occupied])
      edit.writeTextureRegion(0,tileXY(k),pixels)
    }
    for(const {key,mesh,pixels} of jobs.ready) replace(key,mesh,pixels)
    // Coalesce damage, including the secondary collapses, by chunk.
    // In a mass fire visit the nearest streets first but regularly take
    // the oldest pending chunk to guarantee progress across the map.
    const queued=world.dirty, busyStreet=queued.size>12 || game.fire.patches.size>32
    const restore=pristine && !world.edits.size
    const deadline=busyStreet ? performance.now()+3 : Infinity
    const order=busyStreet ? priority(world,eye,queued,revision) : queued
    let built=0
    for (const k of order) {
      if(built && (performance.now()>=deadline || (restore && built>=48))) break
      if(jobs.pending.has(k)) continue
      queued.delete(k)
      built++
      reflectionTile(world,k,tile)
      replace(k,restore ? pristine[k] : localChunkMesh(world,k),tile)
    }
    // A newer change to a completed chunk is still in the queue. Do
    // not publish a second version of the same handle in a single edit.
    for(const {key} of jobs.ready) jobs.pending.delete(key)
    jobs.ready.length=0
    const pending = []
    for (const body of world.clusters) if (!clusterSlots.has(body) && free.length) {
      if(busyStreet && pending.length && performance.now()>=deadline+2) break
      const index = free.pop()
      edit.replaceMesh(CHUNKS+index,clusterMesh(body.voxels,index))
      const slot = {index,handle:0}
      clusterSlots.set(body,slot)
      pending.push([body,slot])
    }
    busy = true
    edit.commit().then(() => {
      if (retired) for (const handle of retired) scene.despawn(handle)
      commitUnderground()
      reflected=moving
      occlusion?.committed()
      for(const [k,occupied] of lotsChanged) {
        if(occupied) spawnChunk(k)
        else {
          if (occlusion) occlusion.hidden[k]=0
          scene.despawn(lots.get(k))
          lots.delete(k)
        }
      }
      for (const [body,slot] of pending) if (clusterSlots.get(body) === slot) {
        slot.handle = scene.spawn(CHUNKS+slot.index)
        place(slot.handle,body)
      }
      revision++
      for (let i=0;i<fixtures.length;i++) {
        const lamp = lights[2+i]
        const disabled = game.fixtures.disabled(i)
        const on = !disabled && (!fixtures[i].length || fixtures[i].some(p=>world.get(...p)===M.Lamp))
        scene.setLight(2+i,on?lamp:{...lamp,intensity:0})
      }
      busy = false
    }).catch(game.error)
  }

  let flash = 0, previousTool = -1, climate, hotPoint = [0,0,0], heat = 0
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
      const sun=clear?lights[0]:dusk?
        {...lights[0],intensity:1.74,direction:[.2,-.168,1],color:[1,.34,.12]}:
        {...lights[0],intensity:1.45,color:[.74,.83,1]}
      scene.setLight(0,{...sun,castShadows:graphics.shadows!=='off'})
      scene.fog.density = clear?.0094:dusk?.014:weather==='rain'?.023:.033
      scene.fog.color.set(clear?[.93,.75,.52]:dusk?[.245,.145,.17]:[.57,.65,.71])
      scene.ambient.intensity = dusk?.42:.85
      scene.ambient.sky.set(dusk?[.39,.53,.98]:[.76,.84,1])
      scene.ambient.ground.set(dusk?[.43,.22,.21]:[.66,.49,.35])
      scene.envIntensity = dusk?.095:.21
      scene.setTint(seaId,...(dusk?[.73,.54,.81]:[1,1,1]),1)
      scene.setHookParam(terrain.sky,'overcast',clear?0:1)
      scene.setHookParam(terrain.sky,'dusk',dusk?1:0)
      const lighting=lightingCode(weather,graphics)
      for (const id of [terrain.ground,terrain.weathered,GLASS_MATERIAL])
        scene.setHookParam(id,'lighting',lighting)
      scene.setHookParam(terrain.water,'dusk',dusk?1:0)
      scene.setHookParam(terrain.water,'overcast',clear||dusk?0:1)
      scene.setHookParam(terrain.water,'detail',waterDetail[graphics.water])
      engine.cut()
    }
    precipitation(weather,eye,dt*scene.particles.timeScale,density)
    const front=fire.update(eye,dt*scene.particles.timeScale,yaw,pitch,fireDetail[graphics.fire])
    if (front) scene.setHookParam(terrain.ground,'firePos',front.x,front.y+.34,front.z,
      Math.min(1.5,game.fire.active.size/19)*(.87+.13*Math.cos(state.time*28)))
    else scene.setHookParam(terrain.ground,'firePos',0,0,0,0)
    const hot = game.spraying && (tool===3 || tool===8) && game.target()
    const point = hot ? hot.point.map((v,i)=>v+.058*hot.normal[i]) : null
    if (hot) { hotPoint = hot.point; heat = 1 }
    else heat = Math.max(0,heat-dt*.72*scene.particles.timeScale)
    scene.setHookParam(terrain.weathered,'hotSpot',...hotPoint,heat)
    contact.update(point,dt*scene.particles.timeScale)
    clouds.exhaust(fleet.vehicles,dt*scene.particles.timeScale)
    clouds.update(eye,dt*scene.particles.timeScale,yaw,pitch,game.fixtures.steam?[WEST+8.98,1.64,21.18]:null)
    cables()
    crew?.(dt)
    lookAt(camera,...eye,eye[0]+dir[0],eye[1]+dir[1],eye[2]+dir[2])
    const roll = state.roll || 0
    vec3.transformQuat(camera.up,[0,1,0],quat.fromYawPitchRoll(viewRotation,-yaw,pitch,roll))
    scene.setHookParam(terrain.ground,'eyePos',...eye)
    scene.setHookParam(terrain.weathered,'eyePos',...eye)
    scene.setHookParam(GLASS_MATERIAL,'eyePos',...eye)
    scene.setHookParam(terrain.water,'eyePos',...eye)
    {
      const {x,z,yaw} = reflected
      const sn = Math.sin(yaw), cs = Math.cos(yaw)
      for (const id of [terrain.ground,terrain.weathered,GLASS_MATERIAL])
        scene.setHookParam(id,'vehicle',x,z,sn,cs)
    }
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
      scene.setLight(1,{...lights[1],intensity:flash,castShadows:graphics.shadows==='high'})
    }
    if (torch) {
      const advance=Math.min(.48,distance*.3)
      scene.setLightPosition(1,eye[0]+advance*dir[0],eye[1]+advance*dir[1],eye[2]+advance*dir[2])
      scene.setLightDirection(1,...dir)
    }
    let lamp=0
    for(const {handle,body} of cars) {
      place(handle,body)
      if(!body.driving || !body.power || !body.beam) continue
      const slot=beams[lamp++], intensity=body.beam*38
      if(intensity!==slot.power) {
        scene.setLight(slot.index,{...lights[slot.index],intensity})
        slot.power=intensity
      }
      const [f,h,r]=body.lightOrigin, [x,z]=body.point(f+.26,r)
      scene.setLightPosition(slot.index,x,h,z)
      scene.setLightDirection(slot.index,Math.sin(body.yaw),-.108,-Math.cos(body.yaw))
    }
    for(;lamp<beams.length;lamp++) {
      const slot=beams[lamp]
      if(!slot.power) continue
      scene.setLight(slot.index,lights[slot.index])
      slot.power=0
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
      heldPart(tool,state.phase,position,rotation,k*.8,dt*scene.particles.timeScale)
      if(tool===3 || tool===4) fire.jet(state,position,rotation,k*.8,dt*scene.particles.timeScale,point)
      if((tool===7 || tool===8) && game.spraying) {
        vec3.transformQuat(offset,tips[tool],rotation)
        effects.beam(game.localId,position.map((v,i)=>v+k*.8*offset[i]))
      }
    }
    effects.update(dt*scene.particles.timeScale,yaw,pitch)
    if (world.dirty.size) occlusion?.invalidate(world.dirty)
    if(jobs.pending.size) occlusion?.invalidate(jobs.pending)
    updateField(eye)
    occlusion?.update(eye,lots,scene)
  }
  function resize() {
    const {clientWidth:w,clientHeight:h} = canvas
    engine.resize(w,h,Math.min(devicePixelRatio,1.5,1920/w,1200/h))
  }
  resize()
  window.addEventListener('resize',resize)
  function reset() {
    jobs.stop()
    effects.reset()
    fire.reset()
    contact.reset()
    clouds.reset()
    heat = 0
    spin.angle = 0
  }
  return {engine,scene,camera,impact,fracture,pulse:effects.pulse,draw,resize,reset,applyGraphics,
    get revision(){return revision}, get culledChunks(){return occlusion?.culled ?? 0}}
}
