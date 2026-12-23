import { $,button,clock,colors,count,icon,popup,toast,touch } from './ui.js'
import { t,nameOf } from './language.js'
import { library } from './bay.js'
import { DT } from './sea.js'
import { ocean,tally } from './ecosystem.js'
import { NEAR,SPEEDS,near,watch } from './tides.js'
import { profile } from './families.js'
import { almanac,track } from './almanac.js'
import { Panorama,shade } from './panorama.js'
import { Graph,inks } from './graph.js'
import { engine } from './worlds.js'
import { portrait,preview } from './stage.js'

const CLOSE=44              // pixels per unit, the closest look
const roles=['graze','bask','hunt']
const kinds={graze:'roleName',bask:'baskName',hunt:'huntName'}

// One onlooker with an ocean of their own.
export function vivarium(rules) {
  const w=ocean(rules.seed,library,engine(rules)),memo={}
  let ticks=0
  return {
    w,rules,speed:1,paused:false,leads:true,
    advance(dt,eye) {
      if(eye.pick!==memo.id) memo.id=eye.pick
      if(!this.paused) ticks=watch(w,ticks+dt/DT*this.speed,near(eye),this.speed)
    },
    step(eye) {watch(w,near(eye).length ? 6 : 45,near(eye),1,50)},
    set(change) {Object.assign(this,change)},
    card:()=>memo.id ? track(w,memo) : null,
    counts:()=>tally(w),
    page:()=>almanac(w),
  }
}

