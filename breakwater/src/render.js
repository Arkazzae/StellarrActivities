import { buildMesh, createEngine, geometry, lookAt } from 'zorzajs'
import { quat, vec3 } from 'zorzajs/core'
import { atlasHeight, atlasWidth, boxes, caseModel, chunkCount as CHUNKS, chunkMesh, clusterMesh, GLASS_MATERIAL, reflectionTile, tileXY, writeLift } from './mesh.js'
import { handFinish, paint, quay, sea, sky } from './shaders.js'
import { colors, linear, M } from './materials.js'
import { fittings, tools, pose } from './tools.js'
import { createWeather, weatherKinds } from './weather.js'
import { billowMesh, billowHook } from './billows.js'
import { drawCables } from './cables.js'
import { createContact, contactKinds } from './contact.js'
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
  weathered:0, hardware:1, ground:2, water:3, sky:4, chips:5, coast:6, billow:7, hand:9, jet:10,
}
const materials = [
  {hook:paint.name,hookTextures:{yardField:0}}, {metallicFactor:0.29,roughnessFactor:0.48},
  {hook:quay.name,hookTextures:{yardField:0}},
  {hook:sea.name}, {hook:sky.name,unlit:true,doubleSided:true,fog:false},
  {roughnessFactor:0.8}, {unlit:true, doubleSided:true,fog:false},
  {hook:billowHook.name,alphaMode:'blend',roughnessFactor:1},
]
materials[GLASS_MATERIAL] = {...materials[terrain.weathered],alphaMode:'blend'}
materials[terrain.hand] = {hook:handFinish.name}
materials[terrain.jet] = {hook:jetHook.name,alphaMode:'blend',unlit:true,doubleSided:true}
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

