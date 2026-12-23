import { $,button,popup,toast,icon } from './ui.js'
import { t,nameOf } from './language.js'
import { preview,portrait } from './stage.js'
import { REEF,sizes } from './worlds.js'

const jobs={join:'joining',leave:'leaving',evolve:'evolving'}

function write(el,text) {
  if(el.textContent!==text) el.textContent=text
}
function shieldTimer(container) {
  const timer=document.createElement('span'),symbol=document.createElement('i')
  timer.className='shield'
  icon(symbol,'shield')
  timer.append(symbol,document.createElement('span'))
  container.append(timer)
  return timer
}
function protection(timer,w,o) {
  const seconds=Math.ceil(o.protectedUntil-w.time)
  const hidden=!w.pvp || o.sheltered || !(seconds>0)
  if(timer.hidden!==hidden) timer.hidden=hidden
  if(!hidden) {
    if(timer.title!==t('shield')) timer.title=t('shield')
    write(timer.lastChild,seconds+'s')
  }
}

export async function chooseSwimmer(lab,play) {
  await lab.ready
  if($('modal').open || $('home').hidden && $('watch').hidden) return
  popup(t('pickSwimmer'),[t('chooseHint')],[['lab',()=>lab.enter()],['back']])
  $('modalText').firstChild.id='choiceHint'
  const list=document.createElement('div')
  list.id='choices'
  for(const d of lab.all()) {
    const item=button('',()=>{$('modal').close();play(d)})
    const portraitCanvas=document.createElement('canvas')
    portraitCanvas.width=86;portraitCanvas.height=66
    portrait(portraitCanvas,preview(d),-.15)
    const name=document.createElement('span')
    name.textContent=nameOf(d)
    const arrow=document.createElement('i')
    icon(arrow,'right')
    item.append(portraitCanvas,name,arrow)
    list.append(item)
  }
  $('modalText').append(list)
  list.firstElementChild.focus()
}