// The camera, the controls and the panels. Where the creatures live, on this
// device or with the host of a channel, is up to the source.
export function observer({stage,show,leave,renew,join}) {
  const view=stage.panorama=new Panorama(stage),cam={x:0,y:0,zoom:1},goal={x:0,y:0,zoom:1}
  let source,seen=[],chosen=0,follows=false,lit=0,families=false,trail=[],age=0,sampled=0,card,page
  const graphs=[new Graph($('rolesGraph'),roles.map((role,i)=>({label:['grazers','baskers','hunters'][i],ink:inks[role],value:r=>r[1+i]}))),
    new Graph($('sizeGraph'),[{label:'meanSize',ink:inks.size,value:r=>r[4]/10}],1)]
  for(const [i,speed] of SPEEDS.entries()) {
    const b=button(speed<1 ? '¼×' : speed+'×',()=>pace(speed))
    b.dataset.speed=speed
    b.title=t('speedTitle')+' '+(i+1)
    $('speeds').append(b)
  }
  // The whole map between the bars at the top and the bottom.
  const whole=()=>Math.min(.97*stage.w,Math.max(.7*stage.h,stage.h-190))/(2*source.w.radius)
  const limit=()=>{
    goal.zoom=Math.max(.75*whole(),Math.min(CLOSE,goal.zoom))
    const r=source.w.radius,d=Math.hypot(goal.x,goal.y)
    if(d>r) {goal.x*=r/d;goal.y*=r/d}
  }
  // Close enough for creatures that swim instead of glide.
  const lively=()=>Math.min(CLOSE,Math.max(touch() ? 12 : 16,Math.hypot(stage.w,stage.h)/2/(NEAR-1)))
  const eye=()=>({x:cam.x,y:cam.y,wide:stage.w/2/cam.zoom,high:stage.h/2/cam.zoom,
    half:Math.hypot(stage.w,stage.h)/2/cam.zoom,zoom:cam.zoom,pick:chosen,lit})

  function enter(next) {
    source=next
    seen=[];trail=[]
    pick(0)
    show('watch')
    Object.assign(goal,{x:0,y:0,zoom:whole()})
    // Dive a little way in, so that the first thing to see is moving.
    Object.assign(cam,{x:0,y:0,zoom:whole()})
    goal.zoom=Math.min(CLOSE,Math.max(whole()*2.2,5))
    $('watch').classList.remove('bare')
    controls()
    status()
  }
  function controls() {
    const {leads}=source
    icon($('hold').firstElementChild,source.paused ? 'play' : 'pause')
    $('hold').title=t(source.paused ? 'resume' : 'pause')
    $('hold').setAttribute('aria-label',$('hold').title)
    for(const el of [$('hold'),$('single'),$('renew'),...$('speeds').children]) el.disabled=!leads
    $('single').disabled=!leads || !source.paused
    for(const b of $('speeds').children) b.setAttribute('aria-pressed',Number(b.dataset.speed)===source.speed)
    $('playback').title=leads ? '' : t('hostPace')
    $('dive').hidden=!source.shared
  }
  function pace(speed) {
    if(!source.leads) return
    source.set({speed,paused:false})
    controls()
  }
  function hold() {
    if(!source.leads) return
    source.set({paused:!source.paused})
    controls()
  }
  function single() {
    if(source.leads && source.paused) source.step(eye())
  }

  // --- the camera ---
  function zoom(factor,at) {
    const before=goal.zoom
    goal.zoom*=factor
    limit()
    if(!at || follows) return
    // Keep the water under the cursor where it is.
    const k=1/before-1/goal.zoom
    goal.x+=(at.x-stage.w/2)*k
    goal.y+=(at.y-stage.h/2)*k
    limit()
  }
  function pan(dx,dy) {
    if(follows) {follows=false;hud()}
    goal.x-=dx/cam.zoom;goal.y-=dy/cam.zoom
    limit()
    // The hand holds the water: no easing while it moves.
    cam.x=goal.x;cam.y=goal.y
  }
  function overview() {
    follows=false
    Object.assign(goal,{x:0,y:0,zoom:whole()})
    hud()
  }
  const fingers=new Map()
  let gap=0,moved=0
  const box=$('watch')
  const local=e=>{const r=stage.canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
  box.onpointerdown=e=>{
    if(e.target!==box) return
    box.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId,local(e))
    if(fingers.size===1) moved=0
    gap=0
  }
  box.onpointermove=e=>{
    const old=fingers.get(e.pointerId)
    if(!old) return
    const now=local(e)
    fingers.set(e.pointerId,now)
    if(fingers.size===1) {
      moved+=Math.hypot(now.x-old.x,now.y-old.y)
      if(moved>5) pan(now.x-old.x,now.y-old.y)
      return
    }
    const [a,b]=fingers.values(),wide=Math.max(20,Math.hypot(a.x-b.x,a.y-b.y))
    moved=99
    if(gap) zoom(wide/gap,{x:(a.x+b.x)/2,y:(a.y+b.y)/2})
    cam.zoom=goal.zoom
    if(!follows) {cam.x=goal.x;cam.y=goal.y}
    gap=wide
  }
  box.onlostpointercapture=e=>{
    const at=fingers.get(e.pointerId)
    fingers.delete(e.pointerId)
    gap=0
    if(!fingers.size && moved<=5 && at) touchAt(at)
  }
  box.addEventListener('wheel',e=>{
    if(e.target!==box) return
    e.preventDefault()
    zoom(Math.exp(-Math.max(-60,Math.min(60,e.deltaY*(e.deltaMode ? 20 : 1)))*.004),local(e))
  },{passive:false})
  function touchAt({x,y}) {
    let best=0,limit=touch() ? 26 : 16
    for(const [o,p] of seen) {
      const gap=Math.hypot((p.x-cam.x)*cam.zoom+stage.w/2-x,(p.y-cam.y)*cam.zoom+stage.h/2-y)-(o.body?.radius??1.2)*cam.zoom
      if(gap<limit) {limit=gap;best=o.id}
    }
    pick(best)
  }

  // --- one creature ---
  function pick(id) {
    chosen=id
    follows=!!id
    lit=0
    trail=[]
    card=null
    $('card').hidden=!id
    // From far away, come close enough to see who it is.
    if(id) {goal.zoom=Math.max(goal.zoom,lively());age=1}
    if(source) hud()
  }
  function hud() {
    $('chase').setAttribute('aria-pressed',follows)
    $('kinship').setAttribute('aria-pressed',!!lit)
    $('hues').setAttribute('aria-pressed',families)
  }
  function neighbour(step) {
    const list=[...source.w.animals,...source.w.sleepers].filter(o=>!lit || o.design.clan===lit).map(o=>o.id).sort((a,b)=>a-b)
    if(!list.length) return
    const i=list.findIndex(id=>id>=chosen),keep=lit
    pick(list.at(step<0 ? (i<0 ? list.length : i)-1 : (list[i]===chosen ? i+1 : Math.max(0,i))%list.length))
    lit=keep
    hud()
  }
  const chips=$('organs')
  function describe() {
    const c=source.card()
    // A guest waits for the first answer of the host.
    if(c===undefined) return
    if(!c) {
      if(chosen) {toast(t('lineEnded'));pick(0)}
      return
    }
    if(c.heir && card) toast(t('heirTakes'))
    const fresh=!card || card.design!==c.design
    card=c
    chosen=c.id
    if(follows && !cam.near) {goal.x=c.x;goal.y=c.y}
    $('cardName').textContent=c.owner ? source.nameOf?.(c.owner)??t('player') : c.clan?.name??nameOf(c.design)
    $('cardKind').textContent=t(kinds[c.design.role])+(c.clan ? ', '+t('ofFamily').replace('{n}',count(c.clan.count)) : '')
    $('cardEnergy').value=c.energy
    $('cardEnergy').style.setProperty('--bar',c.energy<28 ? '#ff8982' : '#74e6ce')
    $('cardFacts').replaceChildren(...[['generation',count(c.gen)],['ageLabel',clock(c.age)],['kidsLabel',count(c.kids)],['doing',c.act ? t(c.act) : '']]
      .filter(([,v])=>v).map(([key,value])=>{
        const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd')
        dt.textContent=t(key);dd.textContent=value
        row.append(dt,dd)
        return row
      }))
    $('ancestry').hidden=!c.line.length
    $('ancestry').textContent=t('descends')+' '+c.line.join(', ')
    $('kinship').hidden=!c.clan
    if(!fresh) return
    const canvas=$('cardPortrait')
    canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height)
    portrait(canvas,preview(c.design),-.25)
    chips.replaceChildren(...profile(c.design).tissue.map((n,i)=>[n,i]).filter(([n])=>n).sort((a,b)=>b[0]-a[0]).map(([n,i])=>{
      const row=document.createElement('div'),name=document.createElement('span'),bar=document.createElement('span'),value=document.createElement('b')
      row.style.setProperty('--color',colors[i])
      name.textContent=t(['mouth','leaf','tail','jaw','eye','spikes','venom','shell','cilia','jet'][i])
      bar.className='amount'
      bar.style.setProperty('--n',Math.min(1,n/16))
      value.textContent=n
      row.append(name,bar,value)
      return row
    }))
  }

  // --- the whole ocean ---
  function status() {
    const n=source.counts()
    for(const role of roles) $('n-'+role).textContent=count(n[role])
    $('tideClock').textContent=clock(source.w.tide)
    $('lensValue').textContent=Math.round(100*cam.zoom/16)+'%'
  }
  function sentence(n) {
    return t('news-'+n.kind).replace('{name}',n.name).replace('{from}',n.from).replace('{n}',count(n.n)).replace('{role}',t(kinds[n.role]).toLowerCase())
  }
  function census() {
    page=source.page()
    if(!page) return
    for(const g of graphs) g.draw(page.rows)
    const now=page.rows.at(-1)
    for(const [i,role] of roles.entries()) $('g-'+role).textContent=count(now[1+i])
    $('g-size').textContent=(now[4]/10).toLocaleString(document.documentElement.lang,{maximumFractionDigits:1})
    $('census-sum').textContent=t('censusSum').replace('{births}',count(page.births)).replace('{deaths}',count(page.deaths))
      .replace('{families}',count(page.families)).replace('{cells}',page.record)
    $('clans').replaceChildren(...page.clans.map(c=>{
      const row=button('',()=>{
        $('almanac').close()
        pick(0)
        lit=c.id
        overview()
        toast(t('familyShown').replace('{name}',c.name))
      })
      const image=document.createElement('canvas'),name=document.createElement('b'),text=document.createElement('span'),n=document.createElement('strong')
      image.width=66;image.height=52
      portrait(image,preview(c.design),-.25)
      name.textContent=c.name
      text.textContent=t(kinds[c.role])+', '+(c.from ? t('familyFrom').replace('{from}',c.from) : t('familyFirst'))
      n.textContent=count(c.count)
      row.style.setProperty('--clan',shade(c.id))
      row.append(image,name,text,n)
      return row
    }))
    $('news').replaceChildren(...page.news.toReversed().slice(0,12).map(n=>{
      const row=document.createElement('li'),time=document.createElement('time')
      time.textContent=clock(n.at)
      row.append(time,sentence(n))
      return row
    }))
    $('newsNone').hidden=!!page.news.length
  }
  function openCensus() {
    $('almanac').showModal()
    source.reading=true
    page=null
    census()
  }
  $('almanac').onclose=()=>{if(source) source.reading=false}
  $('almanac').onclick=e=>{if(e.target===$('almanac')) $('almanac').close()}
  $('almanacClose').onclick=()=>$('almanac').close()

  // Everybody else who swims or watches in the same water.
  const flags=new Map()
  function company() {
    const here=source.company?.()??[],used=new Set()
    for(const p of here) {
      const x=(p.x-cam.x)*cam.zoom+stage.w/2,y=(p.y-cam.y)*cam.zoom+stage.h/2
      used.add(p.id)
      let el=flags.get(p.id)
      if(!el) {
        const mark=document.createElement('i')
        el=button('',()=>visit(p.id))
        icon(mark,p.swims ? 'user' : 'eye')
        el.append(mark,document.createElement('span'))
        el.dataset.id=p.id
        flags.set(p.id,el)
        $('company').append(el)
      }
      el.style.color=p.tint
      if(el.lastChild.textContent!==p.name) el.lastChild.textContent=p.name
      const px=Math.max(84,Math.min(stage.w-84,x)),py=Math.max(76,Math.min(stage.h-100,y))
      el.style.transform='translate('+Math.round(px)+'px,'+Math.round(py)+'px) translate(-50%,-50%)'
    }
    for(const [id,el] of flags) if(!used.has(id)) {el.remove();flags.delete(id)}
  }
  function visit(id) {
    const p=source.company().find(p=>p.id===id)
    if(!p) return
    if(p.pick) {pick(p.pick);return}
    follows=false
    Object.assign(goal,{x:p.x,y:p.y,zoom:Math.max(goal.zoom,p.zoom??lively())})
    limit()
    hud()
  }

  function exit() {
    if(source.shared || source.w.tide<60) leave()
    else popup(t('leaveWatch'),[t('leaveWatchHint')],[['stay'],['leaveOcean',leave]])
  }
  function close() {
    source?.close?.()
    source=null
    for(const el of flags.values()) el.remove()
    flags.clear()
    if($('almanac').open) $('almanac').close()
  }
  $('watchBack').onclick=exit
  $('hold').onclick=hold
  $('single').onclick=single
  $('closer').onclick=()=>zoom(1.4)
  $('further').onclick=()=>zoom(1/1.4)
  $('whole').onclick=overview
  $('population').onclick=openCensus
  $('renew').onclick=()=>renew(source)
  $('dive').onclick=()=>join()
  $('bare').onclick=()=>{
    const bare=box.classList.toggle('bare')
    icon($('bare').firstElementChild,bare ? 'veil' : 'eye')
  }
  $('cardClose').onclick=()=>pick(0)
  $('cardPrevious').onclick=()=>neighbour(-1)
  $('cardNext').onclick=()=>neighbour(1)
  $('chase').onclick=()=>{follows=!follows;hud()}
  $('kinship').onclick=()=>{lit=lit ? 0 : card?.clan?.id??0;hud()}
  $('hues').onclick=()=>{families=!families;hud()}

  const held=new Set()
  function key(e) {
    if($('almanac').open) return
    if(e.key==='Escape') {
      e.preventDefault()
      if(e.repeat) return
      if(box.classList.contains('bare')) $('bare').click()
      else if(chosen) pick(0)
      else if(lit) {lit=0;hud()}
      else exit()
      return
    }
    if(e.code==='Space') {
      if(e.target.tagName==='BUTTON' && e.target.matches(':focus-visible')) return
      e.preventDefault()
      if(!e.repeat) hold()
    }
    if(e.code.startsWith('Arrow')) e.preventDefault()
    held.add(e.code)
    if(e.key==='.') single()
    if(e.key==='+' || e.key==='=') zoom(1.25)
    if(e.key==='-' || e.key==='_') zoom(1/1.25)
    if(e.repeat) return
    const n=Number(e.key)
    if(n>=1 && n<=SPEEDS.length) pace(SPEEDS[n-1])
    if(e.code==='KeyF') overview()
    if(e.code==='KeyH') $('bare').click()
    if(e.code==='KeyP') openCensus()
  }
  function glide(dt) {
    const x=+(held.has('ArrowLeft')||held.has('KeyA'))-(held.has('ArrowRight')||held.has('KeyD'))
    const y=+(held.has('ArrowUp')||held.has('KeyW'))-(held.has('ArrowDown')||held.has('KeyS'))
    if(x || y) pan(x*620*dt,y*620*dt)
  }

  return {
    enter,close,key,
    release:e=>held.delete(e.code),
    drop:()=>{held.clear();fingers.clear();gap=0},
    get source() {return source},
    localize() {if(source) {controls();card=null;if(chosen) describe()}},
    draw(dt,time,still) {
      const first=!stage.w
      stage.resize()
      if(first) limit()
      glide(dt)
      source.advance(dt,eye())
      const ease=still ? 1 : 1-Math.exp(-dt*9)
      cam.zoom*=(goal.zoom/cam.zoom)**ease
      if(follows && cam.near) {goal.x=cam.near.x;goal.y=cam.near.y}
      cam.x+=(goal.x-cam.x)*ease;cam.y+=(goal.y-cam.y)*ease
      seen=view.draw(source.w,cam,{chosen,lit,families,trail,still})
      if(chosen && cam.near && source.w.tide-sampled>.4) {
        sampled=source.w.tide
        trail.push({x:cam.near.x,y:cam.near.y})
        if(trail.length>40) trail.shift()
      }
      if(sampled>source.w.tide) sampled=0
      company()
      age+=dt
      if(age<.25) return
      age=0
      if(source.fresh) {source.fresh=false;controls()}
      status()
      if(chosen) describe()
      if($('almanac').open) census()
    },
  }
}
