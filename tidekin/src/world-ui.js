import { $,popup } from './ui.js'
import { t } from './language.js'
import { REEF,foods,mutations,sizes } from './worlds.js'

const crowd={reef:20,bayMap:350,seaMap:1500,oceanMap:6000}

// Settings of a new ocean, for one onlooker or for a whole channel.
export function worldDialog({rules,reef=false,note,action,start,escape}) {
  const next={...rules}
  popup(t('newWorld'),note ? [t(note)] : [],[[action,()=>start(next)],['back',escape]],escape)
  const form=document.createElement('div')
  form.id='worldForm'
  const more=document.createElement('div')
  const group=(name,options,key,into=form)=>{
    const set=document.createElement('fieldset'),legend=document.createElement('legend'),row=document.createElement('div')
    legend.textContent=t(name)
    row.className='choice'
    for(const [value,label,small] of options) {
      const item=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span')
      input.type='radio'
      input.name=key
      input.value=value
      input.checked=next[key]===value
      input.onchange=()=>{next[key]=value;change()}
      text.textContent=t(label)
      item.append(input,text)
      if(small) {const s=document.createElement('small');s.textContent=small;item.append(s)}
      row.append(item)
    }
    set.append(legend,row)
    into.append(set)
  }
  const hint=document.createElement('p')
  function change() {
    more.hidden=next.size===REEF
    hint.textContent=t(next.size===REEF ? 'reefHint' : next.evolving ? 'evolvingHint' : 'settledHint')
  }
  group('mapSize',Object.entries(sizes).filter(([,size])=>reef || size!==REEF)
    .map(([key,size])=>[size,key,t('creatureCount').replace('{n}',crowd[key].toLocaleString(document.documentElement.lang))]),'size')
  form.append(hint,more)
  group('life',[[true,'lifeEvolves'],[false,'lifeSettled']],'evolving',more)
  group('mutationRate',Object.keys(mutations).map(k=>[k,'mutation-'+k]),'mutation',more)
  group('foodSupply',Object.keys(foods).map(k=>[k,'food-'+k]),'food',more)
  const seed=document.createElement('label'),input=document.createElement('input')
  seed.className='seed'
  input.id='worldSeed'
  input.inputMode='numeric'
  input.maxLength=10
  input.value=next.seed
  input.oninput=()=>{
    const n=Number(input.value)
    if(/^\d+$/.test(input.value) && n<2**32) next.seed=n
  }
  input.onblur=()=>input.value=next.seed
  seed.append(t('seed'),input)
  more.append(seed)
  $('modalText').append(form)
  change()
}
