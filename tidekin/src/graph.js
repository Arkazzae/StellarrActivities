import { t,language } from './language.js'
import { clock } from './ui.js'

// Lines over time on a small canvas. Pointing at it reads out one moment.
export const inks={graze:'#2fae86',bask:'#b8932b',hunt:'#d6455f',size:'#7f9fd6'}
const nice=n=>{
  const base=10**Math.floor(Math.log10(Math.max(1,n)))
  return [1,2,5,10].map(k=>k*base).find(v=>v>=n)
}
export class Graph {
  constructor(figure,series,digits=0) {
    this.canvas=figure.querySelector('canvas')
    this.series=series
    this.number=v=>v.toLocaleString(language,{maximumFractionDigits:digits,minimumFractionDigits:digits})
    this.tip=document.createElement('div')
    this.tip.className='tip plate'
    this.tip.hidden=true
    figure.append(this.tip)
    const read=e=>{
      this.at=(e.clientX-this.canvas.getBoundingClientRect().left)/this.canvas.clientWidth
      this.draw(this.rows)
    }
    this.canvas.onpointermove=this.canvas.onpointerdown=read
    this.canvas.onpointerleave=()=>{this.at=null;this.draw(this.rows)}
  }
  draw(rows) {
    this.rows=rows
    const {canvas,series}=this,w=canvas.clientWidth,h=canvas.clientHeight,ratio=devicePixelRatio||1
    if(!w || !rows?.length) return
    if(canvas.width!==Math.round(w*ratio)) {canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}
    const c=canvas.getContext('2d'),left=46,bottom=20,top=8,right=10
    c.setTransform(ratio,0,0,ratio,0,0)
    c.clearRect(0,0,w,h)
    const last=Math.max(rows.at(-1)[0],1),first=rows[0][0]
    const high=nice(Math.max(1,...rows.flatMap(r=>series.map(s=>s.value(r)))))
    const x=v=>left+(w-left-right)*(v-first)/Math.max(1,last-first),y=v=>h-bottom-(h-bottom-top)*v/high
    c.font='12px system-ui,sans-serif'
    c.lineWidth=1
    c.textBaseline='middle'
    c.textAlign='right'
    for(const k of [0,.5,1]) {
      const v=high*k,row=Math.round(y(v))+.5
      c.strokeStyle='#23476a'
      c.beginPath();c.moveTo(left,row);c.lineTo(w-right,row);c.stroke()
      c.fillStyle='#bad3df'
      c.fillText(v.toLocaleString(language),left-7,row)
    }
    c.textAlign='left';c.fillText(clock(first),left,h-7)
    c.textAlign='right';c.fillText(clock(last),w-right,h-7)
    c.lineWidth=2
    c.lineJoin=c.lineCap='round'
    for(const s of series) {
      c.strokeStyle=s.ink
      c.beginPath()
      for(const r of rows) c.lineTo(x(r[0]),y(s.value(r)))
      if(rows.length===1) c.lineTo(w-right,y(s.value(rows[0])))
      c.stroke()
    }
    this.tip.hidden=this.at===null || this.at===undefined
    if(this.tip.hidden) return
    const time=first+(this.at*w-left)/(w-left-right)*(last-first)
    const row=rows.reduce((a,b)=>Math.abs(a[0]-time)<Math.abs(b[0]-time) ? a : b),px=x(row[0])
    c.strokeStyle='#8fb0c8';c.lineWidth=1
    c.beginPath();c.moveTo(px,top);c.lineTo(px,h-bottom);c.stroke()
    for(const s of series) {
      c.fillStyle='#0b2440';c.beginPath();c.arc(px,y(s.value(row)),6,0,7);c.fill()
      c.fillStyle=s.ink;c.beginPath();c.arc(px,y(s.value(row)),4,0,7);c.fill()
    }
    this.tip.replaceChildren(clock(row[0]),...series.map(s=>{
      const line=document.createElement('div'),mark=document.createElement('span'),value=document.createElement('b')
      mark.className='swatch'
      mark.style.background=s.ink
      value.textContent=this.number(s.value(row))
      line.append(mark,t(s.label),value)
      return line
    }))
    this.tip.style.left=Math.max(0,Math.min(w-this.tip.offsetWidth,px+(px>w/2 ? -this.tip.offsetWidth-12 : 12)))+'px'
  }
}
