import { Game } from './game.js'
import { Sound } from './sound.js'
import { makeView } from './render.js'
import { YardMap } from './map.js'
import { buildDistrict } from './district.js'
import { skyline } from './skyline.js'

const el = id => document.getElementById(id)
const write = (id,text) => { if (el(id).textContent !== text) el(id).textContent = text }
const canvas = el('view'), sound = new Sound()
const district = new URLSearchParams(location.search).get('map')==='city'
const game = new Game(sound,notify,fail,district?buildDistrict:undefined,district?skyline:undefined)
if (district) {
  document.title = 'Breakwater · Dzielnica Młyńska'
  canvas.setAttribute('aria-label','Dzielnica Młyńska')
  write('place','Dzielnica Młyńska')
  write('sector','Plac Hotelowy')
  write('launch','Swobodna rozbiórka')
  el('free').hidden = true
  write('destination','Mapa · Stocznia Północna')
  write('chartTitle','Dzielnica Młyńska')
  write('status','Przygotowanie dzielnicy')
  document.querySelector('#home p').textContent='Zwiedź hotel i kamienice przy rynku. Przy żółtych pulpitach użyj E, żeby opuścić podpory ogrodu zimowego lub wieży ciśnień.'
}
el('district').onclick = () => {
  const url = new URL(location.href)
  if(district) url.searchParams.delete('map')
  else url.searchParams.set('map','city')
  location.replace(url)
}
const map = new YardMap(el('map'),game.world)
const names = ['Młot','Przecinarka','Młot hydrauliczny','Palnik','Gaśnica']
const config = {sens:100,fov:68,scale:1,weather:'clear',motion:true,focus:false,sound:true}
let view, screen = 'load', back = 'home', hadLock = false
let toastTime = 0, drag = false, dockVolume = 1, ended = false
const playing = () => screen === 'play'
const showMap = () => playing() && game.keys.has('Tab')
const timer = x => Math.floor(x/60)+':'+String(Math.floor(x%60)).padStart(2,'0')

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
  write('status','Nie udało się uruchomić grafiki 3D. Sprawdź obsługę WebGPU lub WebGL 2 i odśwież grę.')
}
el('retry').onclick = () => location.reload()

function applySettings() {
  sound.setMuted(!config.sound)
  el('mute').classList.toggle('off',!config.sound)
  el('mute').ariaLabel = config.sound ? 'Wycisz dźwięk' : 'Włącz dźwięk'
  write('sensValue',config.sens+'%')
  write('fovValue',config.fov+'°')
  if (view) {
    view.engine.post.renderScale = config.scale
    view.engine.post.depthOfField = config.focus && view.engine.knobs.depthOfField
    view.camera.fovY = config.fov*Math.PI/180
  }
  for (const [id,value] of Object.entries(config)) {
    if (typeof value === 'boolean') el(id).checked = value
    else el(id).value = value
  }
  try { localStorage.setItem('breakwater.settings',JSON.stringify(config)) } catch { /* opaque-origin iframe */ }
}
function settings() {
  let prefs
  try { prefs = JSON.parse(localStorage.getItem('breakwater.settings')) } catch { /* defaults */ }
  for (const [id,defaultValue] of Object.entries(config)) {
    const field = el(id)
    const value = prefs?.[id]
    if (typeof value === typeof defaultValue) {
      if (field.type === 'checkbox') config[id] = value
      else if (field.type === 'range' ? value >= +field.min && value <= +field.max :
        [...field.options].some(o => o.value === String(value))) config[id] = value
    }
    field.oninput = () => {
      config[id] = field.type === 'checkbox' ? field.checked :
        typeof defaultValue === 'number' ? Number(field.value) : field.value
      applySettings()
    }
  }
  applySettings()
}

