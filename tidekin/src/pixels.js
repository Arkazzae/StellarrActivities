import { pose, smooth, SNAP } from './motion.js'
import { Membrane, reach as membraneReach } from './membrane.js'
import { localX, localY } from './softbody.js'
import { palette } from './pigment.js'

// Fixed palette, one square pixel per sample. The light source stays in the
// upper left as bodies turn. Anatomical markings rotate with each cell.
const [ink, depth, shine, tooth, pupil, lid] = palette('182034 101d2c fffbcd fff6dc 1a2143 b7dfff')
const [ivory, enamel, lip, woundEdge] = palette('fffef4 cedce4 7b334a f48e8a')
const [iris,reflex] = palette('375985 92dbfc')
const meat = palette('52263c 7a2c46 9a3e52 bc535c d9706b f09c81')
const energy = palette('153b48 32e8b6 bcffdf')
const dormant = palette('292134 47364e 594965 72607a 927780 ac92a0')
const dim = palette('25334a 3e4d5e 53687a 6a8191 8f9ea9 a8bec5')
const food = palette('344d40 608141 8bbe50 c5ec77 def89b f9ffbe')
const shell = palette('3d3150 a8785f dba877 f6d59a ffedc2 fffbe6')
const treat = palette('4a2338 a3486b e57b72 ffb868 ffd98c fff6cf')
const colors = [
  '224653 326e74 438989 60bfa9 90dfb5 adebc5',
  '294446 4b7546 67974c 9ec95e bfe570 e0ee88',
  '502d3e 98473e bd6740 eb9752 f6b760 ffcd7d',
  '55273f 8f2a4b a83c56 d75e68 ee7c77 fc9d87',
  '272650 3b4590 5167bf 7b96ed 96c2fa c4e9ff',
  '483043 925133 c4833b e7ad48 fbd57b fff1b6',
  '3b2154 60267c 8e42b5 b966d9 e69bff ffcaff',
  '18293f 32476a 486780 7496af a6cfe1 e5faff',
  '124254 1a6981 3397ab 55d4db 91efed d1fffa',
  '50224a 923667 c74d82 ef78a0 ffabc2 ffe0cb',
].map(palette)
const dither = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5]

// Keep the wound marker and visible bud on the same living attachment.
export function budPose(p,x,y,a,scale,alpha) {
  const q = p.mount
  const r = Math.max(1,p.r*scale*(.2+.8*p.growth))
  const reach = q.r*scale*.96+r*.75
  const ca = Math.cos(a), sa = Math.sin(a)
  const u=localX(q,alpha), v=localY(q,alpha)
  const cx = x+(u*ca-v*sa)*scale+reach*Math.cos(a+p.budAngle)
  const cy = y+(v*ca+u*sa)*scale+reach*Math.sin(a+p.budAngle)
  return {cx,cy,r}
}

// Use the original solid colours. On a shared membrane the two strongest
// tissues set the palette. Teeth, plates and glands keep their own ink.
const coats = new WeakMap()
function bodyPalette(body) {
  if(coats.has(body)) return coats.get(body)
  const weights=[body.mouth,body.leaf,body.flagellum,1.5*body.jaw,.75*body.eye,
    body.spikes,body.poison,body.armor,body.cilia,body.jet]
  const [base,accent]=weights.map((_,i)=>i).sort((a,b)=>weights[b]-weights[a])
  const coat={base,accent}
  coats.set(body,coat)
  return coat
}

// Place each trait on a consistent side. Near equal shares move the
// dividing curve slightly instead of swapping the two colours.
function cellPalette(p) {
  if(coats.has(p)) return coats.get(p)
  const g=p.shares
  const active=g.map((_,i)=>i).filter(i=>i!==3 && g[i]>=.1).sort((a,b)=>g[b]-g[a])
  let [base=3,accent=base]=active
  if(p.e>=.1 && !p.j && g[1]<=.35) {
    if(base!==4) accent=base
    base=4
  } else if (base===2 || (accent!==2 && base>accent)) {
    const swap=base
    base=accent
    accent=swap
  }
  const coat={base,accent}
  coats.set(p,coat)
  return coat
}

// The gum stops at the membrane. Space each row along its own rotating
// edge, keeping the outer fang at the tip, even for a shallow leaf jaw.
function toothRow(cos, sin, hinge, fillet, r) {
  const end = Math.sqrt(1-(hinge*sin-fillet)**2)-hinge*cos
  const n = r < 11 ? 1 : r < 24 ? 2 : hinge > .47 || r < 37 ? 3 : 4
  const spacing = end/(n+.24)
  const width = Math.min(.131,spacing*.36 + .41/r)
  return { end:end-width*.83, n, spacing, width, height:width*1.52 }
}

