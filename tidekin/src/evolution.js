import { $,button,colors,icon } from './ui.js'
import { t,nameOf,language } from './language.js'
import { TYPES,cell } from './body.js'
import { attributes,issue,removeCell,roles } from './species.js'
import { MAX_CELLS,PIPS,attach,cellPrice,cost,grow,pips,prices } from './points.js'
import { traits } from './ecosystem.js'
import { portrait,preview } from './stage.js'

const shelves=[['feeding',['mouth','leaf','jaw']],['moving',['tail','cilia','jet']],
  ['defence',['spikes','venom','shell']],['senses',['eye']]]
// Upkeep is the only number that is better when it is low.
const meters=[
  ['speed',12,(s)=>s.speed],['agility',8,s=>s.turn],['sight',19,s=>s.sight],['appetite',26,(s,x)=>x.meal],
  ['sunlight',9,(s,x)=>x.light],['force',60,(s,x)=>x.bite],['toughness',5,(s,x)=>x.tough],['cost',6,s=>s.upkeep],
]
const SEGMENTS=14

export function evolution({stage,show,finish}) {
  let parent,draft,actor,budget,pick,history,hover,keeps,founds,note,pop=0,view,drag
  const sockets=$('sockets'),rows=new Map(),bars=new Map()
  const number=v=>v.toLocaleString(language,{maximumFractionDigits:1})
  const left=(d=draft)=>budget-cost(parent,d)

  for(const [title,keys] of shelves) {
    const group=document.createElement('div'),heading=document.createElement('h3')
    group.className='shelf'
    heading.dataset.i=title
    group.append(heading)
    for(const key of keys) {
      const trait=TYPES.indexOf(key),row=document.createElement('div')
      row.className='part'
      row.id='part-'+key
      row.style.setProperty('--color',colors[trait])
      const grab=button(''),image=document.createElement('canvas')
      grab.className='grab'
      image.width=54;image.height=44
      portrait(image,preview({genome:[cell(TYPES.map((_,i)=>i===trait ? 100 : 0),1)]}),-.2)
      grab.append(image)
      const text=document.createElement('div'),name=document.createElement('strong'),use=document.createElement('span'),dots=document.createElement('span')
      name.dataset.i=key
      use.dataset.i=key+'Use'
      use.className='use'
      dots.className='pips'
      text.append(name,use,dots)
      const minus=button('',()=>sell(trait)),plus=button('',()=>buy(trait))
      minus.className='minus square';plus.className='plus gold'
      const less=document.createElement('i'),more=document.createElement('i'),price=document.createElement('b')
      icon(less,'minus');icon(more,'plus')
      minus.append(less)
      plus.append(more,price)
      for(const [el,next] of [[plus,()=>bought(trait)],[minus,()=>sold(trait)]]) {
        el.onpointerenter=e=>{if(e.pointerType==='mouse') {hover=next;measure()}}
        el.onfocus=()=>{if(el.matches(':focus-visible')) {hover=next;measure()}}
        el.onpointerleave=el.onblur=()=>{hover=null;measure()}
      }
      grab.onpointerdown=e=>carry(e,trait,image)
      grab.onclick=e=>{if(!e.detail) buy(trait)}
      row.append(grab,text,minus,plus)
      group.append(row)
      rows.set(trait,{row,grab,dots,minus,plus,price,key})
    }
    $('shelves').append(group)
  }
  for(const [key] of meters) {
    const row=document.createElement('div'),name=document.createElement('span'),out=document.createElement('b'),bar=document.createElement('div')
    row.className='stat'
    row.id='stat-'+key
    name.dataset.i=key
    bar.className='segments'
    bar.append(...Array.from({length:SEGMENTS},()=>document.createElement('i')))
    row.append(name,out,bar)
    $('stats').append(row)
    bars.set(key,{out,segments:[...bar.children]})
  }

  // --- the shop ---
  function bought(trait,where=pick) {
    if(where.angle!==undefined) {
      const genome=attach(draft.genome,trait,where.parent,where.angle)
      return genome && {...draft,genome}
    }
    const next=grow(draft.genome[where.cell],trait,1)
    return next && {...draft,genome:draft.genome.with(where.cell,next)}
  }
  function sold(trait) {
    const next=pick.cell!==undefined && grow(draft.genome[pick.cell],trait,-1)
    return next ? {...draft,genome:draft.genome.with(pick.cell,next)} : null
  }
  function commit(next) {
    history.push({draft,pick})
    const paid=left()-left(next)
    // Autonomous relatives need a goal their body can still reach.
    if(issue(next)) next={...next,role:roles.find(role=>!issue({...next,role}))??next.role}
    draft=next
    pop=1
    if(paid) {
      const tag=document.createElement('span')
      tag.textContent=(paid>0 ? '−' : '+')+Math.abs(paid)
      tag.className=paid>0 ? 'paid' : 'refund'
      tag.onanimationend=()=>tag.remove()
      $('purse').append(tag)
    }
    update()
  }
  function buy(trait,where=pick) {
    const next=bought(trait,where)
    if(!next || left(next)<0) return refuse(next)
    const fresh=next.genome.length>draft.genome.length
    const chosen=fresh ? {cell:next.genome.length-1} : where
    commit(next)
    pick=chosen
    update()
  }
  function sell(trait) {
    const next=sold(trait)
    if(next) commit(next)
  }
  function refuse(next) {
    tell(next ? 'tooDear' : draft.genome.length>=MAX_CELLS && pick.angle!==undefined ? 'maxCells' : 'cellFull')
    $('purse').classList.remove('short')
    void $('purse').offsetWidth
    if(next) $('purse').classList.add('short')
  }
  let hush
  function tell(key) {
    clearTimeout(hush)
    note=key
    hush=setTimeout(()=>{note=null;advise()},2600)
    advise()
  }

  // --- the body on the slide ---
  function buds() {
    if(draft.genome.length>=MAX_CELLS) return []
    const r=.72,list=[]
    for(let k=0;k<12;k++) for(const p of actor.body.parts) {
      // Six even steps first, then the gaps between them.
      const angle=Math.PI/6+(k<6 ? 2*k : 2*k-11)*Math.PI/6,d=(p.r+r)*.95
      const x=p.x+d*Math.cos(angle),y=p.y+d*Math.sin(angle)
      if(actor.body.parts.some(q=>q!==p && Math.hypot(q.x-x,q.y-y)<(q.r+r)*.93)) continue
      if(list.some(b=>Math.hypot(b.x-x,b.y-y)<1.55)) continue
      list.push({parent:p.index,angle,x,y,r:.62})
    }
    return list.slice(0,12)
  }
  function place() {
    const box=$('mold').getBoundingClientRect(),canvas=stage.canvas.getBoundingClientRect()
    const reach=actor.body.radius+1.35
    const scale=Math.min(box.width/2/reach,box.height/2/reach,Math.max(56,box.height*.19))
    view={x:box.left-canvas.left+box.width/2,y:box.top-canvas.top+box.height/2,scale,w:box.width,h:box.height,
      left:box.left+box.width/2,top:box.top+box.height/2}
    const spots=[...actor.body.parts.map(p=>({kind:'cell',index:p.index,x:p.x,y:p.y,r:p.r})),
      ...(drag?.cell ? [] : buds().map(b=>({kind:'bud',...b})))]
    while(sockets.childElementCount>spots.length) sockets.lastElementChild.remove()
    while(sockets.childElementCount<spots.length) {
      const b=button('')
      b.append(document.createElement('i'))
      icon(b.firstChild,'plus')
      b.onpointerdown=press;b.onpointermove=turn;b.onlostpointercapture=()=>{
        if(drag?.cell) {drag=null;place()}
      }
      b.onclick=()=>choose(b.spot)
      sockets.append(b)
    }
    const dear=left()<cellPrice(draft.genome.length+1)+Math.min(...prices)
    for(const [i,s] of spots.entries()) {
      const b=sockets.children[i],bud=s.kind==='bud',size=bud ? Math.max(32,Math.min(46,.8*scale)) : Math.max(30,2*s.r*scale)
      b.spot=s
      b.className=s.kind+(bud && dear ? ' dear' : '')
      b.style.cssText=`width:${size}px;height:${size}px;left:${box.width/2+s.x*scale}px;top:${box.height/2+s.y*scale}px`
      const name=bud ? t('add') : t('cell')+' '+(s.index+1)
      b.title=bud ? name : ''
      b.setAttribute('aria-label',name)
      b.setAttribute('aria-pressed',bud ? pick.angle!==undefined && pick.parent===s.parent && Math.abs(pick.angle-s.angle)<.01 : pick.cell===s.index)
    }
  }
  function choose(s) {
    pick=s.kind==='bud' ? {parent:s.parent,angle:s.angle} : {cell:s.index}
    update()
  }
  function press(e) {
    const {spot}=e.currentTarget
    if(spot.kind!=='cell' || !spot.index || e.button>0) return
    drag={cell:true,index:spot.index,x:e.clientX,y:e.clientY,before:draft}
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  // Moving a cell around its neighbour costs nothing.
  function turn(e) {
    if(!drag?.cell || (!drag.live && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<7)) return
    if(!drag.live) {drag.live=true;history.push({draft,pick});pick={cell:drag.index}}
    const own=draft.genome[drag.index],base=actor.body.parts[own.parent]
    const x=(e.clientX-view.left)/view.scale,y=(e.clientY-view.top)/view.scale
    draft={...draft,genome:draft.genome.with(drag.index,{...own,angle:Math.atan2(y-base.y,x-base.x)})}
    update()
  }
  // Drag a part from the shelf onto a cell or an empty socket.
  function carry(e,trait,image) {
    if(e.button>0 || drag) return
    const grab=e.currentTarget,ghost=document.createElement('canvas')
    let moved=false,over=null
    drag={part:true}
    ghost.width=image.width;ghost.height=image.height
    ghost.getContext('2d').drawImage(image,0,0)
    ghost.className='ghost'
    grab.setPointerCapture(e.pointerId)
    const target=e=>document.elementFromPoint(e.clientX,e.clientY)?.closest('#sockets button')
    grab.onpointermove=m=>{
      if(!moved && Math.hypot(m.clientX-e.clientX,m.clientY-e.clientY)<6) return
      if(!moved) {moved=true;document.querySelector('main').append(ghost)}
      ghost.style.transform=`translate(${m.clientX}px,${m.clientY}px) translate(-50%,-50%)`
      const next=target(m)
      if(next===over) return
      over?.classList.remove('over')
      over=next
      over?.classList.add('over')
    }
    grab.onlostpointercapture=()=>{
      grab.onpointermove=grab.onpointerup=grab.onlostpointercapture=null
      over?.classList.remove('over')
      ghost.remove()
      drag=null
    }
    grab.onpointerup=u=>{
      const spot=target(u)?.spot
      if(!moved) buy(trait)
      else if(spot) buy(trait,spot.kind==='bud' ? {parent:spot.parent,angle:spot.angle} : {cell:spot.index})
    }
  }

  // --- readouts ---
  function measure() {
    const next=hover?.(),from=next ? draft : parent,to=next || draft
    const read=d=>{
      const s=attributes(preview(d).body),x=traits(d)
      return meters.map(([,,fn])=>fn(s,x))
    }
    const a=read(from),b=read(to)
    for(const [i,[key,full]] of meters.entries()) {
      const {out,segments}=bars.get(key),n=v=>Math.round(Math.min(1,v/full)*SEGMENTS)
      const low=n(Math.min(a[i],b[i])),high=n(Math.max(a[i],b[i]))
      const change=b[i]-a[i],good=key==='cost' ? change<0 : change>0
      out.textContent=number(b[i])
      out.className=Math.abs(change)<.05 ? '' : good ? 'better' : 'worse'
      for(const [k,el] of segments.entries()) el.className=k<low ? 'on' : k<high ? good ? 'better' : 'worse' : ''
    }
    $('evolution').classList.toggle('peek',!!next)
  }
  function advise() {
    const key=note ?? (issue(draft) || (drained() ? 'leafJaw' : ''))
    $('advice').textContent=key ? t(key) : ''
    $('advice').hidden=!key
  }
  const drained=()=>actor.body.parts.some(p=>pips(draft.genome[p.index])[3] && !p.j)
  function update() {
    if(pick.cell>=draft.genome.length) pick={cell:draft.genome.length-1}
    actor=preview(draft)
    const money=left(),fresh=pick.angle!==undefined
    const own=fresh ? TYPES.map(()=>0) : pips(draft.genome[pick.cell])
    const total=own.reduce((a,b)=>a+b),extra=fresh ? cellPrice(draft.genome.length+1) : 0
    $('points').textContent=money
    $('cellName').textContent=fresh ? t('newCell') : t('cell')+' '+(pick.cell+1)
    $('cellRoom').textContent=fresh ? extra+' DNA' : total+' / '+PIPS
    $('tissue').replaceChildren(...own.flatMap((n,i)=>Array(n).fill(colors[i])).concat(Array(PIPS-total).fill('')).map(color=>{
      const el=document.createElement('i')
      el.style.background=color
      return el
    }))
    $('discard').hidden=fresh || !pick.cell
    $('undo').disabled=!history.length
    for(const [i,r] of rows) {
      const price=prices[i]+extra
      r.price.textContent=price
      r.plus.classList.toggle('dear',price>money || total>=PIPS)
      r.plus.setAttribute('aria-label',t('buy')+': '+t(r.key)+', '+price+' DNA')
      r.minus.setAttribute('aria-label',t('sell')+': '+t(r.key))
      r.grab.setAttribute('aria-label',t(r.key)+', '+price+' DNA')
      r.minus.disabled=!own[i] || total<2
      r.dots.replaceChildren(...Array.from({length:own[i]},()=>document.createElement('i')))
    }
    $('hatch').disabled=!!issue(draft)
    $('outcome').textContent=t(actor.body.plant ? 'regrows' : 'mortal')+' '+
      (founds ? t('founds')+' '+t(founds)+'.' : keeps ? t('keeps') : t('spend'))
    place()
    measure()
    advise()
  }
  $('discard').onclick=()=>{
    const genome=structuredClone(draft.genome),base=genome[pick.cell].parent
    removeCell(genome,pick.cell)
    pick={cell:base}
    commit({...draft,genome})
  }
  function undo() {
    if(!history.length || drag) return
    ;({draft,pick}=history.pop())
    pop=.6
    update()
  }
  $('undo').onclick=undo
  $('evolveBack').onclick=()=>finish()
  $('hatch').onclick=()=>finish(draft)

  return {
    undo,back:()=>finish(),
    enter(design,options) {
      parent=draft=structuredClone(design)
      ;({budget,keeps,founds}=options)
      pick={cell:0};history=[];hover=note=drag=null;pop=0
      show('evolution')
      $('kind').textContent=nameOf(design)
      $('step').textContent=t('generation')+' '+(options.generation+1)
      $('shelves').scrollTop=0
      update()
    },
    localize() {if(draft) update()},
    draw(dt,time,still) {
      const box=$('mold').getBoundingClientRect()
      if(box.width!==view.w || box.height!==view.h) place()
      pop=still ? 0 : Math.max(0,pop-dt*3.2)
      stage.dish(time,actor,view.x,view.y,view.scale*(1+.085*Math.sin(pop*Math.PI)),still)
    },
  }
}