function transition(next) {
  screen = next
  game.keys.clear()
  game.attacking = drag = false
  el('load').hidden = true
  el('menu').hidden = playing()
  el('menu').classList.toggle('dim',next!=='home')
  el('hud').hidden = !playing()
  el('chart').hidden = true
  el('controls').hidden = next !== 'options' && next !== 'pause'
  for (const id of ['home','pause','options','end']) el(id).hidden = next !== id
  if (playing()) {
    sound.start()
    sound.engine?.setMasterVolume(dockVolume*.78,0)
    canvas.focus()
    lock()
  } else {
    if (document.pointerLockElement) document.exitPointerLock()
    hadLock = false
  }
  sound.setPaused(!playing() && next !== 'end')
  view.scene.particles.timeScale = playing() || next === 'home' ? 1 : 0
  view.engine.cut()
}
function lock() {
  if (document.pointerLockElement === canvas) return
  // Embedded launchers can disallow locking. Drag with RMB or use the
  // arrow keys there. A blocked request shouldn't stop the simulation.
  try { canvas.requestPointerLock()?.catch(lockFailed) } catch { lockFailed() }
}
function lockFailed() {
  if (playing()) notify('Rozglądaj się prawym przyciskiem myszy lub strzałkami')
}
function start(sandbox) {
  if (ended || game.time || game.sandbox !== sandbox) game.reset(sandbox)
  ended = false
  toastTime = 0
  write('mode',sandbox ? 'Swobodna rozbiórka' : 'Zlecenie')
  transition('play')
}
function finish() {
  const c = game.contract
  const won = c.outcome === 'won'
  ended = true
  sound.drive(false,0)
  sound.spray(-1)
  sound.fire(0)
  write('outcome',won ? 'Ładunek na pokładzie' : 'Prom odpłynął')
  write('summary','Odzyskane skrzynie '+c.count+'/3. Czas na terenie stoczni '+timer(c.elapsed)+
    '. Usunięte woksele '+game.destroyed.toLocaleString('pl')+'.')
  if (won) sound.win()
  transition('end')
}
function pause() { if (playing()) transition('pause') }
el('play').onclick = () => start(district)
el('free').onclick = () => start(true)
el('resume').onclick = () => transition('play')
el('back').onclick = () => transition(back)
el('mute').onclick = () => { config.sound = !config.sound; applySettings() }
el('full').hidden = !document.fullscreenEnabled
el('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch { el('full').hidden = true }
}
for (const b of document.querySelectorAll('[data-options]')) b.onclick = () => {back=screen;transition('options')}
for (const b of document.querySelectorAll('[data-restart]')) b.onclick = () => start(game.sandbox)
for (const b of document.querySelectorAll('[data-home]')) b.onclick = () => {game.reset(district);transition('home')}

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
  if (!e.repeat && k === 'KeyM') el('mute').click()
  if (k === 'Escape' && !e.repeat) {
    if (screen === 'options') transition(back)
    else pause()
    return
  }
  if (!playing()) return
  if (['Tab','Space','ControlLeft','ControlRight','ArrowLeft','ArrowUp','ArrowDown','ArrowRight'].includes(k)) e.preventDefault()
  game.keys.add(k)
  if (e.repeat || showMap()) return
  if (k === 'KeyE') game.interact()
  if (k === 'KeyF' && !game.lift.driving) game.torch = !game.torch
  if (k === 'KeyP') pause()
  if (/^Digit[12345]$/.test(k)) game.select(Number(k[5])-1)
})
document.addEventListener('keyup',e=>game.keys.delete(e.code))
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
  if (!playing() || !e.deltaY || showMap()) return
  e.preventDefault()
  game.select((game.requested+Math.sign(e.deltaY)+5)%5)
},{passive:false})

