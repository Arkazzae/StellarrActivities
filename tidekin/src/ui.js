import edit from 'pixelarticons/svg/edit.svg?raw'
import book from 'pixelarticons/svg/book.svg?raw'
import play from 'pixelarticons/svg/play.svg?raw'
import pause from 'pixelarticons/svg/pause.svg?raw'
import left from 'pixelarticons/svg/chevron-left.svg?raw'
import right from 'pixelarticons/svg/chevron-right.svg?raw'
import save from 'pixelarticons/svg/save.svg?raw'
import reload from 'pixelarticons/svg/reload.svg?raw'
import plus from 'pixelarticons/svg/plus.svg?raw'
import trash from 'pixelarticons/svg/trash.svg?raw'
import dash from 'pixelarticons/svg/speed-fast.svg?raw'
import users from 'pixelarticons/svg/users.svg?raw'
import sliders from 'pixelarticons/svg/sliders.svg?raw'
import shield from 'pixelarticons/svg/shield.svg?raw'
import minus from 'pixelarticons/svg/minus.svg?raw'
import undo from 'pixelarticons/svg/undo.svg?raw'
import close from 'pixelarticons/svg/close.svg?raw'
import eye from 'pixelarticons/svg/eye.svg?raw'
import veil from 'pixelarticons/svg/eye-closed.svg?raw'
import chart from 'pixelarticons/svg/chart.svg?raw'
import user from 'pixelarticons/svg/user.svg?raw'
import map from 'pixelarticons/svg/map.svg?raw'
import skip from 'pixelarticons/svg/next.svg?raw'
import {t,language} from './language.js'

export const $=id=>document.getElementById(id)
// One colour per trait, in the order of the genome.
export const colors=['#8af5d4','#c4f687','#ffb96e','#ff8a86','#a3c6ff','#ffd777','#dfa0fe','#bad8e9','#79edf3','#ff95ba']
// Two strands of a helix on a 24 px pixel grid, like the rest of the icons.
const dna='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">'+
  [[4,0],[4,2],[6,4],[8,6],[10,8],[12,10],[14,12],[16,14],[18,16],[18,18],[18,20],[18,22]]
    .map(([x,y])=>`<path d="M${x} ${y}h2v2h-2zM${22-x} ${y}h2v2h-2z"/>`).join('')+
  '<path opacity=".55" d="M6 2h12v1H6zM8 5h8v1H8zM8 18h10v1H8zM6 21h12v1H6z"/></svg>'
export function icon(el,key) {
  el.innerHTML={edit,book,play,pause,left,right,save,reload,plus,trash,dash,users,sliders,shield,minus,undo,close,dna,eye,veil,chart,user,map,skip}[key]
  el.setAttribute('aria-hidden','true')
}
for(const el of document.querySelectorAll('i[data-icon]')) icon(el,el.dataset.icon)

// Time in an ocean, in at most two units.
export function clock(seconds) {
  const s=Math.floor(seconds),h=Math.floor(s/3600),m=Math.floor(s/60)%60
  return h ? h+' h '+m+' min' : m ? m+' min '+s%60+' s' : s+' s'
}
export const count=n=>n.toLocaleString(language)
export const touch=()=>matchMedia('(pointer:coarse)').matches
export function button(text,click) {
  const b=document.createElement('button')
  b.textContent=text
  b.onclick=click
  return b
}
export function popup(heading,paragraphs,actions,escape=()=>{}) {
  const modal=$('modal')
  $('modalHeading').textContent=heading
  $('modalText').replaceChildren(...paragraphs.map(text=>{
    const p=document.createElement('p')
    p.textContent=text
    return p
  }))
  $('saveForm').hidden=true
  $('modalActions').replaceChildren(...actions.map(([key,fn],i)=>{
    const b=button(t(key),()=>{modal.close();fn?.()})
    if(!i && key!=='cancel') b.className='gold'
    return b
  }))
  modal.oncancel=e=>{e.preventDefault();modal.close();escape()}
  modal.showModal()
}
let timeout
export function toast(text) {
  clearTimeout(timeout)
  $('toast').textContent=text
  $('toast').hidden=false
  timeout=setTimeout(()=>$('toast').hidden=true,3200)
}