function fang(row, along, inward, r) {
  if (inward < 0 || inward > row.height) return 0
  const offset = (row.end-along)/row.spacing
  const index = Math.round(offset)
  if (index < 0 || index >= row.n) return 0
  const t = inward/row.height
  const x = ((offset-index)*row.spacing - .09*inward)/row.width
  if (Math.abs(x)+t > 1) return 0
  return r >= 26 && (x < -.45+.51*t || t < .13) ? enamel : ivory
}

const foodRadius=f=>f.dead ? .46 : .28

export class Pixels {
  constructor(context, w, h) {
    this.ctx = context
    this.w = w
    this.h = h
    this.frame = context.createImageData(w, h)
    this.data = new Uint32Array(this.frame.data.buffer)
  }

  flush() { this.ctx.putImageData(this.frame, 0, 0) }

  dot(x, y, c) {
    x = Math.round(x)
    y = Math.round(y)
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.data[y*this.w + x] = c
  }

  disk(x, y, r, c) {
    if (r <= .66) return this.dot(x, y, c)
    const { w, h, data } = this
    const end = Math.min(h-1, Math.floor(y+r))
    for (let b = Math.max(0, Math.ceil(y-r)); b <= end; b++) {
      const dx = Math.sqrt(r*r - (b-y)**2)
      const l = Math.max(0, Math.ceil(x-dx)), right = Math.min(w, Math.floor(x+dx)+1)
      if (l < right) data.fill(c, b*w+l, b*w+right)
    }
  }

  pellet(x, y, r, rich = false) {
    const p = rich ? treat : food
    if (r < 1.4) return this.dot(x, y, p[3])
    this.disk(x+.5, y+1, r+.4, depth)
    this.disk(x, y, r, p[1])
    this.disk(x-r*.08, y-r*.12, r*.9, p[2])
    this.disk(x-r*.16, y-r*.27, r*.64, p[3])
    this.disk(x-r*.19, y-r*.32, r*.44, p[5])
  }

  // A rounded triangular piece of tissue with a dark underside and
  // branching pale fibres. Before the jaw stage it is inert and muted.
  // An egg leans to the light like everything else. A warm one glows.
  egg(x,y,r,hot) {
    for(let j=-Math.ceil(1.25*r);j<=1.2*r;j++) for(let i=-Math.ceil(r);i<=r;i++) {
      const v=j/r,u=i/r/(v<0 ? 1-.16*v*v : 1),d=u*u+v*v/(v<0 ? 1.5 : 1.2)
      if(d>1) continue
      const spot=((i+3)**2+(j-3)**2<5) || ((i-4)**2+(j+2)**2<4) || ((i+2)**2+(j+6)**2<3)
      const light=Math.max(1,Math.min(5,Math.round(3.4-1.5*u-1.4*v)))
      this.dot(x+i,y+j,d>.8 ? shell[0] : spot ? hot ? energy[1] : colors[0][3] : shell[Math.min(5,light+(hot ? 1 : 0))])
    }
  }
  remains(x,y,r,edible,poison=0) {
    const c = !edible ? dormant : poison ? colors[6] : meat
    if (r < 2) return this.disk(x,y,r,c[3])
    const edge = 1/r
    const top = Math.max(0,Math.floor(y-r)), bottom = Math.min(this.h-1,Math.ceil(y+r+3))
    const left = Math.max(0,Math.floor(x-r)), right = Math.min(this.w-1,Math.ceil(x+1.23*r+2))
    for (let b=top; b<=bottom; b++) {
      const v = (b-y)*edge
      for (let a=left; a<=right; a++) {
        const u = (a-x)*edge
        const d = u*u + v*v*(1.12+.78*u) - .26*u**3
        const i = b*this.w+a
        if (d > .83) {
          if (d < .83+edge*1.4) this.data[i] = ink
          else if (d-edge*(u*1.5+v*4.3) < .83) this.data[i] = depth
          continue
        }
        let paint = v+.24*u+.52*d > .83 ? c[1] : u+.43*v+.55*d > .65 ? c[2] : c[3]
        if (r >= 4) {
          const fibre = Math.max(.028,.39*edge)
          const line = Math.abs(u+.18-.25*v)
          if (v > -.49 && v < .46 && line < fibre) paint = c[5]
          if (u > .02 && u < .54 && Math.abs(v-.72*u+.061) < fibre) paint = c[4]
          if (Math.abs(u+.39-.45*v)*.96 + Math.abs(v+.22+.53*u)*.85 < .27) paint = c[5]
        }
        this.data[i] = paint
      }
    }
  }