function waypoint(cam) {
  const {player,contract} = game
  const dest = contract.destination(player)
  const marker = el('marker'), compass = el('compass')
  marker.hidden = compass.hidden = true
  if (!dest) return
  const dx = dest.x-cam.eye[0], dz = dest.z-cam.eye[2], dy = dest.y+1-cam.eye[1]
  const distance = Math.hypot(dx,dz)
  const east = Math.cos(cam.yaw)*dx+Math.sin(cam.yaw)*dz
  const north = Math.sin(cam.yaw)*dx-Math.cos(cam.yaw)*dz
  const depth = north*Math.cos(cam.pitch)+dy*Math.sin(cam.pitch)
  const f = innerHeight/(2*Math.tan(view.camera.fovY/2))
  const x = innerWidth/2 + east*f/depth
  const y = innerHeight/2 - (dy*Math.cos(cam.pitch)-north*Math.sin(cam.pitch))*f/depth
  if (depth>0 && x>90 && x<innerWidth-90 && y>65 && y<innerHeight-65) {
    marker.hidden = false
    marker.style.left = x+'px'
    marker.style.top = y+'px'
    marker.classList.toggle('exit',contract.count===3)
    write('marker',dest.name+' · '+Math.ceil(distance)+' m')
  } else if (distance>2) {
    compass.hidden = false
    compass.style.left = east>0?'96%':'4%'
    write('compass',east>0?'❯':'❮')
  }
}
function hud(cam,dt) {
  const {player:p,world,contract:c,lift,sandbox} = game
  const driving = lift.driving
  const chart = showMap()
  el('chart').hidden = !chart
  el('hud').hidden = chart
  if (chart) {
    const legend = document.querySelector('.legend span:nth-child(2)')
    legend.hidden = sandbox
    legend.textContent = c.count===3?'◆  Wyjście':'◆  Skrzynia'
    map.draw(p,game.level,lift,sandbox,view.revision)
    game.attacking = false
    return
  }
  const device = game.fixtures.nearby(p)
  const action = driving ? 'Wysiądź' : c.nearby(world,p) ? 'Zabierz skrzynię' :
    device ? (device.active?device.other:device.label) : lift.near(p) ? 'Wsiądź do wózka' : ''
  write('prompt',action?'[E]  '+action:'')
  write('task',district?'Dzielnica Młyńska':sandbox?'Swobodna rozbiórka':'Stocznia Północna')
  write('counter',sandbox?game.destroyed.toLocaleString('pl')+' wokseli':c.count===3?'Wróć na nabrzeże':'Odzyskaj skrzynie   '+c.count+'/3')
  write('hint',driving?'WASD  Jazda    ·    Spacja  Hamulec':
    sandbox && game.displaced>250?'W ruch wprawiono '+game.displaced.toLocaleString('pl')+' wokseli':
    district&&c.elapsed<10?'E  Obsłuż urządzenie   ·   Tab  Pulpity na mapie':
    c.elapsed<8?'WASD  Ruch   ·   LPM  Użyj narzędzia   ·   1–5  Zmień':
    !sandbox && !c.active?'Od pierwszej skrzyni masz 90 s na powrót.':'')
  write('time',c.active?timer(Math.ceil(c.remaining)):'')
  el('time').classList.toggle('urgent',c.remaining < 20)
  write('slot',driving?'':String(game.tool+1))
  write('name',driving?Math.round(Math.abs(lift.speed)*3.6)+' km/h':names[game.tool])
  el('aim').hidden = driving
  el('aim').className = (game.target()?'reach':'')+(game.hitPulse?' hit':'')
  el('keys').hidden = c.elapsed>12
  toastTime -= dt
  if (toastTime<=0) write('toast','')
  waypoint(cam)
}

async function connect() {
  if (window.parent === window) return
  try {
    const sdkUrl = '/_stellarr/sdk/v1.js'
    const session = await (await import(/* @vite-ignore */ sdkUrl)).connect({})
    session.media.volume.subscribe(gain=>{
      dockVolume = gain
      sound.engine?.setMasterVolume(gain*.78,.05)
    })
    session.shell?.dock?.subscribe(({visible,height})=>{
      document.documentElement.style.setProperty('--dock',(visible?height:0)+'px')
    })
  } catch { /* Can also be played from a standalone embed. */ }
}

async function boot() {
  settings()
  connect()
  view = game.view = await makeView(canvas,game,progress=>document.querySelector('progress').value=progress)
  applySettings()
  el('focus').closest('label').hidden = !view.engine.knobs.depthOfField
  write('build','Zorza.js  /  '+view.engine.backend.toUpperCase())
  let ready = false
  function render(dt,time) {
    if (playing()) {
      game.tick(dt)
      if (game.contract.outcome) finish()
    }
    const home = screen==='home' || screen==='load' || screen==='options' && back==='home'
    const cam = game.camera(home,config.motion,time)
    view.draw(cam,config.weather,dt)
    if (playing()) hud(cam,dt)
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
