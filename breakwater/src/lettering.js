import { steel } from './materials.js'

const glyphs = {
  V:[5,5,5,5,2], X:[5,5,2,5,5],
  A:[2,5,7,5,5], B:[6,5,6,5,6], E:[7,4,6,4,7], K:[5,5,6,5,5],
  L:[4,4,4,4,7], N:[5,7,7,7,5], O:[7,5,5,5,7], P:[6,5,6,4,4],
  R:[6,5,6,5,5], S:[3,4,2,1,6], T:[7,2,2,2,2], Z:[7,1,2,4,7],
  D:[6,5,5,5,6], G:[3,4,5,5,3], I:[7,2,2,2,7], M:[5,7,5,5,5],
  U:[5,5,5,5,7], W:[5,5,5,7,5], Y:[5,5,2,2,2],
  C:[3,4,4,4,3], F:[7,4,6,4,4], H:[5,5,7,5,5], 3:[7,1,7,1,7],
  1:[2,6,2,2,7], 2:[6,1,2,4,7], 4:[5,5,7,1,1], 9:[7,5,7,1,7],
  ':':[0,2,0,2,0], ' ':[],
}
// Enamelled letters. They outlast the board that they were screwed to.
export function sign({box},text,scale,paint,height=scale) {
  const id=steel[paint]
  let x=-Math.floor((4*text.length-1)*scale/2)
  for(const ch of text) {
    glyphs[ch].forEach((bits,row)=>{
      for(let i=0;i<3;i++) if(bits&(4>>i))
        box(x+i*scale,(4-row)*height,0,scale,height,1,id)
    })
    x+=4*scale
  }
}
