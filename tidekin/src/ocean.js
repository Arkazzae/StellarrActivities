export function reef(ctx,w,h) {
  let seed=31248
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const rect=(x,y,a,b,color)=>{
    ctx.fillStyle=color
    ctx.fillRect(Math.round(x),Math.round(y),Math.max(1,Math.round(a)),Math.max(1,Math.round(b)))
  }
  const tone=(a,b,t)=>'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(',')+')'
  const bands=[[52,181,182],[17,112,146],[14,76,115],[14,48,85],[8,25,48]]
  for(let y=0;y<h;y++) {
    const pos=y/h*4,i=Math.floor(pos)
    rect(0,y,w,1,tone(bands[i],bands[i+1],Math.floor((pos-i)*14)/14))
    for (const [from,width,angle] of [[.06,.08,-.24],[.24,.19,-.49],[.47,.05,-.36],[.61,.14,-.38],[.796,.04,-.26],[.86,.19,-.22]]) {
      const beam=width*w+y*.09
      const x=w*from+angle*y
      const alpha=.112*Math.max(0,1-y/(h*.8))
      rect(x,y,beam,1,'rgba(151,251,213,'+alpha+')')
      rect(x+beam*.12,y,beam*.08,1,'rgba(151,251,213,'+alpha*.5+')')
    }
  }
  for(let i=0;i<w*1.1;i++) {
    const y=rand()**3*h*.105
    rect(rand()*w-8,y,2+rand()*19,rand()*2,rand()>.42?'#99ffdd44':'#07689444')
  }
  for(let i=0;i<w*h/232;i++) {
    const x=rand()*w,y=rand()*h
    rect(x,y,rand()<.08?2:1,1,rand()<.05?'#9cf8df':'#8de6da43')
  }
  // Plants are stacks of one-pixel cross-sections, so curved edges keep
  // the hard stair steps of the aquarium even on high-DPI displays.
  function blade(x,y,len,lean,width,palette) {
    const f=rand()*4
    for(let i=0;i<len;i++) {
      const t=i/len
      const u=x+lean*t+len*.059*Math.sin(f+8*t)*t
      const r=width*(.16+.84*Math.sin(Math.PI*t)**.66)
      rect(u-r,y-i,2*r,1,palette[0])
      if (r>1) rect(u-r*.86,y-i,r*.8,1,palette[1])
      if (r>2 && t>.22 && t<.96) rect(u-r*.82,y-i,1,1,palette[2])
    }
  }
  function fan(x,y,len,a,layers,colors) {
    const total=Math.ceil(len)
    for (let n=0;n<total;n++) {
      a+=(rand()-.5)*.24
      x+=Math.sin(a)
      y-=Math.cos(a)
      const r=layers*.66+1
      rect(x-r,y-r,2*r,2*r,colors[0])
      rect(x-r,y-r,r,1.3*r,colors[1])
    }
    if (!layers) {
      rect(x-1,y-1,2,2,colors[2])
      return
    }
    for (const sign of [-1,1]) fan(x,y,len*(.56+.23*rand()),a*.65+sign*(.39+rand()*.65),layers-1,colors)
  }
  const size=Math.min(w*.68,h)
  for(const side of [0,1]) {
    const sign=side?-1:1, wall=side*w
    for(let i=0;i<42;i++) {
      const d=rand()**2*.46
      const height=(.05+(.49-d)*rand())*size
      blade(wall+sign*w*d,h,height,sign*rand()*height*.35,2+rand()*6,['#103f61','#13486a','#165071'])
    }
    for(let i=0;i<15;i++) {
      const height=(.21+rand()*.42)*size
      blade(wall+sign*w*rand()*.125,h,height,(rand()-.33)*height*.33*sign,2+rand()*6,['#0d3852','#104963','#155973'])
    }
  }
  const ground=x=>h-(.04+.088*Math.abs(2*x/w-1)**2)*size+3*Math.sin(x*.076)+2*Math.cos(x*.17)
  for(let x=0;x<w;x++) {
    const y=ground(x)
    rect(x,y,1,h,'#09223f')
    rect(x,y,1,rand()*4,'#18607a')
    rect(x,y+5+rand()*3,1,h,'#0b1936')
  }
  for(let i=0;i<w/3;i++) {
    const x=rand()*w,y=ground(x)+rand()*13,r=1+rand()*4
    rect(x,y,2*r,r,'#0c2943')
    rect(x+1,y-1,r,1,'#164763')
  }
  for(const side of [0,1]) {
    const sign=side?-1:1, wall=side*w
    const location=d=>wall+sign*d*w
    for(let i=0;i<13;i++) {
      const x=location(rand()*.12), len=size*(.18+rand()*.35)
      blade(x,h,len,(rand()-.32)*sign*len*.31,2+rand()*6,['#07263b','#0a5061','#127077'])
    }
    const pink=['#993e64','#ed727a','#ffc88f']
    const lavender=['#543d79','#a067b7','#ef98cb']
    fan(location(.155),h-size*.07,size*.095,sign*.15,4,side?lavender:pink)
    fan(location(.29),h-size*.04,size*.051,sign*.36,3,side?pink:lavender)
    for(let i=0;i<22;i++) {
      const x=location(rand()**1.5*.34),len=size*(.065+rand()*.17)
      const palettes=[['#133951','#1b766e','#3ab691'],['#071832','#112d45','#165068'],['#0b2239','#14516a','#20788d']]
      blade(x,h+2,len,(rand()-.3)*len*.84*sign,2+rand()*5,palettes[i%3])
    }
    for(let j=0;j<6;j++){
      const x=location(.058+rand()*.05),y=h-size*.115+rand()*9
      const len=6+rand()*14
      rect(x,y-len,6,len,'#ab5546')
      rect(x+1,y-len,2,len,'#e78047')
      rect(x-1,y-len,8,3,'#ffb953')
      rect(x+1,y-len,4,1,'#763543')
    }
    for(let i=0;i<12;i++){
      const x=location(rand()*.23)
      blade(x,h+3,(.055+rand()*.12)*size,sign*(rand()-.4)*26,2+rand()*6,['#081329','#0b1c33','#112e46'])
    }
  }
}
