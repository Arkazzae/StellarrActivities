import { $,button,popup,toast } from './ui.js'
import { t,nameOf,language } from './language.js'
import { SHELVES } from './store.js'
import { library } from './bay.js'
import { TICKS,TRAIN_SEED,train,trial } from './training.js'
import { ACTIONS,step,POLICY_SIZE } from './sea.js'
import { cell,TYPES } from './body.js'
import { roles,habitats,newCell,removeCell,setShare,attributes,issue,clamp } from './species.js'
import { preview,portrait } from './stage.js'

const colors=['#8af5d4','#c4f687','#ffb96e','#ff8a86','#a3c6ff','#ffd777','#dfa0fe','#bad8e9','#79edf3','#ff95ba']
const tools=document.querySelector('.tools')
const value=(id,v)=>$(id).textContent=v
const pct=n=>Number.isFinite(n)?n+'%':'—'

export function workshop({stage,show,play,home,finish,persistence,online}) {
  let index=0,original,design,actor,selected,limit,evolving,arena,dirty,task,example,drag,lastQ
  let custom=[],storage=null,loaded=false
  const ready=persistence.then(async repo=>{
    const saved=await repo.load()
    storage=repo
    custom=saved
  }).catch(()=>toast(t('offline'))).finally(()=>{
    loaded=true
    if(design) {catalog();buttons()}
  })
  const all=()=>[...library,...custom]
  const current=()=>design.genome[selected]
  const number=v=>v.toLocaleString(language,{maximumFractionDigits:2})

  for(const [i,key] of TYPES.entries()) {
    const row=document.createElement('label')
    const image=document.createElement('canvas')
    image.width=36;image.height=30
    const genes=TYPES.map((_,j)=>i===j?100:0)
    portrait(image,preview({genome:[cell(genes,1)]}),-.25)
    const input=document.createElement('input')
    input.type='range';input.min=0;input.max=100;input.id='gene-'+key
    input.oninput=()=>{
      setShare(current().genes,i,input.valueAsNumber)
      changed()
    }
    const label=document.createElement('span')
    label.dataset.i=key
    const out=document.createElement('output')
    out.id='out-'+key;out.htmlFor.add(input.id)
    row.style.setProperty('--color',colors[i])
    row.append(image,label,out,input)
    $('traits').append(row)
  }

  function catalog() {
    $('catalog').replaceChildren(...all().map((d,i)=>{
      const b=button('',()=>leave(()=>select(i)))
      b.setAttribute('aria-pressed',i===index)
      b.title=nameOf(d)
      b.setAttribute('aria-label',b.title)
      const pic=document.createElement('canvas')
      pic.width=72;pic.height=64
      portrait(pic,preview(d),-.15)
      b.append(pic)
      return b
    }))
    $('catalog').children[index]?.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  function select(i) {
    index=(i+all().length)%all().length
    original=all()[index]
    reset()
    catalog()
  }
  function reset() {
    design=structuredClone(original)
    selected=0
    dirty=false
    task=example=lastQ=drag=null
    value('trainingInfo','')
    for(const [id,keys] of [['role',roles],['habitat',habitats]]) {
      $(id).replaceChildren(...keys.map(k=>new Option(t(k),k)))
      $(id).value=design[id]
    }
    update()
    tab(arena)
  }
  function enter(parent) {
    evolving=!!parent
    arena=false
    show('studio')
    for(const id of ['previous','next','catalog','catalogSave','trainTab']) $(id).hidden=evolving
    $('draftTip').hidden=!evolving
    value('studioTitle',t(evolving?'evolve':'lab'))
    limit=evolving ? Math.min(8,parent.genome.length+1):8
    if(evolving) {original=parent;reset()}
    else select(index)
  }
  function buttons() {
    const invalid=issue(design)
    value('warning',invalid?t(invalid):'')
    $('swim').disabled=!!invalid || !!task
    $('catalogSave').disabled=!!task || !loaded || !!invalid || !storage
    $('trainBtn').disabled=!!invalid
    $('trainBtn').textContent=t(task?'cancel':'trainBtn')
    $('trainingProgress').hidden=!task
    for(const id of ['role','habitat','rounds','buildTab']) $(id).disabled=!!task
  }
  function changed() {
    dirty=true
    if(!arena && issue(design)) {
      design.role=roles.find(role=>!issue({...design,role}))??design.role
      $('role').value=design.role
    }
    design.brain=null
    lastQ=example=null
    value('trainingInfo',t('resetBrain'))
    update()
  }
  function update() {
    actor=preview(design)
    const g=current(),b=actor.body,s=attributes(b)
    value('speciesName',nameOf(design))
    value('subtitle',arena?t('train'):t(design.role==='graze'?'roleName':design.role+'Name'))
    value('swim',evolving?t('hatch'):t(online?'joinAs':'swim')+' '+nameOf(design))
    value('cellCount',t('cell')+' '+(selected+1)+' / '+design.genome.length)
    if($('cells').childElementCount!==design.genome.length) {
      $('cells').replaceChildren(...design.genome.map((_,i)=>button(String(i+1),()=>{selected=i;update()})))
    }
    for(const [i,b] of [...$('cells').children].entries()) b.setAttribute('aria-pressed',selected===i)
    $('add').disabled=design.genome.length>=limit
    $('remove').disabled=selected===0
    $('orientation').hidden=!selected
    $('size').value=Math.round(g.r*100)
    $('angle').value=Math.round(g.angle*180/Math.PI)
    value('angleVal',$('angle').value+'°')
    value('sizeVal',number(g.r)+'×')
    for(const [i,k] of TYPES.entries()) {
      $('gene-'+k).value=g.genes[i]
      value('out-'+k,g.genes[i]+'%')
    }
    value('speed',number(s.speed))
    value('cost',number(s.upkeep)+'/s')
    value('sight',number(s.sight))
    value('objective',t(design.role+'Hint'))
    const brain=design.brain
    value('episodes',brain?.episodes ? number(brain.episodes)+' ×':t('untrained'))
    for(const k of ['before','after']) {
      value(k,pct(brain?.[k]))
      $(k+'Bar').value=brain?.[k]??0
    }
    buttons()
  }
  function tab(training) {
    arena=training
    $('build').hidden=arena
    $('arena').hidden=$('arenaReadout').hidden=!arena
    $('dragSurface').hidden=arena
    $('buildTab').setAttribute('aria-pressed',!arena)
    $('trainTab').setAttribute('aria-pressed',arena)
    value('subtitle',arena?t('train'):t(design.role==='graze'?'roleName':design.role+'Name'))
    tools.scrollTop=0
    example=null
  }
  function leave(fn) {
    const go=()=>{task=drag=null;fn()}
    if((dirty || task) && !evolving) popup(t('discard'),[],[['cancel'],['leave',go]])
    else go()
  }
  function back() {leave(()=>evolving?finish():home())}
  $('backHome').onclick=back
  $('previous').onclick=()=>leave(()=>select(index-1))
  $('next').onclick=()=>leave(()=>select(index+1))
  $('reset').onclick=reset
  $('buildTab').onclick=()=>tab(false)
  $('trainTab').onclick=()=>tab(true)
  $('size').oninput=e=>{current().r=e.target.valueAsNumber/100;changed()}
  $('angle').oninput=e=>{current().angle=e.target.valueAsNumber*Math.PI/180;changed()}
  $('add').onclick=()=>{
    design.genome.push(newCell(selected))
    selected=design.genome.length-1
    changed()
    $('cells').scrollLeft=$('cells').scrollWidth
  }
  $('remove').onclick=()=>{
    const parent=current().parent
    removeCell(design.genome,selected)
    selected=parent
    changed()
  }
  const pos=e=>{
    const {x,y,z}=stage.edit
    const rect=stage.canvas.getBoundingClientRect()
    return [(e.clientX-rect.x-x)/z,(e.clientY-rect.y-y)/z]
  }
  const surface=$('dragSurface')
  surface.onpointerdown=e=>{
    if(!stage.edit || drag || arena) return
    const [x,y]=pos(e)
    let near=Infinity
    for(const p of actor.body.parts) {
      const d=Math.hypot(p.x-x,p.y-y)/p.r
      if(d<1.3 && d<near) {near=d;selected=p.index}
    }
    if(!Number.isFinite(near)) return
    update()
    if(!selected) return
    const parent=actor.body.parts[current().parent]
    drag={id:e.pointerId,x:parent.x,y:parent.y}
    surface.setPointerCapture(e.pointerId)
  }
  surface.onpointermove=e=>{
    if(!drag || drag.id!==e.pointerId) return
    const [x,y]=pos(e)
    current().angle=Math.atan2(y-drag.y,x-drag.x)
    changed()
  }
  surface.onlostpointercapture=()=>drag=null
  for(const id of ['role','habitat']) $(id).onchange=e=>{design[id]=e.target.value;changed()}
  $('trainBtn').onclick=()=>{
    if(task) {task=lastQ=example=null;value('trainingInfo','')}
    else {
      task=train(design,Number($('rounds').value),TRAIN_SEED+(design.brain?.episodes??0))
      $('trainingProgress').value=0
    }
    buttons()
  }

  function saveDialog() {
    const mine=!!design.name
    if(!mine && custom.length>=SHELVES) return toast(t('full'))
    const actions=[['cancel']]
    if(mine) actions.push(['delete',()=>popup(nameOf(design),[t('removeAsk')],[['cancel'],['delete',()=>persist(null)]])])
    popup(t('save'),[],actions)
    $('saveForm').hidden=false
    $('creatureName').value=nameOf(design)
    value('saveWhere',t(storage.hosted?'account':'local'))
    $('creatureName').select()
  }
  let pending=false
  async function persist(item) {
    if(pending) return
    pending=true
    // Saving to a remote slot can finish after the dialog was dismissed.
    // Only close the form that started this request, and keep later edits.
    const dialogAction=$('modalActions').firstElementChild
    const currentDesign=design
    const next=custom.filter(d=>d.id!==design.id)
    if(item) next.push(structuredClone(item))
    const submit=$('saveForm').querySelector('button')
    submit.disabled=true
    const inForm=()=>item && $('modal').open && $('modalActions').firstElementChild===dialogAction
    try {
      await storage.save(next)
      custom=next
      if(inForm()) {
        $('modal').close()
        select(all().length-1)
      } else if(!item && design===currentDesign) {
        select(0)
      } else {
        index=Math.max(0,all().findIndex(d=>d.id===original.id))
        catalog()
      }
      if(item) toast(t('saved'))
    } catch {
      if(inForm()) value('saveWhere',t('saveError'))
      else toast(t('saveError'))
    } finally {pending=false;submit.disabled=false}
  }
  $('catalogSave').onclick=saveDialog
  $('saveForm').onsubmit=e=>{
    e.preventDefault()
    const name=$('creatureName').value.trim()
    if(!name) return
    const id=design.name ? design.id : 'custom-'+crypto.getRandomValues(new Uint32Array(2)).join('-')
    persist({...design,id,name})
  }
  $('swim').onclick=()=>evolving ? finish(design):play(design)
  let elapsed=0,cycle=0
  function draw(dt,time,still) {
    if(!arena) return stage.aquarium(time,[],actor,selected,still)
    if(task) {
      const deadline=performance.now()+7
      let record
      do {record=task.next()} while(!record.done && performance.now()<deadline)
      if(record.done) {
        design.brain=record.value
        dirty=true
        task=lastQ=example=null
        update()
        value('trainingInfo',t('complete'))
      } else {
        const {n,total,q}=record.value
        lastQ=q
        $('trainingProgress').max=total
        $('trainingProgress').value=n
        value('trainingInfo',t(n<=Number($('rounds').value)?'training':'testing')+' '+Math.round(100*n/total)+'%')
      }
    }
    if(!example || example.tick>=TICKS) {
      example=trial(design,((++cycle)*2654435761)>>>0,lastQ??design.brain?.q??new Float64Array(POLICY_SIZE))
      elapsed=0
    }
    elapsed+=dt*30
    while(elapsed>=1 && example.tick<TICKS) {step(example);elapsed--}
    value('arenaReadout',t(ACTIONS[example.subject.action]))
    stage.world(example,true,still)
  }
  function localize() {
    if(!design) return
    value('studioTitle',t(evolving?'evolve':'lab'))
    for(const id of ['role','habitat']) {
      for(const opt of $(id).options) opt.textContent=t(opt.value)
    }
    if(!evolving) catalog()
    update()
  }
  return {enter,draw,back,localize,all,ready}
}
