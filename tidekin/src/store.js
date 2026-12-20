import { validGenome,issue,roles,habitats } from './species.js'
import { POLICY_SIZE } from './sea.js'

const ENDPOINT='/_stellarr/sdk/v1.js'
const KEY='tidekin.library.v1'
export const SHELVES=10
export function checkLibrary(data) {
  if(!data) return []
  if(data.version!==1 || !Array.isArray(data.species) || data.species.length>SHELVES) throw Error('Invalid catalog')
  for(const d of data.species) {
    if(!d || typeof d.name!=='string' || !d.name.trim() || d.name.length>26 ||
      !/^custom-[a-z0-9-]+$/.test(d.id) || !roles.includes(d.role) || !habitats.includes(d.habitat) ||
      !validGenome(d.genome) || issue(d)) throw Error('Invalid species')
    const b=d.brain
    if(b && (!Array.isArray(b.q) || b.q.length!==POLICY_SIZE ||
      !b.q.every(n=>Number.isFinite(n) && Math.abs(n)<1000) ||
      !Number.isSafeInteger(b.episodes) || b.episodes<0 ||
      ![b.before,b.after].every(n=>Number.isInteger(n) && n>=0 && n<=100))) throw Error('Invalid brain')
  }
  if(new Set(data.species.map(d=>d.id)).size!==data.species.length) throw Error('Duplicate species')
  return data.species
}

// The activity frame can have an opaque origin. Use the private Stellarr
// progress slot there and never fall back to another account's browser data.
export async function connect(onLanguage) {
  let session,revision=0
  if(window.parent!==window) {
    const {connect}=await import(/* @vite-ignore */ ENDPOINT)
    session=await connect({initialState:{}})
    session.locale.subscribe(onLanguage)
    onLanguage(session.context.locale)
    session.shell?.dock?.subscribe(d=>document.documentElement.style.setProperty('--dock',d.height+'px'))
  }
  async function load() {
    const {data,revision:r}=session ? await session.progress.load() :
      {data:JSON.parse(localStorage.getItem(KEY)),revision:0}
    const species=checkLibrary(data)
    revision=r
    return species
  }
  async function save(species) {
    const data={version:1,species}
    checkLibrary(data)
    if(new TextEncoder().encode(JSON.stringify(data)).length>65536) throw Error('Catalog too large')
    if(session) revision=await session.progress.save(data,revision)
    else localStorage.setItem(KEY,JSON.stringify(data))
  }
  return {load,save,hosted:!!session,session}
}
