import { ACTIONS } from './sea.js'
import { profile } from './families.js'

// What an onlooker can ask an ocean. The answers are plain data, so a host
// can hand them to the rest of the channel.
function everyone(w,visit) {
  for(const o of w.animals) visit(o)
  for(const o of w.sleepers) visit(o)
}
// Whoever carries on: the youngest child, or else the closest of the family.
function heir(w,memo) {
  let best=null,score=-Infinity
  everyone(w,o=>{
    if(o.owner) return
    const n=o.by===memo.id ? 1e9+o.born : o.design.clan===memo.clan ? -Math.hypot(o.x-memo.x,o.y-memo.y) : -Infinity
    if(n>score) {score=n;best=o}
  })
  return best
}
// `memo` remembers the followed creature, also after its death.
export function track(w,memo) {
  let o=null
  everyone(w,q=>{if(q.id===memo.id) o=q})
  const fresh=!o && heir(w,memo)
  if(!o && !fresh) return null
  o??=fresh
  Object.assign(memo,{id:o.id,clan:o.design.clan,x:o.x,y:o.y})
  const clan=w.clans.get(o.design.clan),line=[]
  for(let c=w.clans.get(clan?.parent);c && line.length<6;c=w.clans.get(c.parent)) line.push(c.name)
  return {id:o.id,heir:!!fresh,x:o.x,y:o.y,energy:Math.max(0,Math.round(o.energy)),gen:o.gen??o.generation??1,
    age:Math.max(0,Math.round(w.tide-(o.born??w.tide))),kids:o.kids??0,owner:o.owner??'',design:o.design,
    act:o.body && !o.owner ? ACTIONS[o.action] : '',line,
    clan:clan ? {id:clan.id,name:clan.name,count:clan.count,born:Math.round(clan.born)} : null}
}

export function almanac(w) {
  const {rows,step}=w.log,living=[...w.clans.values()].filter(c=>c.count)
  return {rows,step,births:w.births,deaths:w.deaths,record:w.record,families:living.length,news:w.news.slice(-24),
    clans:living.sort((a,b)=>b.count-a.count).slice(0,14).map(c=>({id:c.id,name:c.name,role:c.role,count:c.count,
      born:Math.round(c.born),from:w.clans.get(c.parent)?.name??'',design:c.design,size:profile(c.design).size}))}
}