  tail(x, y, r, angle, phase, strength, muted) {
    const length = r*(1.68 + .84*strength)
    const n = Math.ceil(length*1.1)
    const p = muted ? dim : colors[2]
    const path = []
    let a = x - Math.cos(angle)*r*.58, b = y - Math.sin(angle)*r*.58
    // Integrate a travelling bend along an inextensible flagellum.
    // The thin tip trails the stroke at the base.
    for (let i=0; i<=n; i++) {
      const t = i/n
      const bend = (.24+.79*t)*Math.sin(5.65*t-phase) + .17*t*Math.sin(10*t-phase*2)
      const w = Math.max(.38,r*(.42-.41*t)**1.37)
      path.push([a,b,w])
      a -= Math.cos(angle+bend)*length/n
      b -= Math.sin(angle+bend)*length/n
    }
    for (const [a,b,w] of path) this.disk(a+.55,b+.9,w+1,depth)
    for (const [a,b,w] of path) this.disk(a,b,w+.32,p[1])
    for (const [a,b,w] of path) this.disk(a-w*.12,b-w*.19,w*.78,p[3])
    if (r >= 6) for (const [a,b,w] of path) {
      if (w >= .9) this.disk(a-w*.33,b-w*.47,w*.32,p[5])
    }
  }

  cilia(x,y,r,angle,phase,strength,effort,muted) {
    const c=muted ? dim : colors[8]
    const size=Math.sqrt(strength)
    const count=Math.max(3,Math.min(11,Math.round(r*.63+3*size)))
    const length=r*(.235+.25*size)+.65
    const steps=Math.ceil(length)
    // The roots stay on the flanks. A travelling wave tips successive
    // hairs backwards, then curls their ends in on the return stroke.
    for (const side of [-1,1]) for (let i=0;i<count;i++) {
      const t=i/(count-1), a=angle+side*(.66+t*1.86)
      const beat=phase-t*4.6+side*.35
      const dx=Math.cos(a),dy=Math.sin(a)
      const sweep=side*(.45+.53*effort*Math.sin(beat))
      const curl=side*.41*effort*Math.cos(beat)
      const width=Math.max(.56,r*.036)
      for (let j=0;j<=steps;j++) {
        const u=j/steps, along=.91*r+length*u*(1-.28*sweep*sweep)
        const across=length*u*(sweep+curl*u)
        const px=x+dx*along-dy*across,py=y+dy*along+dx*across
        this.disk(px+.4,py+.7,width+.45,depth)
        this.disk(px,py,width,u<.37 ? c[2] : u<.88 ? c[3] : c[4])
      }
    }
  }

  nozzle(x,y,r,angle,age,strength,muted) {
    const c=muted ? dim : colors[9], foam=muted ? dim : colors[8]
    const dx=-Math.cos(angle),dy=-Math.sin(angle)
    const size=Math.sqrt(strength)
    const burst=age>=0 && age<.55 ? 1-age/.55 : 0
    const rim=r*(1.28+.21*size-.11*burst)
    const w=Math.max(1.1,r*(.14+.09*size+.09*burst))
    // Three diverging trails leave the siphon only for a paid impulse.
    if (burst) for (let i=-1;i<=1;i++) {
      for (let j=0;j<7;j++) {
        const u=(j+.5)/7, t=1-burst
        const along=rim+w+r*(.65+size)*(t*1.5+u*(.24+burst))*(1-.24*Math.abs(i))
        const across=i*(.33*w+(along-rim)*.25)+.045*r*Math.sin(i+3*j+t*4)
        const px=x+dx*along-dy*across,py=y+dy*along+dx*across
        const radius=w*burst*(.36-.19*u)
        if (radius<.45 && j%2) continue
        this.disk(px,py,radius,foam[burst>.5 ? 4+(j%2) : 2+(j%2)])
      }
    }
    // Ink the whole silhouette before filling it so adjacent sections
    // never paint dark rings across each other at small pixel sizes.
    const steps=Math.ceil(r*.55)
    for (let pass=0;pass<2;pass++) for (let j=0;j<=steps;j++) {
      const u=j/steps, d=.76*r+(rim-.76*r)*u
      const width=w*(1.53-.87*Math.sin(u*2.55))
      const px=x+dx*d,py=y+dy*d
      if (!pass) this.disk(px,py,width+.8,c[0])
      else {
        this.disk(px,py,width,c[2])
        this.disk(px-width*.15,py-width*.22,width*.55,c[3])
      }
    }
    const px=x+dx*rim,py=y+dy*rim
    for (let pass=0;pass<3;pass++) for (let k=-Math.floor(w);k<=w;k++) {
      const along=.25*w*Math.cos(1.35*k/w)
      const lx=px+dx*along-dy*k,ly=py+dy*along+dx*k
      if (!pass) this.disk(lx,ly,.33*w+1,c[0])
      else if (pass===1) this.disk(lx,ly,.33*w,c[4])
      else if (Math.abs(k)<.78*w) this.disk(lx+dx*w*.12,ly+dy*w*.12,.16*w,burst>.45 ? foam[5] : c[1])
    }
  }

