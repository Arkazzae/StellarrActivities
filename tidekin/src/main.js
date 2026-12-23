import './style.css'
import { $,icon,popup,toast,touch } from './ui.js'
import { t,language,translate,nameOf } from './language.js'
import { makeStage,preview } from './stage.js'
import { wordmark } from './wordmark.js'
import { library,dna } from './bay.js'
import { adventure,advance,canDivide,canLay,divide,nest,purse,waters } from './adventure.js'
import { LAPS,eggOf,laps } from './egg.js'
import { background,explore } from './ecosystem.js'
import { mayEvolve,mayLay } from './reef.js'
import { biomes } from './atlas.js'
import { Chart } from './chart.js'
import { evolution } from './evolution.js'
import { DT } from './sea.js'
import { workshop } from './lab.js'
import { connect } from './store.js'
import { Channel } from './coop.js'
import { chooseSwimmer,teamHud } from './room-ui.js'
import { observer,vivarium } from './observer.js'
import { worldDialog } from './world-ui.js'
import { REEF,standard } from './worlds.js'

const params=new URLSearchParams(location.search)
// `room` is the voice channel, if there is one. `online` is true while this
// player swims in its shared water, and not in an ocean of their own.
// `expecting` is set while a guest waits for the host to pick a large map.
let stage,lab,evolve,chart,observe,room,hud,editing,online=false,expecting=false
let manual=params.get('lang')
const standalone=window.parent===window
if(standalone) try {manual??=localStorage.getItem('tidekin.language')} catch {}
function setLanguage(tag) {
  const previous=language
  translate(manual??tag)
  if(language!==previous) {lab?.localize();evolve?.localize();observe?.localize()}
  $('still').dataset.label=still()?'start':'stop'
  $('still').title=t($('still').dataset.label)
  $('still').setAttribute('aria-label',$('still').title)
}
const motion=matchMedia('(prefers-reduced-motion: reduce)')
let reduce=motion.matches
const still=()=>reduce
function toggleMotion(value) {
  reduce=value
  $('still').setAttribute('aria-pressed',reduce)
  icon($('still').firstElementChild,reduce?'play':'pause')
  setLanguage(language)
}
motion.onchange=e=>toggleMotion(e.matches)
toggleMotion(reduce)
wordmark($('logo'))
$('still').onclick=()=>toggleMotion(!reduce)
for(const b of document.querySelectorAll('[data-language]')) b.onclick=()=>{
  manual=b.dataset.language
  if(standalone) try {localStorage.setItem('tidekin.language',manual)} catch {}
  setLanguage(manual)
}
const school=library.map((d,i)=>preview(d,i+1))
const keys=new Set()
let mode,w,starting,paused=false,accumulator=0,last=0,clock=0,control={}
const modal=$('modal'),atlas=$('chart')
function clearInput() {keys.clear();fingers.clear();pinch=null;control={};observe?.drop()}
function show(next) {
  if(next!=='watch') observe?.close()
  for(const id of ['studio','evolution','game','home','watch']) $(id).hidden=next!==id
  mode=next
  const wide=online && room.wide
  $('mapOpen').hidden=online && !wide
  hud?.dress(online,wide)
  clearInput()
  $('toast').hidden=true
  stage.drop()
  stage.resize()
  accumulator=0
}
function home() {
  if(room?.player) room.request('leave')
  online=false
  paused=false
  editing=null
  show('home')
}
// From the title screen and the lab: with the channel if there is one.
function play(design=library[0]) {
  if(room) room.request('join',design)
  else alone(design)
}
function alone(design=library[0]) {
  online=false
  starting=design
  const seed=params.has('seed')?Number(params.get('seed')):crypto.getRandomValues(new Uint32Array(1))[0]
  w=adventure(seed,design)
  chart.reset(w)
  paused=false
  show('game')
  status()
}
function finish(design) {
  if(online) {
    if(design) room.request('evolve',design)
    else {editing=null;show('game')}
    return
  }
  if(design && !divide(w,design)) return
  show('game')
  status()
  if(design && w.won===w.time) triumph()
  else if(design && w.founded) toast(t('newColony')+t(biomes[w.founded.biome])+' · '+w.settled.size+' / '+biomes.length)
}
function triumph() {
  paused=true
  const resume=()=>paused=false
  popup(t('won'),[t('wonHint'),...record()],[['keepGoing',resume],['again',()=>alone(starting)],['home',home]],resume)
}
const start=()=>room ? chooseSwimmer(lab,play) : play()
$('play').onclick=start
$('solo').onclick=()=>alone()

