import { M } from './materials.js'
import { Game } from './game.js'
import { chargeLimit, slots } from './equipment.js'
import { Sound } from './sound.js'
import { makeView } from './render.js'
import { YardMap } from './map.js'
import { Coop } from './coop.js'
import { jackets } from './crew.js'
import { bindSettings } from './settings.js'
import { siteOf, sites } from './sites.js'

const el = id => document.getElementById(id)
const write = (id,text) => { if (el(id).textContent !== text) el(id).textContent = text }
const canvas = el('view'), sound = new Sound()
const session = import.meta.env.MODE === 'demo' ? null : await connect()
const voice = session?.context.launchMode === 'voice'
const mapKey = 'breakwater.map', site = chosen()
introduce()
const game = new Game(sound,notify,fail,site)
const map = new YardMap(el('map'),game.world)
let view, screen = 'load', back = 'home', hadLock = false
const {config,refresh} = bindSettings(applySettings)
let toastTime = 0, drag = false, dockVolume = 1
const playing = () => screen === 'play'
const showMap = () => playing() && game.keys.has('Tab')
const counts = new Intl.NumberFormat('en')
const plurals = new Intl.PluralRules('en')
const units = {one:'voxel',other:'voxels'}
const voxels = n => counts.format(n)+' '+units[plurals.select(n)]

// A room decides for everyone in it. Alone, a link comes before the last choice.
function chosen() {
  const room = voice && session.state.get()?.bw
  if (room) return siteOf(room.map) ?? sites.mill
  let last = null
  try { last = localStorage.getItem(mapKey) } catch { /* Storage can be blocked in a frame. */ }
  return siteOf(new URLSearchParams(location.search).get('map')) ?? siteOf(last) ?? sites.mill
}
function introduce() {
  document.title = 'Breakwater · '+site.title
  canvas.ariaLabel = site.title
  write('status','Loading '+site.title)
  for (const id of ['place','task','chartTitle']) write(id,site.title)
  for (const id of ['sector','intro','route']) write(id,site[id])
  for (const {id,title,size} of Object.values(sites)) {
    const button = document.createElement('button'), extent = document.createElement('small')
    button.dataset.map = id
    button.ariaPressed = String(id===site.id)
    extent.textContent = size
    button.append(title,extent)
    button.onclick = () => {
      if (id===site.id) return
      if (voice) game.coop.travel(id)
      else travel(id)
    }
    el('maps').append(button)
  }
}
// The next map gets a fresh page: its own workers, buffers and physics.
function travel(id) {
  try { localStorage.setItem(mapKey,id) } catch { /* The address still says it. */ }
  const url = new URL(location.href)
  url.searchParams.set('map',id)
  location.replace(url)
}

function notify(text) {
  write('toast',text)
  toastTime = 2.2
}
function fail(error) {
  console.error(error)
  view?.engine.stop()
  if (document.pointerLockElement) document.exitPointerLock()
  sound.setPaused(true)
  el('load').hidden = false
  el('retry').hidden = false
  document.querySelector('progress').hidden = true
  write('status','Could not start 3D graphics. Check that your browser supports WebGPU or WebGL 2, then reload the game.')
}
el('retry').onclick = () => location.reload()

function applySettings(config) {
  const muted = !config.sound
  if (sound.muted!==muted) sound.setMuted(muted)
  el('mute').classList.toggle('off',muted)
  el('mute').ariaLabel = config.sound ? 'Mute sound' : 'Unmute sound'
  return view?.applyGraphics(config)
}

function transition(next) {
  const fromSettings = screen==='options'
  screen = next
  game.keys.clear()
  map.reset()
  game.attacking = drag = false
  el('load').hidden = true
  el('menu').hidden = playing()
  el('menu').classList.toggle('dim',next!=='home')
  el('menu').classList.toggle('settings',next==='options')
  el('menu').classList.remove('preview')
  el('hud').hidden = !playing()
  el('chart').hidden = true
  el('controls').hidden = next !== 'options' && next !== 'pause'
  for (const id of ['home','pause','options']) el(id).hidden = next !== id
  if (next==='options') {
    el('optionsGrid').append(el('controls'))
    el('optionsGrid').scrollTop = 0
    el('preset').focus({preventScroll:true})
  } else if (fromSettings) {
    el('options').after(el('controls'))
    el(back).querySelector('[data-options]').focus({preventScroll:true})
  }
  if (playing()) {
    sound.start()
    sound.engine?.setMasterVolume(dockVolume*.78,0)
    canvas.focus()
    lock()
  } else {
    if (document.pointerLockElement) document.exitPointerLock()
    hadLock = false
  }
  sound.setPaused(!playing())
  // Preview weather and particles without advancing the solo simulation.
  view.scene.particles.timeScale = next === 'pause' ? 0 : 1
  view.engine.cut()
}
function lock() {
  if (document.pointerLockElement === canvas) return
  // Embedded launchers can disallow locking. Drag with RMB or use the
  // arrow keys there. A blocked request shouldn't stop the simulation.
  try { canvas.requestPointerLock()?.catch(lockFailed) } catch { lockFailed() }
}
function lockFailed() {
  if (playing()) notify('Right-drag or use the arrow keys to look around')
}
function start() {
  toastTime = 0
  transition('play')
}
function pause() { if (playing()) transition('pause') }
el('play').onclick = start
el('resume').onclick = () => transition('play')
el('back').onclick = () => transition(back)
el('full').hidden = !document.fullscreenEnabled
el('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch { el('full').hidden = true }
}
for (const b of document.querySelectorAll('[data-options]')) b.onclick = () => {back=screen;transition('options')}
document.querySelector('[data-restart]').onclick = () => {
  if (voice) {
    if (!game.coop.reset()) return
  } else game.reset()
  start()
}
document.querySelector('[data-home]').onclick = () => {
  if (!voice) game.reset()
  transition('home')
}