  spines(x,y,r,p,motion,muted) {
    const c = muted ? dim : colors[5]
    const n = 7+Math.round(4*p.shares[5])
    const len = Math.max(2,r*(.42+.26*Math.sqrt(p.spikes)+.11*motion.flash))
    const width = Math.max(1,r*.145)
    for (let k=0;k<n;k++) {
      const a = k*2*Math.PI/n
      if ((p.j || p.m) && Math.cos(a)>.82) continue
      const u = Math.cos(motion.mount+a), v = Math.sin(motion.mount+a)
      const bx = x+u*r*.87, by = y+v*r*.87
      const tx = bx+u*len, ty = by+v*len
      const left = Math.max(0,Math.floor(Math.min(bx,tx)-width-1))
      const right = Math.min(this.w-1,Math.ceil(Math.max(bx,tx)+width+1))
      const top = Math.max(0,Math.floor(Math.min(by,ty)-width-1))
      const bottom = Math.min(this.h-1,Math.ceil(Math.max(by,ty)+width+1))
      for (let j=top;j<=bottom;j++) for (let i=left;i<=right;i++) {
        const t = ((i-bx)*u+(j-by)*v)/len
        if (t<0 || t>1+1/len) continue
        const across = (j-by)*u-(i-bx)*v
        const edge = width*(1-t)-Math.abs(across)
        if (edge<-.85) continue
        const light = (v-u)*across>0
        this.data[j*this.w+i] = edge<-.08 ? ink : light ? c[5] : t<.36 ? c[2] : c[4]
      }
    }
  }