// --- watching evolution ---
function watchAlone(rules=standard()) {
  worldDialog({rules,action:'startWatch',start:next=>observe.enter(vivarium(next)),escape:()=>{}})
}
// The host moves the whole channel to another map.
function moveChannel(rules,after=()=>{}) {
  worldDialog({rules,reef:true,note:room.world.roster.size ? 'worldMoves' : undefined,action:'startRoom',escape:()=>{},
    start:next=>{if(room.renew(next)) after(next)}})
}
function watchTogether() {
  if(room.wide) observe.enter(room.sight())
  else if(room.canSetPvp) moveChannel(standard(),next=>{if(next.size!==REEF) observe.enter(room.sight())})
  else {
    const stop=()=>expecting=false
    popup(t('watchHow'),[t('watchNeedsMap')],[['watchAlone',()=>{stop();watchAlone()}],['back',stop]],stop)
    expecting=true
  }
}
$('observe').onclick=()=>{
  if(!room) watchAlone()
  else popup(t('watchHow'),[t('watchHint')],[['watchTogether',watchTogether],['watchAlone',()=>watchAlone()],['back']])
}
$('lab').onclick=()=>lab.enter()
$('help').onclick=()=>popup(t('help'),[room?'roomIntro':'intro',touch()?'touch':'controls','rules','contact','eggGuide',
  ...(room?['teamPerk','pvpGuide','mapGuide','roomGoal']:['oceanGoal','lineage','roster']),'watchGuide','labGuide'].map(t),[[room?'joinReef':'play',start],['back']])