export function teamHud(room,{change}) {
  const panel=$('channel'),network=$('network'),radar=$('radar').getContext('2d')
  const rules=$('pvpSettings').content.firstElementChild,toggle=rules.querySelector('button')
  const badge=$('pvpBadge'),shield=shieldTimer(badge)
  const labels=new Map()
  let lastPlayer,lastScore,lastHelp,lastPvp
  panel.hidden=false
  $('play').querySelector('span').dataset.i='joinReef'
  panel.onclick=()=>{
    const now=room.world?.choice
    popup(t('reefSettings'),[t('worldNow').replace('{map}',t(Object.keys(sizes).find(k=>sizes[k]===(now?.size??REEF))))
      .replace('{life}',t(now?.evolving ? 'lifeEvolves' : 'lifeSettled')),t('teamPerk'),t('roomGoal')],
      [...(room.canSetPvp ? [['changeWorld',change]] : []),['back']])
    showRules()
  }
  toggle.onclick=()=>{
    if(room.setPvp(!room.world?.pvp)) signal()
  }
  function showRules() {
    $('modalText').prepend(rules)
    signal()
    $('modal').scrollTop=0
  }
  function mode(enabled) {
    if(lastPvp!==enabled) {
      if(lastPvp!==undefined && !$('modal').open) toast(t(enabled?'pvpEnabled':'pvpDisabled'))
      lastPvp=enabled
      badge.hidden=!enabled
      panel.classList.toggle('pvp',enabled)
    }
    write($('roomMode'),enabled?'PvP':t('roomTitle'))
    if(!$('modal').open) return
    const hint=$('choiceHint')
    if(hint) write(hint,t(enabled?'choosePvp':'chooseHint'))
    if(!rules.isConnected) return
    const disabled=!room.canSetPvp
    if(toggle.disabled!==disabled) toggle.disabled=disabled
    if(toggle.getAttribute('aria-checked')!==String(enabled)) toggle.setAttribute('aria-checked',String(enabled))
    write($('pvpState'),t(enabled?'pvpOn':'pvpOff'))
    write($('pvpHint'),t(enabled?'pvpBite':'pvpSafe')+(room.host?'':' '+t('pvpHost')))
  }

  // The shared water shows teammates. A large map has its own chart.
  function dress(online,wide) {
    $('crew').hidden=!online
    $('radar').hidden=wide
    for(const el of labels.values()) el.remove()
    labels.clear()
  }
  function signal(here=true) {
    const key=!here ? '' : room.session.connection.get()==='closed' ? 'closed' :
      room.waiting ? 'waiting' : jobs[room.pending?.kind]
    network.hidden=!key
    if(key && network.textContent!==t(key)) network.textContent=t(key)
    write($('channelCount'),String(room.count))
    if(room.world && here) mode(room.world.pvp)
    if(room.error) {toast(t(room.error));room.error=null}
  }
  function draw(w,stage) {
    if(lastScore!==undefined && w.colonies>lastScore) toast(t('settled'))
    if(lastPlayer && lastPlayer!==w.player.id && w.player.respawned) toast(t('respawn'))
    lastPlayer=w.player.id;lastScore=w.colonies
    protection(shield,w,w.player)
    if(w.player.helped>0 && w.time-w.player.helped<.6 && lastHelp!==w.player.helped) {
      lastHelp=w.player.helped
      $('energy').classList.add('boosted')
      $('hpBar').title=t('shared')
    } else if(!(w.time-w.player.helped<.6)) {
      $('energy').classList.remove('boosted')
      $('hpBar').removeAttribute('title')
    }
    $('swimmers').textContent=w.roster.size
    $('colonyScore').textContent=w.colonies
    radar.clearRect(0,0,116,116)
    const k=54/w.radius,seen=new Set()
    radar.fillStyle='#ffdc7354'
    for(const z of w.suns) {
      radar.beginPath()
      radar.arc(58+k*z.x,58+k*z.y,k*z.r,0,Math.PI*2)
      radar.fill()
    }
    radar.strokeStyle='#c9fff337'
    radar.strokeRect(58+k*stage.x-k*stage.w/2/stage.zoom,58+k*stage.y-k*stage.h/2/stage.zoom,
      k*stage.w/stage.zoom,k*stage.h/stage.zoom)
    const swimmers=w.animals.filter(o=>o.owner)
    for(const o of swimmers) {
      o.tint=room.tint(o.owner)
      if(o===w.player) continue
      const x=Math.round(58+o.x*k),y=Math.round(58+o.y*k)
      radar.fillStyle=o.sheltered?'#8099ac':o.tint
      radar.fillRect(x-2,y-2,5,5)
      const left=Math.round(stage.w/2+(o.x-stage.x)*stage.zoom)
      const center=Math.round(stage.h/2+(o.y-stage.y)*stage.zoom)
      if(left<0 || left>stage.w || center<0 || center>stage.h || seen.size>=16) continue
      const offset=(o.body.radius+.25)*stage.zoom+6
      const overlap=Math.abs(left-stage.w/2)<w.player.body.radius*stage.zoom+74 &&
        Math.abs(center-offset-stage.h/2-16)<w.player.body.radius*stage.zoom+22
      const below=center-offset<35 || (center>stage.h/2 && overlap && center+offset+34<stage.h)
      const top=below ? center+offset : center-offset
      seen.add(o.owner)
      let el=labels.get(o.owner)
      if(!el) {
        el=document.createElement('div')
        el.className='ally'
        const caption=document.createElement('header')
        caption.append(document.createElement('span'))
        shieldTimer(caption)
        el.append(caption,document.createElement('div'))
        $('labels').append(el)
        labels.set(o.owner,el)
      }
      const person=room.members.get(o.owner)
      const name=(person?.name||nameOf(o.design))+(o.sheltered?' · '+t('sheltered'):'')
      write(el.firstChild.firstChild,name)
      protection(el.firstChild.lastChild,w,o)
      el.style.color=o.tint
      el.lastChild.style.width=Math.ceil(o.energy)+'%'
      const margin=Math.min(80,stage.w*.175)
      const pos=Math.max(margin,Math.min(stage.w-margin,left))
      el.style.transform='translate('+pos+'px,'+top+'px) translate(-50%,'+(below?'0':'-100%')+')'
    }
    for(const [id,el] of labels) if(!seen.has(id)) {el.remove();labels.delete(id)}
    const x=Math.round(58+k*w.player.x),y=Math.round(58+k*w.player.y)
    radar.fillStyle='#fff9d6'
    radar.fillRect(x-3,y-3,7,7)
    radar.fillStyle='#f0a330'
    radar.fillRect(x-1,y-1,3,3)
  }
  return {signal,draw,showRules,dress}
}