  cell(x, y, r, p, motion, muted, skin, partIndex) {
    const { w, h, data } = this
    const { axis, upper, lower, stretch, flash, wound, scarAngle } = motion
    const g = p.shares
    const jaw = p.j > 0
    const eye = p.e >= .1
    const plant = p.l && g[1] > .35
    const bites = (jaw || p.m > 0) && r >= 3 && upper+lower > .008
    const {base,accent}=skin ? skin.coat : cellPalette(p)
    const one=muted ? dim : colors[base], two=muted ? dim : colors[accent]
    const split=1.05-1.94*g[accent]/(g[base]+g[accent] || 1)
    const jawPatch=1-2.11*g[3]**.66
    const red = muted ? dim : colors[3]
    const metal = muted ? dim : colors[7]
    const shell = p.armor ? (.84-.15*Math.sqrt(p.armor))**2 : 2
    if (r < 3 && !skin) {
      this.disk(x+.4, y+.7, r+.75, depth)
      this.disk(x, y, r, (jaw && !plant ? red : one)[3])
      return
    }

    const ca = Math.cos(axis), sa = Math.sin(axis)
    const cm=Math.cos(motion.mount), sm=Math.sin(motion.mount)
    const leafSize=eye ? .62 : 1
    const leafX=eye ? .63 : 0, leafY=jaw || p.m ? .12 : 0
    const leafCos=eye ? .96 : .82, leafSin=eye ? .28 : .57
    const uc = Math.cos(upper), us = Math.sin(upper)
    const lc = Math.cos(lower), ls = Math.sin(lower)
    const hinge = jaw ? .355 + .185*(1-smooth(.10,.39,g[3])) : .43
    // Let the lips wrap around the morsel while the teeth still show.
    const fillet = .046*Math.min(1,(upper+lower)*3)
    const grip = .108*motion.morsel
    const up = jaw && bites && toothRow(uc,us,hinge,fillet+grip,r)
    const down = jaw && bites && toothRow(lc,ls,hinge,fillet+grip,r)
    const edge = 1/r
    const outline = (1+.85*edge)**2
    const shadow = Math.min(.13,2.1*edge)
    const scarX = Math.cos(scarAngle), scarY = Math.sin(scarAngle)
    const reach = skin ? membraneReach(r)-.5 : r*Math.max(stretch,1/stretch)+5
    const top = Math.max(0, Math.ceil(y-reach)), bottom = Math.min(h-1, Math.floor(y+reach))
    const left = Math.max(0, Math.ceil(x-reach)), right = Math.min(w-1, Math.floor(x+reach))
    for (let b = top; b <= bottom; b++) {
      const v = (b-y)*edge
      const span = skin ? Math.sqrt(reach*reach-(b-y)**2) : reach
      const start = skin ? Math.max(left,Math.ceil(x-span)) : left
      const end = skin ? Math.min(right,Math.floor(x+span)) : right
      for (let a = start; a <= end; a++) {
        const index = b*w+a
        if (skin && (skin.owner[index]!==partIndex || skin.field[index]>3)) continue
        const u = (a-x)*edge
        const f = (u*ca+v*sa)/stretch, side = (v*ca-u*sa)*stretch
        const d = f*f + side*side
        let surface = d, shade = d + .37*u + .68*v, light=0, exposure=1
        if (skin) {
          const field = skin.field, distance = field[index]
          // The field gradient gives the entire silhouette one light source.
          const dx = a>0 && a<w-1 ? (field[index+1]-field[index-1])*.5 : u
          const dy = b>0 && b<h-1 ? (field[index+w]-field[index-w])*.5 : v
          if (distance>.9 && distance>.9+dx*.92+dy*1.6) continue
          const height = Math.max(0,1+distance/skin.radius)
          surface = height*height
          light = .51*dx+.86*dy
          // A shallow valley between lobes can have the same height as
          // the rim. Only plate tissue whose normal actually faces out.
          if (p.armor) exposure=dx*u+dy*v
          shade = surface+height*light
        } else if (d > outline && d-shadow*(1.35*u+2*v) >= outline) continue

        // A bite removes an arc from the victim on the side that was hit.
        // Leave the original water or neighbouring membrane visible there.
        const cut = wound && (u-scarX)**2 + (v-scarY)**2
        if (wound && cut < (.287*wound)**2) continue

        const z = f-hinge
        if (bites && z > -fillet-.03 && (!skin || skin.field[index]>-r*.68)) {
          const opening = grip ? fillet+grip*smooth(-.04,.26,z) : fillet
          const roof = z*us+side*uc+opening, floor = z*ls-side*lc+opening
          const gap = z >= 0 ? Math.min(roof,floor) : fillet-Math.hypot(z,side)
          if (gap >= 0) {
            if (jaw && d <= 1.01 && z > 0) {
              const teeth = fang(up,z*uc-side*us,roof,r) || fang(down,z*lc+side*ls,floor,r)
              if (teeth) data[index] = teeth
            }
            continue
          }
          if (d <= 1 && jaw && gap > -Math.max(.018,edge*.58)) {
            data[index] = muted ? ink : lip
            continue
          }
        }
        if (surface > 1) {
          data[index] = (skin ? skin.field[index]<=.9 : d<=outline) ? ink : depth
          continue
        }
        if (wound && cut < (.287*wound+Math.max(edge,.022))**2) {
          data[index] = muted ? ink : motion.growing ? food[5] : woundEdge
          continue
        }

        let tone = shade > 1.64 ? 1 : shade > .83 ? 2 : 3
        if (skin) {
          // A curved band of reflected light follows the common outer
          // surface, with a thin strip of transmitted light underneath.
          if (shade>.57 && light>.22 && surface>.3) tone=2
          if (surface>.73 && light>.48) tone=1
          if (surface>.918) tone=light>.15 ? 3 : 2
          if (surface>.45 && light<-.6) tone=4
          if (surface>.62 && surface<.78 && light<-.91) tone=5
        } else {
          if (surface > .955 && shade > 1.25 && v < .91) tone=3
          if (surface > .923 && shade < .47) tone=4
        }
        if (!plant && (!skin || surface>.35 && light<-.52)) {
          const spec = (u+v+.69)**2*6 + (u-v+.022)**2*1.72
          if (spec < .394) tone=5
        }
        const front=u*cm+v*sm, flank=v*cm-u*sm
        const patch=skin ? skin.coverage[index]>.48 :
          accent!==base && (accent===2 ? -front-.24*flank*flank : -flank-.24*front*front)>split
        const snout=jaw && (skin ? (f-.95)**2+1.18*side*side < .22+.66*g[3] : f-.18*side*side>jawPatch)
        const pigment=snout ? red : patch ? two : one
        let paint=pigment[tone]
        if (plant && r>6 && !snout) {
          const along=(leafCos*(front+leafY)-leafSin*(flank+leafX))/leafSize
          const across=(leafSin*(front+leafY)+leafCos*(flank+leafX))/leafSize
          if (Math.abs(across)<.31-.78*along*along) {
            const vein=(along-Math.abs(across)*.88+2.03)%.27
            const line=Math.abs(across)<.018 || (r>17 && Math.abs(across)>.036 && vein<.031)
            const leaf=muted ? dim : colors[1]
            paint=leaf[line ? 3 : 5]
          }
        }
        if (surface>=shell && exposure>.4 && !((jaw || p.m) && front>.77)) {
          // Radial seams and a bevel on each plate, in local body space.
          const angle = Math.atan2(flank,front)*4/Math.PI+4.5
          const facet = angle-Math.floor(angle)
          const seam = Math.min(facet,1-facet)
          const light = shade<.66 ? 4 : shade<1.38 ? 3 : 2
          paint=metal[light]
          if (surface<shell+.045 || seam<.049) paint=metal[0]
          else if (facet<.16 || surface>.89 && shade<.86) paint=metal[light+1]
          else if (facet>.86 || surface>.91) paint=metal[light-1]
        }
        if (motion.birthLight && surface>1-.21*motion.birthLight && !muted) paint=light>.25 ? colors[5][4] : shine
        if (flash && surface > 1-.08*flash) paint = pigment[5]
        if (p.hp<1 && surface>.81 && !muted && (u+v)*5%1>.5*(1+p.hp)) paint = woundEdge
        data[index] = paint
      }
    }
    const glint = Math.round(y-.5*r)*w+Math.round(x-.35*r)
    if (r >= 10 && (!skin || skin.owner[glint]===partIndex && skin.field[glint]>-.58*r) &&
        (!bites || -ca-sa < .62) && (!wound || (scarX+.35)**2+(scarY+.497)**2>(.287*wound+.045)**2)) {
      const sx = x-.35*r, sy = y-.497*r
      const length = Math.max(1,Math.round(r*.024))
      for (let i=-length; i<=length; i++) {
        this.dot(sx+i,sy,shine)
        this.dot(sx,sy+i,shine)
      }
    }
  }

