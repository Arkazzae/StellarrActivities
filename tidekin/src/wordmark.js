const widths={
  T:['1111111','1111111','0011100','0011100','0011100','0011100','0011100','0011100','0011100'],
  I:['11111','11111','01110','01110','01110','01110','01110','11111','11111'],
  D:['1111100','1111110','1100111','1100011','1100011','1100011','1100111','1111110','1111100'],
  E:['111111','111111','110000','111110','111110','110000','110000','111111','111111'],
  K:['1100011','1100111','1101110','1111100','1111000','1111100','1101110','1100111','1100011'],
  N:['1110011','1110011','1111011','1111011','1101111','1101111','1100111','1100111','1100011']
}

export function wordmark(canvas) {
  const ctx=canvas.getContext('2d')
  let x=5
  const pixels=[]
  for(const [j,glyph] of [...'TIDEKIN'].entries()) {
    const shape=widths[glyph]
    const y=[5,4,3,3,3,4,5][j]
    shape.forEach((row,i)=>{
      for(let k=0;k<row.length;k++) if(row[k]==='1') pixels.push([x+k*4,y+i*4,i,j])
    })
    x+=shape[0].length*4+7
  }
  canvas.width=x-2
  canvas.height=54
  for(const [c,dy,border] of [['#061a34',8,3],['#061a34',0,3],['#0d4c68',6,1],['#27a49e',4,1],['#77e7c8',2,1],['#fff9d8',0,0]]) {
    ctx.fillStyle=c
    for(const [x,y] of pixels) ctx.fillRect(x-border,y+dy-border,4+2*border,4+2*border)
  }
  for(const [x,y,i,j] of pixels) {
    ctx.fillStyle='#ffda78'
    if(i>5) ctx.fillRect(x,y+(i===6?(x+j)%3:0),4,4)
    if(i===0) {ctx.fillStyle='#fff';ctx.fillRect(x,y,4,2)}
  }
}
