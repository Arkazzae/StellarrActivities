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
import {t} from './language.js'

export const $=id=>document.getElementById(id)
export function icon(el,key) {
  el.innerHTML={edit,book,play,pause,left,right,save,reload,plus,trash,dash,users,sliders,shield}[key]
  el.setAttribute('aria-hidden','true')
}
for(const el of document.querySelectorAll('i[data-icon]')) icon(el,el.dataset.icon)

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