  organs({p,cx:x,cy:y,r,motion},muted,skin) {
    if ((!skin && r<3) || (!p.poison && p.e<.1)) return
    // Lens, glands and plates are mounted to tissue. Opening the mouth
    // or tracking food must not rotate these organs around a biting jaw.
    const axis=motion.mount
    const ca = Math.cos(axis), sa = Math.sin(axis)
    const eye = p.e>=.1
    const bites = p.j || p.m
    if (p.poison) {
      const c = muted ? dim : colors[6]
      for (let i=0;i<3;i++) {
        const a = axis+1.33+i*.55
        const radius = r*(eye || p.l ? .71 : .54)
        const px = x+radius*Math.cos(a), py = y+radius*Math.sin(a)
        const size = Math.max(.65,r*(i===1 ? .16 : .11))
        this.disk(px,py,size+.88,c[0])
        this.disk(px,py,size,c[2])
        this.disk(px-size*.12,py-size*.2,size*.72,c[4])
        if (size>1.3) this.disk(px-size*.24,py-size*.35,size*.29,c[5])
      }
    }
    if (eye && r > 4) {
      if (skin) {
        // Only the active sensor has a large lens. The spare eyes stay
        // visible as small ocelli and take over after a sensory injury.
        const main = p.index===skin.sensor
        const size = r*(main ? Math.min(bites ? .36 : .53,.3+p.e*.26) : .18+.07*p.e)
        const shift = bites ? -.16*r : 0
        const cx = x+shift*ca, cy = y+shift*sa
        const gx = Math.cos(skin.angle), gy = Math.sin(skin.angle)
        const px = cx+gx*size*.185, py = cy+gy*size*.185
        this.disk(cx,cy+size*.12,size+.9,muted ? dim[2] : colors[4][1])
        this.disk(cx,cy,size+.55,pupil)
        this.disk(cx,cy,size,main ? lid : reflex)
        if (main) this.disk(cx-size*.07,cy-size*.09,size*.88,tooth)
        this.disk(px,py,size*.78,iris)
        this.disk(px,py-size*.08,size*.66,pupil)
        this.disk(px-size*.27,py-size*.36,size*.232,ivory)
        if (size>6) this.disk(px+size*.26,py+size*.24,size*.096,reflex)
        return
      }
      const size = Math.min(bites ? .36 : p.poison || p.l ? .46 : .69, .27+p.e*.5)*r
      const shift = bites ? -.16*r : 0
      const cx = x+shift*ca, cy = y+shift*sa
      this.disk(cx,cy,size+.75,pupil)
      this.disk(cx,cy,size,lid)
      this.disk(cx-size*.06,cy-size*.11,size*.88,tooth)
      const px = cx+ca*size*.405
      const py = cy+sa*size*.405
      this.disk(px,py,size*.55,pupil)
      this.disk(px-size*.15,py-size*.22,size*.17,ivory)
    }
  }