document.addEventListener('pointerlockchange',()=>{
  if (document.pointerLockElement === canvas) {
    if (!playing()) document.exitPointerLock()
    else hadLock = true
  } else if (hadLock) pause()
})
window.addEventListener('blur',pause)
document.addEventListener('visibilitychange',()=>{ if (document.hidden) pause() })
document.addEventListener('keydown',e=>{
  if (screen === 'load' || e.metaKey || e.altKey) return
  const k = e.code
  if (k === 'KeyM') {
    if (e.ctrlKey) return
    e.preventDefault()
    if (!e.repeat) el('mute').click()
    return
  }
  if (k === 'Escape' && !e.repeat) {
    if (screen === 'options') transition(back)
    else pause()
    return
  }
  if (!playing()) return
  if (['Tab','Space','ControlLeft','ControlRight','ArrowLeft','ArrowUp','ArrowDown','ArrowRight'].includes(k)) e.preventDefault()
  if(showMap() && k.startsWith('Arrow')) {
    map.pan(Number(k==='ArrowRight')-Number(k==='ArrowLeft'),Number(k==='ArrowDown')-Number(k==='ArrowUp'))
    return
  }
  game.keys.add(k)
  if (e.repeat || showMap()) return
  if (k === 'KeyE') game.interact()
  if (k === 'KeyR') game.surface()
  if (k === 'KeyG') game.trigger()
  if (k === 'KeyF' && !game.driving) game.torch = !game.torch
  if (k === 'KeyP') pause()
  if (/^Digit[0-9]$/.test(k)) game.select((Number(k[5])+slots.length-1)%slots.length)
})
document.addEventListener('keyup',e=>{
  game.keys.delete(e.code)
  if(e.code==='Tab') map.reset()
})
canvas.oncontextmenu = e => e.preventDefault()
canvas.onmousedown = e => {
  if (!playing() || showMap()) return
  if (e.button === 2) drag = true
  if (e.button === 0) {
    if (!document.pointerLockElement) lock()
    game.attacking = true
    game.startSwing()
  }
}
window.addEventListener('mouseup',e=>{
  if (e.button === 0) game.attacking = false
  if (e.button === 2) drag = false
})
window.addEventListener('mousemove',e=>{
  if (!playing() || showMap() || !(drag || document.pointerLockElement === canvas)) return
  const s = config.sens*.000022
  game.turn(e.movementX*s,e.movementY*s)
})
canvas.addEventListener('wheel',e=>{
  if (!playing() || !e.deltaY) return
  e.preventDefault()
  if(showMap()) {
    map.zoomBy(-Math.sign(e.deltaY),game.player)
    return
  }
  game.select((game.requested+Math.sign(e.deltaY)+slots.length)%slots.length)
},{passive:false})

function hud(dt) {
  const {player:p,driving} = game
  el('hud').classList.toggle('driving',!!driving)
  const chart = showMap()
  el('chart').hidden = !chart
  el('hud').hidden = chart
  if (chart) {
    write('mapHelp',map.zoom===1?'Scroll to zoom':map.zoom+'×   ·   Arrow keys to pan')
    map.draw(p,game.level,view.revision,game.coop,game.fleet,game.fixtures)
    write('chartTitle',map.underground?'Underground':site.title)
    write('mapPanels',map.underground?'◆  Surface access':'◆  Control panel')
    write('mapCars',map.underground?'▣  Passage':'▣  Vehicles')
    el('mapLow').hidden=!map.underground
    game.attacking = false
    return
  }
  const device = game.device(p)
  const car = game.fleet.nearby(p)
  const action = driving ? 'Exit vehicle' :
    device ? (device.active?device.other:device.label) : car ? 'Enter · '+car.name : ''
  write('prompt',action?'[E]  '+action:p.y<-.4?'[R]  Return to surface   ·   [F]  Flashlight':'')
  write('counter',voxels(game.destroyed))
  const target = !driving && game.target()
  const condition = driving && (!driving.power?'Vehicle disabled':driving.tyres?'Wheel damaged':
    driving.engine<.78?'Engine damaged':'WASD  Drive   ·   Shift  Accelerate   ·   Space  Brake')
  write('hint',driving?condition:
    target?.id===M.Bedrock?'Bedrock':
    game.tool===9 ? game.placed+' / '+chargeLimit+' placed  ·  '+(target?.vehicle?'Aim at a fixed surface':'Click to place  ·  G  Trigger'):
    game.tool===7 ? game.field.grips.has(game.localId)?'Release to drop':'Hold to lift debris or pull a piece free':
    game.placed?'G  Trigger pulse  ·  '+game.placed+' placed':
    p.y<-.4?Math.abs(p.y).toFixed(1)+' m below ground  ·  Tab  '+(p.y< -1?'Underground map':'Map'):
    game.displaced>250?voxels(game.displaced)+' displaced':
    game.time<10?'E  Interact   ·   Tab  Find control panels':'')
  write('slot',driving?'':String((game.tool+1)%10))
  write('name',driving?driving.name+'  ·  '+Math.round(Math.abs(driving.speed)*3.6)+' km/h  ·  '+Math.round(driving.health*100)+'%':slots[game.tool].name)
  el('aim').hidden = !!driving
  el('aim').className = (target?'reach':'')+(game.hitPulse?' hit':'')
  el('keys').hidden = game.time>12 || !!driving
  toastTime -= dt
  if (toastTime<=0) write('toast','')
}

