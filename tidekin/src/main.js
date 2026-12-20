import './style.css'
import { $,icon,popup,toast,touch } from './ui.js'
import { t,language,translate,nameOf } from './language.js'
import { makeStage,preview } from './stage.js'
import { wordmark } from './wordmark.js'
import { library,bay,advance,canDivide,divide,dna } from './bay.js'
import { DT } from './sea.js'
import { workshop } from './lab.js'
import { connect } from './store.js'
import { Channel } from './coop.js'
import { chooseSwimmer,teamHud } from './room-ui.js'

const params=new URLSearchParams(location.search)
let stage,lab,room,hud,editing
let manual=params.get('lang')
const standalone=window.parent===window
if(standalone) try {manual??=localStorage.getItem('tidekin.language')} catch {}
function setLanguage(tag) {
  const previous=language
  translate(manual??tag)
  if(language!==previous) lab?.localize()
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
const modal=$('modal')
function clearInput() {keys.clear();control={}}
function show(next) {
  for(const id of ['studio','game','home']) $(id).hidden=next!==id
  mode=next
  clearInput()
  $('toast').hidden=true
  stage.drop()
  stage.resize()
  accumulator=0
}
function home() {
  if(room?.player) room.request('leave')
  paused=false
  editing=null
  show('home')
}
function play(design=library[0]) {
  if(room) {
    room.request('join',design)
    return
  }
  starting=design
  const seed=params.has('seed')?Number(params.get('seed')):crypto.getRandomValues(new Uint32Array(1))[0]
  w=bay(seed,design)
  paused=false
  show('game')
  status()
}
function finish(design) {
  if(room) {
    if(design) room.request('evolve',design)
    else {editing=null;show('game')}
    return
  }
  if(design && !divide(w,design)) return
  show('game')
  status()
}
const start=()=>room ? chooseSwimmer(lab,play) : play()
$('play').onclick=start
$('lab').onclick=()=>lab.enter()
$('help').onclick=()=>popup(t('help'),[room?'roomIntro':'intro',touch()?'touch':'controls','rules',
  ...(room?['teamPerk','pvpGuide','roomGoal']:['lineage','roster']),'labGuide'].map(t),[[room?'joinReef':'play',start],['back']])
function pause() {
  if(mode!=='game' || paused || w.over || modal.open) return
  paused=true
  clearInput()
  const resume=()=>paused=false
  popup(t('pause'),[touch()?'touch':'controls','rules',...(room?['shelter','teamPerk','roomGoal']:['lineage'])].map(t),
    [['resume',resume],[room?'exitReef':'home',home]],resume)
  hud?.showRules()
}
$('pause').onclick=pause
$('divide').onclick=()=>{
  if(!canDivide(w) || room?.waiting) return
  if(room) editing=w.player.id
  lab.enter(w.player.design)
}
const bite=()=>control.bite=true
const dash=()=>control.dash=true
$('bite').onclick=bite
$('dash').onclick=dash
function status() {
  const o=w.player,progress=dna(o)
  $('hero').textContent=nameOf(o.design)
  $('hp').textContent=Math.ceil(Math.max(0,o.energy))+'%'
  $('hpBar').value=o.energy
  $('hpBar').style.setProperty('--bar',o.energy<28?'#ff8982':'#74e6ce')
  $('objectiveName').textContent=t('generation')+' '+w.generation+' / 3'
  $('dna').textContent='DNA '+progress+' / '+w.goal
  $('bite').hidden=!o.body.jaw
  $('bite').disabled=o.cooldown>0 || o.stun>0
  $('dash').disabled=o.recharge>0 || o.energy<3 || !o.body.motor
  $('aim').style.transform='rotate('+o.angle+'rad)'
  $('aim').style.setProperty('--reach',(o.body.radius+.42)*stage.zoom+'px')
  $('divide').hidden=!canDivide(w) || w.generation===3
  const hint=progress>=w.goal && w.generation<3 ? 'low' : w.generation===3 ? 'final' :
    progress===0 ? (o.body.leaf?'sunGuide':'guidance') : 'first'
  $('instructions').hidden=!$('divide').hidden
  const steering=progress===0 && w.generation===1 && w.time-(o.start??0)<8 ? t(touch()?'drag':'steer')+' ' : ''
  $('instructions').textContent=steering+t(hint)
  if(!room && w.recovered===w.time) toast(t('recover'))
}
function end() {
  paused=true
  const o=w.player
  popup(t(w.over),[t('generation')+' '+w.generation+' / 3',
    t('food')+' '+o.meals+', '+t('hits').toLowerCase()+' '+o.hits+', '+t('sun').toLowerCase()+' '+Math.round(o.sun)+' s'],
    [['again',()=>play(starting)],['home',home]],home)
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
    control.pointer=e.pointerId
    $('game').setPointerCapture(e.pointerId)
  } else if(e.button===0) bite()
  else if(e.button===2) dash()
  aim(e)
}
$('game').onpointermove=e=>{
  if((e.pointerType==='mouse' && !e.target.closest('button')) || e.pointerId===control.pointer) aim(e)
}
$('game').onlostpointercapture=e=>{
  if(control.pointer===e.pointerId) {control.pointer=null;control.push=0}
}
$('game').oncontextmenu=e=>e.preventDefault()
window.addEventListener('keydown',e=>{
  if(modal.open || e.altKey || e.ctrlKey || e.metaKey) return
  if(e.key==='Escape') {
    e.preventDefault()
    if(!e.repeat) {
      if(mode==='game') pause()
      else if(mode==='studio') lab.back()
    }
    return
  }
  if(mode!=='game') return
  if(e.code==='Space' && e.target.tagName==='BUTTON' && e.target.matches(':focus-visible')) return
  if(e.code==='Space' || e.code.startsWith('Arrow')) e.preventDefault()
  keys.add(e.code)
  if(e.repeat) return
  if(e.key==='Shift') dash()
  if(e.code==='KeyF') bite()
  if(e.code==='KeyE' && !$('divide').hidden) $('divide').click()
})
window.addEventListener('keyup',e=>keys.delete(e.code))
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
  control.dash=control.bite=false
  return input
}
function channelFrame(dt) {
  const moving=mode==='game' && !paused && !modal.open && !document.hidden && !room.waiting
  room.update(dt,moving?command():null)
  hud.signal()
  if(room.pending?.kind==='leave' || !room.player) return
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
function frame(now) {
  const dt=Math.max(0,Math.min(.1,(now-last)/1000))
  last=now
  if(room && !document.hidden) channelFrame(dt)
  if(!document.hidden && !modal.open) {
    if(!reduce) clock+=dt
    if(mode==='home') stage.aquarium(clock,school,null,0,reduce)
    else if(mode==='studio') lab.draw(dt,clock,reduce)
    else if(room && room.player && !paused) {
      stage.world(w,false,reduce,hud.draw)
      status()
    }
    else if(!room && !paused) {
      accumulator+=dt
      while(accumulator>=DT && !w.over) {
        advance(w,command())
        accumulator-=DT
      }
      stage.world(w,false,reduce)
      status()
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
    hud=teamHud(room)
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
  lab=workshop({stage,show,play,home,finish,persistence,online:!!room})
  setLanguage(language)
  document.querySelector('nav').inert=false
  if(room) show('home')
  else if(params.has('lab')) lab.enter()
  else if(params.has('play')) play()
  else home()
  requestAnimationFrame(frame)
})