  // Draw the narrowing neck behind both bodies. The two halves recoil
  // towards their membranes when the connection pinches shut.
  organism(o, x, y, a, scale, time, muted, reduced = false, alpha = 1, birth) {
    const old = !reduced && o.preLoss && time<o.preLoss.time+SNAP ? o.preLoss : null
    const body = old ? old.body : o.body
    if (old) {
      alpha=1
      x += (old.x-o.px)*scale
      y += (old.y-o.py)*scale
    }
    const parts = body.active
    const jetAge=!reduced && o.jetTick>0 ? time-o.jetTick : Infinity
    if (old || reduced) birth=null
    if (birth) scale*=birth.scale
    const ca = Math.cos(a), sa = Math.sin(a)
    const poses = []
    let impulse = null
    for (let i=0; i<parts.length; i++) {
      const p = parts[i]
      const newborn=birth?.cells[p.index]
      const r = Math.max(1, (newborn?.r??p.r)*scale)
      const secondary = parts.length>1 && p!==body.mainMouth
      const motion = pose(p, a, time, o.id*2.39+i*.27 + time*2.93, reduced, secondary)
      if (p.t && !p.spikes && !p.armor) {
        if (!p.j && !p.m && !motion.feeding) motion.axis=a+p.direction
        motion.stretch*=1+.105*p.t
      }
      if (birth) {
        const local=birth.bud===p.index ? birth.age-.49 : birth.age
        motion.birthLight=smooth(.1,.45,local)-smooth(.5,1.12,local)
        motion.stretch*=1+.105*(smooth(.05,.4,local)-smooth(.4,.74,local))
        if (!motion.feeding) {
          const opening=smooth(.15,.55,local)
          motion.upper*=opening
          motion.lower*=opening
        }
      }
      if (body.shape && !reduced) {
        const wave = time*(2.15+1.4*Math.sqrt(body.motor/body.mass))+o.id*2.39-4.1*p.rear
        motion.stretch *= 1+.046*Math.sin(wave)
      }
      const u=newborn?.u??localX(p,alpha), v=newborn?.v??localY(p,alpha)
      const cx = x + (u*ca-v*sa)*scale + motion.dx*r
      const cy = y + (v*ca+u*sa)*scale + motion.dy*r
      const q = {p,cx,cy,r,motion}
      poses.push(q)
      if (motion.dx || motion.dy) {
        const force = r*r*(motion.dx**2+motion.dy**2)
        if (!impulse || impulse.force<force) impulse = {q,force}
      }
    }
    // Let adjacent lobes follow the largest strike or recoil. All organs,
    // appendages and the silhouette use the same displaced cell centres.
    for (let i=0; i<poses.length; i++) {
      const q = poses[i]
      const {p,r} = q
      if (impulse && q!==impulse.q) {
        const source = impulse.q
        const distance = (q.cx-source.cx)**2+(q.cy-source.cy)**2
        const pull = .72*source.r/(1+distance/(source.r+r)**2)
        q.cx += source.motion.dx*pull
        q.cy += source.motion.dy*pull
      }
      if (p.t && r >= 2) {
        const phase = o.id+i*.58 + (reduced ? 0 : time*(4.4+5.6*Math.sqrt(p.t)))
        this.tail(q.cx,q.cy,r,a+p.direction,phase,p.t,muted)
      }
      if (p.cilia && r>=3) {
        const phase=o.id+i*.58+(reduced ? 0 : time*(6+5*Math.sqrt(p.cilia)))
        const effort=reduced ? .55 : (.32+.68*(o.mind?.push??.55))
        this.cilia(q.cx,q.cy,r,a+body.head,phase,p.cilia,effort,muted)
      }
      if (p.jet && r>=2) {
        const offset=p.t && Math.cos(p.direction-body.head)>.8 ? .49 : 0
        this.nozzle(q.cx,q.cy,r,a+body.head+offset,jetAge,p.jet,muted)
      }
    }
    for (const {p,cx,cy,r,motion} of poses) {
      if (p.spikes && r>=3) this.spines(cx,cy,r,p,motion,muted)
    }
    if (body.parts.length>parts.length) {
      for (const p of body.parts) {
        if (p.hp || !body.plant) continue
        const {cx,cy,r} = budPose(p,x,y,a,scale,alpha)
        const c = muted ? dim : p.growth ? energy : colors[3]
        this.disk(cx,cy,r+1,ink)
        this.disk(cx,cy,r,c[0])
        this.disk(cx-r*.09,cy-r*.11,r*.84,p.growth || muted ? c[1] : c[3])
        this.disk(cx-r*.24,cy-r*.29,r*.32,p.growth || muted ? c[2] : c[5])
      }
    }
    let skin
    if (poses.length>1) {
      skin = this.membrane ??= new Membrane(this.w,this.h)
      skin.sensor = body.sensor?.index
      const rigidity=(body.spikes+body.armor+body.jaw+.67*body.motor)/body.mass
      skin.build(poses,bodyPalette(body),a,1-.32*rigidity)
    }
    for (let i=0;i<poses.length;i++) {
      const {p,cx,cy,r,motion} = poses[i]
      // Keep recessed mouths closed at rest. A neighbouring lobe can
      // fold over them as the swimmer bends, without opening a hole
      // through the middle of the animal.
      if (skin && !motion.feeding && (p.j || motion.upper)) {
        const tx=Math.round(cx+1.12*r*Math.cos(motion.axis))
        const ty=Math.round(cy+1.12*r*Math.sin(motion.axis))
        if (tx>=0 && ty>=0 && tx<this.w && ty<this.h) {
          const opening=smooth(-.12*r,.1*r,skin.field[ty*this.w+tx])
          motion.upper*=opening
          motion.lower*=opening
        }
      }
      if (motion.drawFood) {
        const f = p.snack, t = motion.pullFood
        const fx = cx + (1-t)*f.dx*scale + t*r*.55*Math.cos(motion.axis)
        const fy = cy + (1-t)*f.dy*scale + t*r*.55*Math.sin(motion.axis)
        const size = foodRadius(f)*scale*motion.drawFood
        if (f.dead) this.remains(fx,fy,size,!muted,f.poison)
        else this.pellet(fx,fy,size)
      }
      if (motion.morsel && r >= 7) this.fragment(cx,cy,r,p.strike,motion,time,muted)
      this.cell(cx,cy,r,p,motion,muted,skin,i)
    }
    // Finish the entire membrane before drawing lenses and glands, so
    // moving tissue boundaries can't slice an organ in half.
    for (const q of poses) this.organs(q,muted,skin)
    if (birth && !muted) {
      // Tiny golden droplets rise off the new lobe, also visible on the
      // whole-dish view where a cell can be smaller than one pixel.
      const q=poses.find(q=>q.p.index===birth.bud)
      const r=q?.r??body.radius*scale
      const t=smooth(q ? .72 : .34,1.63,birth.age)
      if (t>0 && t<1) {
        const size=Math.min(3,.8+.064*r)*Math.sin(Math.PI*t)
        const count=r<5 ? 3 : 6
        for (let i=0;i<count;i++) {
          if (Math.sin(Math.PI*t)<.06*(i+1)) continue
          const angle=o.id*1.94+i*2.4
          const d=r+1+t*(.4*r+4+i%3)
          const px=(q?.cx??x)+Math.cos(angle)*d
          const py=(q?.cy??y)+Math.sin(angle)*d-t*t*3
          this.disk(px,py,size,colors[5][4])
          if (size>1) this.dot(px-.5,py-.75,shine)
        }
      }
    }
    if (o.toxinTicks && !muted) {
      const r = o.body.radius*scale
      for (let i=0;i<4;i++) {
        const t = ((reduced ? 0 : time*1.35)+i*.25)%1
        const px = x+r*(.9-i*.57), py = y-r*(.47+t*.8)
        const size = Math.max(1,Math.min(r*.13,4)*(1-t*.6))
        this.disk(px,py,size+.7,colors[6][0])
        this.disk(px,py,size,colors[6][3])
        this.dot(px,py-1,colors[6][5])
      }
    }
    return parts.length === 1 ? poses[0].motion : null
  }