async function connect() {
  if (window.parent === window) return null
  try {
    const sdkUrl = '/_stellarr/sdk/v1.js'
    return await (await import(/* @vite-ignore */ sdkUrl)).connect({})
  } catch {
    return null // Standalone embed without a Stellarr launcher.
  }
}

function joinRoom() {
  el('room').hidden = el('team').hidden = false
  write('mode','Co-op demolition')
  write('intro','Demolish the city with your voice channel crew. Find your teammates on the map. The game keeps running while you pause.')
  game.coop = new Coop(session,{
    step:(dt,actions,replay)=>game.sharedStep(dt,actions,replay),
    reset:()=>{
      game.reset()
      notify('New round · City rebuilt')
    },
    travel,
  },site)
  window.addEventListener('pagehide',()=>game.coop.close(),{once:true})
}

let slot=-1, roster=''
function remoteFrame(dt) {
  const net=game.coop
  game.driveInput(dt)
  net.update(dt,game.pose(!playing()))
  if (slot !== net.slot) {
    if (slot<0 && net.slot>=0) game.spawnAtSeat()
    slot=net.slot
  }
  const status = !net.connected ? 'Connecting to the voice channel…' : !net.seated ? 'Waiting for an open spot' :
    !net.ready ? 'Syncing the city…' : (net.host?'Host':'Crew')+' · '+net.count+'/4'
  write('room',status)
  el('play').disabled=!net.ready
  el('maps').hidden=!net.host
  for(const button of el('maps').children) button.disabled=!net.ready
  const restart=el('pause').querySelector('[data-restart]')
  restart.hidden=!net.host
  restart.disabled=!net.ready
  const members=[...net.members.values()].sort((a,b)=>a.slot-b.slot)
  const key=JSON.stringify([members,status,net.leader])
  if(key!==roster) {
    roster=key
    el('team').replaceChildren()
    const title=document.createElement('strong')
    title.textContent=status
    el('team').append(title)
    for(const member of members) {
      const row=document.createElement('div')
      row.style.setProperty('--coat',jackets[member.slot])
      row.textContent=member.name+(member.id===net.id?' · You':'')
      el('team').append(row)
    }
  }
}

async function boot() {
  session?.media.volume.subscribe(gain=>{
    dockVolume = gain
    sound.engine?.setMasterVolume(gain*.78,.05)
  })
  session?.shell?.dock?.subscribe(({visible,height})=>{
    document.documentElement.style.setProperty('--dock',(visible?height:0)+'px')
  })
  if (voice) joinRoom()
  view = game.view = await makeView(canvas,game,progress=>document.querySelector('progress').value=progress,config)
  refresh()
  write('build','Zorza.js  /  '+view.engine.backend.toUpperCase())
  write('renderInfo',view.engine.backend.toUpperCase())
  let ready = false, windowMs = 0, frames = 0
  function render(dt,time) {
    const elapsed = view.engine.clock.frameMs
    if (elapsed>0 && elapsed<1000) {
      frames++
      windowMs += elapsed
      if (windowMs>=500) {
        const stats = Math.round(1000*frames/windowMs)+' FPS · '+(windowMs/frames).toFixed(1)+' ms'
        write('performance',stats)
        write('frameMeter',stats)
        frames = windowMs = 0
      }
    }
    if (voice) remoteFrame(dt)
    if (playing()) game.tick(dt)
    const home = screen==='home' || screen==='load' || screen==='options' && back==='home'
    const cam = game.camera(home,config.motion,time)
    view.draw(cam,config.weather,dt)
    if (playing()) hud(dt)
  }
  view.engine.start(view.scene,view.camera,(dt,time)=>{
    try { render(dt,time) } catch (error) { fail(error) }
  },()=>{
    if (!ready) {
      ready = true
      transition('home')
      document.body.dataset.ready = 'true'
    }
  })
}
boot().catch(fail)