function pause() {
  if(mode!=='game' || paused || w.over || modal.open || atlas.open) return
  paused=true
  clearInput()
  const resume=()=>paused=false
  popup(t('pause'),[touch()?'touch':'controls','rules','contact','eggGuide',...(online?['shelter','teamPerk','roomGoal']:['oceanGoal','lineage'])].map(t),
    [['resume',resume],[online?'exitReef':'home',home]],resume)
  if(online) hud.showRules()
}
$('pause').onclick=pause
$('divide').onclick=()=>{
  if(online && room.waiting) return
  if(fertile()) {
    if(online) room.request('lay')
    else if(!nest(w)) toast(t('noRoom'))
    return
  }
  if(!ready()) return
  if(online) editing=w.player.id
  const egg=eggOf(w),water=!online && w.atlas.biome(egg.x,egg.y)
  evolve.enter(w.player.design,{budget:online?dna(w.player):purse(w),generation:w.generation,keeps:online,
    founds:!online && !w.settled.has(water) && biomes[water]})
}
const ready=()=>online ? mayEvolve(w) : canDivide(w)
const fertile=()=>online ? mayLay(w) : canLay(w)
function map() {
  if(online && !room.wide || mode!=='game' || paused || w.over || modal.open || atlas.open) return
  clearInput()
  chart.open()
}
$('mapOpen').onclick=map
$('chartClose').onclick=()=>atlas.close()
atlas.onclick=e=>{if(e.target===atlas) atlas.close()}
const dash=()=>control.dash=true
$('dash').onclick=dash
function status() {
  const o=w.player,progress=dna(o)
  $('hero').textContent=nameOf(o.design)
  $('hp').textContent=Math.ceil(Math.max(0,o.energy))+'%'
  $('hpBar').value=o.energy
  $('hpBar').style.setProperty('--bar',o.energy<28?'#ff8982':'#74e6ce')
  $('objectiveName').textContent=t('generation')+' '+w.generation+(online?' / 3':'')
  $('dna').textContent='DNA '+(online ? progress+' / '+w.goal : purse(w))
  $('growth').hidden=online
  $('growth').value=Math.min(1,progress/w.goal)
  $('dash').disabled=o.recharge>0 || o.energy<3 || !o.body.motor
  $('aim').style.transform='rotate('+o.angle+'rad)'
  $('aim').style.setProperty('--reach',(o.body.radius+.42)*stage.zoom+'px')
  const egg=eggOf(w),young=fertile()
  $('divide').hidden=!young && !ready()
  if(!$('divide').hidden) $('divide').textContent=t(young ? 'layEgg' : 'evolve')
  notice(o,egg)
  const hint=egg ? 'tend' : progress>=w.goal && (!online || w.generation<3) ? 'low' : online && w.generation===3 ? 'final' :
    progress===0 && w.generation===1 ? (o.body.leaf?'sunGuide':'guidance') : 'first'
  $('instructions').hidden=!$('divide').hidden
  const steering=progress===0 && w.generation===1 && w.time-(o.start??0)<8 ? t(touch()?'drag':'steer')+' ' : ''
  $('instructions').textContent=egg ? t('tend')+' '+Math.floor(laps(egg))+' / '+LAPS : steering+(!online && hint==='first' && w.generation>1 ? journey : t(hint))
  if(!online && w.recovered===w.time) toast(t('recover'))
}
// Losses are easy to miss in a fight, so say what happened.
let before={}
function notice(o,egg) {
  const cells=o.body.active.length
  if(before.id===o.id) {
    if(cells<before.cells) toast(t(o.body.plant ? 'cellRegrows' : 'cellLost'))
    if(before.egg && !egg) toast(t('eggLost'))
  }
  before={id:o.id,cells,egg:!!egg}
}
// The slower half of the solo HUD: where am I, and where to next?
let journey='',here={}
function navigate() {
  // The next map of a channel, or another ocean.
  if(chart.atlas!==w.atlas) chart.reset(w)
  if(here.atlas!==w.atlas) here={atlas:w.atlas,place:waters(w),arriving:0}
  chart.w=w
  if(online) explore(w,w.player)
  chart.corner(stage)
  const water=waters(w),name=t(biomes[water])
  $('place').textContent=name
  if(here.place!==water && ++here.arriving>4) {
    here.place=water
    if(w.time-(w.recovered??-9)>3) toast(name)
  } else if(here.place===water) here.arriving=0
  const [next]=chart.leads()
  journey=next ? t('seek')+t(biomes[next.biome]) : t('explore')
}
function record() {
  const {meals,hits,sun}=w.totals
  return [t('generation')+' '+w.generation+', '+t('colonyCount').toLowerCase()+' '+w.settled.size+' / '+biomes.length,
    t('food')+' '+meals+', '+t('hits').toLowerCase()+' '+hits+', '+t('sun').toLowerCase()+' '+Math.round(sun)+' s']
}
function end() {
  paused=true
  popup(t(w.over),record(),
    [['again',()=>alone(starting)],['home',home]],home)
}
const fingers=new Map()
let pinch=null
const spread=()=>{
  const [a,b]=fingers.values()
  return Math.max(20,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))
}
function aim(e) {
  const rect=stage.canvas.getBoundingClientRect()
  const dx=e.clientX-rect.left-rect.width*.5,dy=e.clientY-rect.top-rect.height*.5
  control.angle=Math.atan2(dy,dx)
  control.push=Math.min(1,Math.hypot(dx,dy)/Math.max(1,stage.zoom*2.7))
}
$('game').onpointerdown=e=>{
  if(e.target.closest('button')) return
  if(e.pointerType!=='mouse') {
    $('game').setPointerCapture(e.pointerId)
    fingers.set(e.pointerId,e)
    if(fingers.size>1) {
      // Two fingers change the distance to the swimmer. Stop steering.
      pinch={gap:spread(),scope:stage.scope}
      control.pointer=null;control.push=0
      return
    }
    control.pointer=e.pointerId
  } else if(e.button===0 || e.button===2) dash()
  aim(e)
}
$('game').onpointermove=e=>{
  if(fingers.has(e.pointerId)) fingers.set(e.pointerId,e)
  if(pinch) {
    if(fingers.size>1) look(pinch.scope*pinch.gap/spread())
    return
  }
  if((e.pointerType==='mouse' && !e.target.closest('button')) || e.pointerId===control.pointer) aim(e)
}
$('game').onlostpointercapture=e=>{
  fingers.delete(e.pointerId)
  if(!fingers.size) pinch=null
  if(control.pointer===e.pointerId) {control.pointer=null;control.push=0}
}
// Look at the swimmer from a little further away: wheel, pinch, or + and -.
const look=scope=>stage.scope=Math.max(1,Math.min(1.6,scope))
$('game').addEventListener('wheel',e=>{
  e.preventDefault()
  look(stage.scope*Math.exp(Math.max(-60,Math.min(60,e.deltaY*(e.deltaMode ? 20 : 1)))*.002))
},{passive:false})
$('game').oncontextmenu=e=>e.preventDefault()
window.addEventListener('keydown',e=>{
  if(mode==='evolution' && !modal.open && e.code==='KeyZ' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    evolve.undo()
    return
  }
  if(modal.open || e.altKey || e.ctrlKey || e.metaKey) return
  if(mode==='watch') return observe.key(e)
  if(atlas.open) {
    if(e.code==='KeyM') atlas.close()
    return
  }
  if(e.key==='Escape') {
    e.preventDefault()
    if(!e.repeat) {
      if(mode==='game') pause()
      else if(mode==='studio') lab.back()
      else if(mode==='evolution') evolve.back()
    }
    return
  }
  if(mode!=='game') return
  if(e.code==='Space' && e.target.tagName==='BUTTON' && e.target.matches(':focus-visible')) return
  if(e.code==='Space' || e.code.startsWith('Arrow')) e.preventDefault()
  keys.add(e.code)
  if(e.repeat) return
  if(e.key==='Shift') dash()
  if(e.key==='-' || e.key==='_') look(stage.scope*1.15)
  if(e.key==='+' || e.key==='=') look(stage.scope/1.15)
  if(e.code==='KeyM') map()
  if(e.code==='KeyE' && !$('divide').hidden) $('divide').click()
})
window.addEventListener('keyup',e=>{keys.delete(e.code);observe?.release(e)})
window.addEventListener('blur',clearInput)
document.addEventListener('visibilitychange',()=>{
  last=performance.now()
  if(document.hidden) {
    clearInput();pause()
    if(room) {room.update(0,null);room.yieldHost()}
  }
})
function command() {
  const down=(a,b)=>Number(keys.has(a)||keys.has(b))
  const dx=down('KeyD','ArrowRight')-down('KeyA','ArrowLeft')
  const dy=down('KeyS','ArrowDown')-down('KeyW','ArrowUp')
  const input={...control}
  if(dx||dy) {input.angle=Math.atan2(dy,dx);input.push=1}
  if(keys.has('Space')) {input.brake=true;input.push=0}
  control.dash=false
  return input
}
function channelFrame(dt) {
  const moving=online && mode==='game' && !paused && !modal.open && !atlas.open && !document.hidden && !room.waiting
  room.update(dt,moving?command():null)
  hud.signal(online || mode==='home' || !!observe.source?.shared)
  if(expecting && room.wide) {
    expecting=false
    modal.close()
    watchTogether()
  }
  // The host went back to the small reef.
  if(observe.source?.shared && !room.wide) {home();toast(t('watchOver'))}
  if(room.pending?.kind==='leave' || !room.player) return
  online=true
  const current=room.view(dt)
  // Reopening the frame during the grace period reclaims this account's
  // swimmer. A local editor or pause dialog never stops the host loop.
  if(mode!=='game' && (!editing || editing!==current.player.id)) {
    editing=null
    if(modal.open) modal.close()
    paused=false
    show('game')
  }
  w=current
}
let chartAge=1
function frame(now) {
  const dt=Math.max(0,Math.min(.1,(now-last)/1000))
  last=now
  if(room && !document.hidden) channelFrame(dt)
  if(!document.hidden && atlas.open) {
    // The player is paused here. The rest of the ocean is not.
    if(!online) {
      accumulator+=dt
      while(accumulator>=DT) {background(w);accumulator-=DT}
    } else chart.w=w
    chartAge+=dt
    if(chartAge>.1) {chartAge=0;chart.draw(now/1000,reduce)}
  } else if(!document.hidden && !modal.open) {
    if(!reduce) clock+=dt
    if(mode==='home') stage.aquarium(clock,school,null,0,reduce)
    else if(mode==='studio') lab.draw(dt,clock,reduce)
    else if(mode==='evolution') evolve.draw(dt,clock,reduce)
    else if(mode==='watch') observe.draw(dt,clock,reduce)
    else if(online && room.player && !paused) {
      stage.world(w,false,reduce,hud.draw)
      status()
      chartAge+=dt
      if(room.wide && chartAge>.1) {chartAge=0;navigate()}
    }
    else if(!online && !paused) {
      accumulator+=dt
      while(accumulator>=DT && !w.over) {
        advance(w,command())
        accumulator-=DT
      }
      stage.world(w,false,reduce)
      status()
      chartAge+=dt
      if(chartAge>.1) {chartAge=0;navigate()}
      if(w.over) end()
    }
  }
  requestAnimationFrame(frame)
}
// GPU backend chunks import shared code from this entry point. Let it finish
// evaluating before awaiting the selected renderer in the production bundle.
document.querySelector('nav').inert=true
const persistence=connect(setLanguage)
Promise.all([makeStage($('reef')),persistence.catch(()=>null)]).then(([renderer,repo])=>{
  stage=renderer
  if(repo?.session?.context.launchMode==='voice') {
    room=new Channel(repo.session)
    hud=teamHud(room,{change:()=>moveChannel(room.world.choice ?? {...standard(),size:REEF})})
    $('solo').hidden=false
    // The host can be browsing their lab or have a hidden frame while
    // another member is still playing. Keep serving the room in that case.
    setInterval(()=>{
      if(!document.hidden) return
      const now=performance.now()
      room.update((now-last)/1000,null)
      room.yieldHost()
      last=now
    },100)
  }
  chart=new Chart()
  lab=workshop({stage,show,play,home,persistence,online:!!room})
  evolve=evolution({stage,show,finish})
  observe=observer({stage,show,leave:home,join:start,
    renew:source=>source.shared ? moveChannel(source.rules,next=>{if(next.size===REEF) home();else observe.enter(room.sight())}) :
      watchAlone({...source.rules,seed:standard().seed})})
  setLanguage(language)
  document.querySelector('nav').inert=false
  if(room) show('home')
  else if(params.has('lab')) lab.enter()
  else if(params.has('watch')) observe.enter(vivarium({...standard(),...(params.has('seed') && {seed:Number(params.get('seed'))}),
    ...(params.has('size') && {size:Number(params.get('size'))})}))
  else if(params.has('play')) play()
  else home()
  requestAnimationFrame(frame)
})
