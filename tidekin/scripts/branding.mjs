import {createServer} from 'vite'
import {chromium} from 'playwright'
import {writeFile} from 'node:fs/promises'

// The icon and cover are composed with the same pixel renderer and type as the game.
const server=await createServer({server:{host:'127.0.0.1',port:0}})
await server.listen()
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome'})
try {
  const page=await browser.newPage()
  await page.goto(server.resolvedUrls.local[0])
  for(const name of ['icon','cover']) {
    const bytes=await page.evaluate(async name=>{
      const [{reef},{preview},{Pixels},{wordmark},{library}]=await Promise.all(
        ['ocean','stage','pixels','wordmark','bay'].map(path=>import('/src/'+path+'.js')))
      const icon=name==='icon',w=icon?128:480,h=icon?128:270
      const canvas=document.createElement('canvas')
      canvas.width=w;canvas.height=h
      const ctx=canvas.getContext('2d')
      reef(ctx,w,h)
      const p=new Pixels(ctx,w,h)
      p.data.set(new Uint32Array(ctx.getImageData(0,0,w,h).data.buffer))
      const swim=(i,x,y,r,a)=>{
        const o=preview(library[i])
        p.organism(o,x,y,a,r/o.body.radius,.6,false)
      }
      if(icon) {
        swim(0,63,64,46,-.22)
        p.pellet(111,47,5)
      } else {
        swim(0,93,165,39,-.08)
        swim(1,212,191,21,-.54)
        swim(2,365,156,56,3.46)
        for(let i=0;i<5;i++) p.pellet(148+i*13,144+4*Math.sin(i),3)
      }
      p.flush()
      if(!icon) {
        const logo=document.createElement('canvas')
        wordmark(logo)
        ctx.drawImage(logo,(w-logo.width)/2,43)
      }
      const output=document.createElement('canvas')
      const scale=icon?4:3
      output.width=w*scale;output.height=h*scale
      const target=output.getContext('2d')
      target.imageSmoothingEnabled=false
      target.drawImage(canvas,0,0,output.width,output.height)
      // The manifest icon stays PNG. Quality 1 makes the WebP cover lossless.
      return output.toDataURL(icon?'image/png':'image/webp',1).split(',')[1]
    },name)
    await writeFile('public/'+(name==='icon'?'icon.png':'cover.webp'),Buffer.from(bytes,'base64'))
  }
} finally {
  await browser.close()
  await server.close()
}