export async function makeView(canvas, game, progress) {
  const {world, level} = game
  const options = new URLSearchParams(location.search)
  const backend = options.get('backend') || 'auto'
  const engine = await createEngine(canvas,{tier:'high',backend})
  const camera = engine.createCamera({near:0.025,fovY:68*Math.PI/180})
  Object.assign(engine.post, {
    aperture:.006,maxBlur:.003,
    toneMapper:'aces', bloom:0.083, bloomRadius:0.88, vignette:0.28, grain:0.021,
    autoExposure:true, autoExposureMin:-.22,autoExposureMax:.6, exposureCompensation:.35,
    adaptBrighter:1.55, adaptDarker:2.1, taa:engine.caps.taa,taaBlend:.25,
  })
  const pixels = new Uint8Array(atlasWidth*atlasHeight*4)
  if (game.lift) writeLift(game.lift.voxels,pixels)
  const meshes = []
  for (let k=0;k<CHUNKS;k++) {
    meshes.push(chunkMesh(world.data,k))
    const {x,y} = tileXY(k)
    reflectionTile(world.data,k,pixels,atlasWidth,4*(x+y*atlasWidth))
    if (k%108 === 107) {
      progress(15+Math.round(52*(k+1)/CHUNKS))
      await new Promise(resolve => requestAnimationFrame(resolve))
    }
  }
  world.dirty.clear()
  for (let i=0;i<FALLING;i++) meshes.push(clusterMesh([],i))
  meshes.push(
    primitive('deck',geometry.box(48,1,48),terrain.ground),
    primitive('sea',geometry.box(900,1,900),terrain.water),
    primitive('sky',geometry.sphere(620,32,20),terrain.sky),
    primitive('chip',geometry.box(),terrain.chips),
    primitive('wire',geometry.box(.079,.079,1.04),terrain.chips),
    billowMesh(terrain.billow), jetMesh(terrain.jet), caseModel(),
    ...tools.map((parts,i)=>boxes('tool'+i,parts,terrain.hand)),
    ...Object.entries(fittings).map(([i,f])=>boxes('fit'+i,f.parts,terrain.hardware)),
  )
  if (game.coast) meshes.push(game.coast())
  if (game.lift) meshes.push(clusterMesh(game.lift.voxels,'Lift'))
  const lights = makeLights(level)
  const fixtures = level.lights.map(lamp=>fixtureCells(world,lamp))
  const hotLight = lights.length
  lights.push({kind:'point',position:[0,-10,0],range:1.12,intensity:0})
  progress(76)
  const scene = await engine.createScene({
    meshes, materials, lights,
    textures:[{usage:'orm',editable:true,image:{width:atlasWidth,height:atlasHeight,data:pixels},mipmaps:false},billows()],
  },{
    editable:true, dynamicCapacity:2600, maxLights:32, hooks:[paint,quay,sea,sky,billowHook,handFinish,jetHook],
    fog:{density:0.012,color:[0.93,0.75,0.52]},
    ambient:{sky:[0.76,0.84,1],ground:[0.66,0.49,0.35],intensity:0.85},
    particles:[dust,sparks,...weatherKinds,...combustionKinds,...contactKinds,...debrisKinds],
    volumes:[{
      position:[24,10,24],halfSize:[28,12,28],size:{width:4,height:4,depth:4},
      medium:{extinction:.008,scattering:[.96,.83,.68],anisotropy:.21},
      density:new Uint8Array(64).fill(255),receiveShadows:true,localLights:true,localLightSteps:4,
    },smokeVolume],
  })
  progress(96)
  scene.envIntensity = 0.21
  scene.exposure = 1.15
  const precipitation = createWeather(scene,world)
  const fire = createCombustion(scene,game,lights.length)
  const contact = createContact(scene,hotLight)
  const clouds = createDust(scene,world)
  const cables = drawCables(scene,game)
  const coastId = game.coast && scene.spawn('coast',{castShadows:false})
  const seaId = scene.spawn('sea',{position:[24,-1.15,24],castShadows:false})
  const deck = scene.spawn('deck',{position:[24,-0.5,24],castShadows:false})
  if(level.district) scene.setUser(deck,1,0,0)
  scene.spawn('sky',{position:[24,0,24],castShadows:false})
  const liftId = game.lift && scene.spawn('fallLift')
  for (let i=0;i<CHUNKS;i++) scene.spawn(i)
  const cases = level.targets.map(t => scene.spawn('case',{position:[t.x,t.y,t.z]}))
  const held = tools.map((_,i)=>scene.spawn('tool'+i,{castShadows:false,visible:false}))
  const moving = tools.map((_,i)=>fittings[i] && scene.spawn('fit'+i,{castShadows:false,visible:false}))
  const partRotation = quat.create(), arm = vec3.create()
  let wheelSpeed = 0, wheelAngle = 0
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
    arm.set(fittings[i].pivot)
    let angle = 0
    if (i === 1) {
      wheelSpeed += ((t ? 35 : 0)-wheelSpeed)*(1-Math.exp(-dt*(t ? 16 : 4)))
      wheelAngle = (wheelAngle+wheelSpeed*dt)%(2*Math.PI)
      angle = wheelAngle
    } else if (i === 2) {
      arm[2] = .043*Math.max(0,1-Math.abs(t-.45)*7)*Math.sin(31*t)
    } else {
      angle = .16-.32*t
    }
    quat.fromEuler(partRotation,angle,0,0)
    quat.mul(partRotation,q,partRotation)
    vec3.transformQuat(arm,arm,q)
    scene.setTransform(moving[i],position[0]+arm[0]*scale,position[1]+arm[1]*scale,
      position[2]+arm[2]*scale,...partRotation,scale)
  }
  const powder = scene.particles.addEmitter('dust'), hot = scene.particles.addEmitter('sparks')
  function impact(point, id, count, cut) {
    if(count>135) clouds.burst(point,id,count,false)
    scene.particles.setEmitterPosition(powder,...point)
    scene.particles.burst(powder,Math.min(66,Math.ceil(Math.sqrt(count)*2.5)))
    if (cut || [M.Iron,M.Steel,M.Tin,M.Roof].includes(id)) {
      scene.particles.setEmitterPosition(hot,...point)
      scene.particles.burst(hot,cut?22:9)
    }
  }
  // Mesh replacements and reflection tiles publish in the same scene edit.
  // Changes arriving while an upload is in flight stay in the dirty set.
  let busy = false, revision = 0
  const clusterSlots = new Map(), tile = new Uint8Array(64*64*4)
  const free = Array.from({length:FALLING},(_,i)=>i)
  const chips = []
  const rotation = quat.create(), viewRotation = quat.create(), offset = vec3.create()
  function place(id, obj, scale = 1) {
    quat.fromEuler(rotation,obj.rx,obj.ry,obj.rz)
    scene.setTransform(id,obj.x,obj.y,obj.z,...rotation,scale)
  }
  function updateField() {
    for (const [body, slot] of clusterSlots) {
      if (!world.clusters.includes(body)) {
        if (slot.handle) scene.despawn(slot.handle)
        clusterSlots.delete(body)
        free.push(slot.index)
      } else if (slot.handle) place(slot.handle,body)
    }
    const parts = world.particles
    while (chips.length > parts.length) scene.despawn(chips.pop())
    while (chips.length < parts.length) chips.push(scene.spawn('chip',{castShadows:false}))
    for (let i=0;i<parts.length;i++) {
      const p = parts[i]
      place(chips[i],p,p.size)
      scene.setTint(chips[i],...colors[p.id],1)
    }
    if (busy || (!world.dirty.size && clusterSlots.size === world.clusters.length)) return
    const edit = scene.edit()
    for (const k of world.dirty) {
      edit.replaceMesh(k,chunkMesh(world.data,k))
      reflectionTile(world.data,k,tile)
      edit.writeTextureRegion(0,tileXY(k),tile)
    }
    world.dirty.clear()
    const pending = []
    for (const body of world.clusters) if (!clusterSlots.has(body) && free.length) {
      const index = free.pop()
      edit.replaceMesh(CHUNKS+index,clusterMesh(body.voxels,index))
      const slot = {index,handle:0}
      clusterSlots.set(body,slot)
      pending.push([body,slot])
    }
    busy = true
    edit.commit().then(() => {
      for (const [body,slot] of pending) if (clusterSlots.get(body) === slot) {
        slot.handle = scene.spawn(CHUNKS+slot.index)
        place(slot.handle,body)
      }
      revision++
      for (let i=0;i<fixtures.length;i++) {
        const lamp = lights[2+i]
        const disabled = i<game.fixtures.channels && game.fixtures.buttons.some(b=>b.key==='light'&&b.active)
        const on = !disabled && (!fixtures[i].length || fixtures[i].some(p=>world.get(...p)===M.Lamp))
        scene.setLight(2+i,on?lamp:{...lamp,intensity:0})
      }
      busy = false
    }).catch(game.error)
  }

  let flash = false, previousTool = -1, climate, hotPoint = [0,0,0], heat = 0
  function draw(state,weather='clear',dt=0) {
    const {eye,dir,yaw,pitch,tool,showTool,torch} = state
    if (climate !== weather) {
      climate = weather
      const clear = weather === 'clear'
      const dusk = weather === 'dusk'
      scene.setLight(0,clear?lights[0]:dusk?
        {...lights[0],intensity:1.74,direction:[.2,-.168,1],color:[1,.34,.12]}:
        {...lights[0],intensity:1.45,color:[.74,.83,1]})
      scene.fog.density = clear?.012:dusk?.016:weather==='rain'?.023:.033
      scene.fog.color.set(clear?[.93,.75,.52]:dusk?[.245,.145,.17]:[.57,.65,.71])
      scene.ambient.intensity = dusk?.42:.85
      scene.ambient.sky.set(dusk?[.39,.53,.98]:[.76,.84,1])
      scene.ambient.ground.set(dusk?[.43,.22,.21]:[.66,.49,.35])
      scene.envIntensity = dusk?.095:.21
      if (coastId) scene.setTint(coastId,...(dusk?[.52,.32,.38]:[1,1,1]),1)
      scene.setTint(seaId,...(dusk?[.73,.54,.81]:[1,1,1]),1)
      scene.setHookParam(terrain.sky,'overcast',clear?0:1)
      scene.setHookParam(terrain.sky,'dusk',dusk?1:0)
      scene.setHookParam(terrain.ground,'climate',dusk?1:weather==='rain'?-1:0)
      scene.setHookParam(terrain.weathered,'dusk',dusk?1:0)
      scene.setHookParam(GLASS_MATERIAL,'dusk',dusk?1:0)
      scene.setHookParam(terrain.water,'dusk',dusk?1:0)
      scene.setHookParam(terrain.water,'overcast',clear||dusk?0:1)
      engine.cut()
    }
    precipitation(weather,eye,dt*scene.particles.timeScale)
    fire.update(eye,dt*scene.particles.timeScale,yaw,pitch)
    const burning = game.fire.cells
    const front = burning[0]
    if (front) scene.setHookParam(terrain.ground,'firePos',front.x,front.y+.34,front.z,
      Math.min(1.5,burning.length/19)*(.87+.13*Math.cos(state.time*28)))
    else scene.setHookParam(terrain.ground,'firePos',0,0,0,0)
    const hot = game.spraying && tool===3 && game.target()
    const point = hot ? hot.point.map((v,i)=>v+.058*hot.normal[i]) : null
    if (hot) { hotPoint = hot.point; heat = 1 }
    else heat = Math.max(0,heat-dt*.72*scene.particles.timeScale)
    scene.setHookParam(terrain.weathered,'hotSpot',...hotPoint,heat)
    contact.update(point,dt*scene.particles.timeScale)
    clouds.update(eye,dt*scene.particles.timeScale,yaw,pitch,game.fixtures.steam?[8.98,1.64,21.18]:null)
    cables()
    lookAt(camera,...eye,eye[0]+dir[0],eye[1]+dir[1],eye[2]+dir[2])
    const roll = state.roll || 0
    vec3.transformQuat(camera.up,[0,1,0],quat.fromYawPitchRoll(viewRotation,-yaw,pitch,roll))
    scene.setHookParam(terrain.ground,'eyePos',...eye)
    scene.setHookParam(terrain.weathered,'eyePos',...eye)
    scene.setHookParam(GLASS_MATERIAL,'eyePos',...eye)
    scene.setHookParam(terrain.water,'eyePos',...eye)
    if (liftId) {
      const {x,z,yaw} = game.lift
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
        const deck = ray[1]<0 ? -eye[1]/ray[1]*Math.hypot(...ray) : 50
        depths.push(Math.min(deck,world.ray(eye,ray,50)?.distance ?? 50))
      }
      const focus = Math.max(.42,depths.sort((a,b)=>a-b)[2])
      engine.post.focusDistance += (focus-engine.post.focusDistance)*(1-Math.exp(-11*dt))
    }
    if (torch !== flash) {
      flash = torch
      scene.setLight(1,{...lights[1],intensity:torch?32:0})
    }
    if (torch) {
      scene.setLightPosition(1,...eye)
      scene.setLightDirection(1,...dir)
    }
    for (let i=0;i<cases.length;i++) scene.setVisible(cases[i],!level.targets[i].taken && !game.sandbox)
    if (liftId) place(liftId,game.lift)
    const active = showTool ? tool : -1
    if (previousTool !== active) {
      setTool(previousTool,false)
      setTool(active,true)
      wheelSpeed = 0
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
      fire.jet(state,position,rotation,k*.8,dt*scene.particles.timeScale,point)
    }
    updateField()
  }
  function resize() {
    const {clientWidth:w,clientHeight:h} = canvas
    engine.resize(w,h,Math.min(devicePixelRatio,1.5,1920/w,1200/h))
  }
  resize()
  window.addEventListener('resize',resize)
  function reset() {
    fire.reset()
    contact.reset()
    clouds.reset()
    heat = 0
    wheelAngle = 0
  }
  return {engine,scene,camera,impact,fracture:clouds.burst,draw,resize,reset,get revision(){return revision}}
}