  fragment(x,y,r,event,motion,time,muted) {
    const t = time - event.at - SNAP
    const ca = Math.cos(motion.axis), sa = Math.sin(motion.axis)
    const size = .20*r*motion.morsel
    const reach = r*(.88-.33*smooth(.074,.21,t))
    const cx = x+ca*reach, cy = y+sa*reach
    const c = muted ? dim : colors[event.tissue]
    // A fleck of the bitten membrane stays in the closing jaws. Its
    // exposed side breaks into strands as the head pulls away.
    const length = r*.54*(smooth(0,.084,t)-smooth(.084,.18,t))
    for (let j=-1; j<=1; j++) {
      const n = Math.floor(length*(1-.28*Math.abs(j)))
      for (let k=0; k<n; k++) {
        const f = size*.5 + k, s = j*(size*.48+k*.12)+Math.sin(k*.17+j)*1.15
        this.dot(cx+ca*f-sa*s,cy+sa*f+ca*s,muted ? c[1] : meat[k%3===0 ? 5 : 3])
      }
    }
    if (size < .62) return
    const span = Math.ceil(1.33*size)
    for (let j=-span; j<=span; j++) {
      for (let i=-span; i<=span; i++) {
        const f = (i*ca+j*sa)/size, s = (j*ca-i*sa)/size
        const dist = f*f + s*s*(.89+.31*f)
        if (dist > 1 || f > .99-.55*Math.abs(s)+.05*((i+j)%3)) continue
        const torn = f > .05+.14*s-.21*s*s
        const speck = ((i*11+j*7+i*j)&15)<3
        const paint = torn && !muted ? meat[speck ? 5 : 3] : c[s < -.42 ? 5 : 3]
        this.dot(cx+i,cy+j,dist > 1-.7/size ? ink : paint)
      }
    }
  }

}
