import { form, measure } from './softbody.js'

export const TYPES = ['mouth','leaf','tail','jaw','eye','spikes','venom','shell','cilia','jet']
export const TAU = 2 * Math.PI
export const power = share => share < .1 ? 0 : share ** 1.45
export const expressed = (share,index,part) => index===3 && part ? !!part.j : index===4 ? share>0 : share>=.1
export const linkCost = links => links*(.03+.004*(links-1))

// Different jobs require different genes. A cell doing several jobs also
// has to regulate them together. Duplicating a specialist adds no new gene.
function complexity(parts) {
  const genes=new Set()
  let extra=0
  for (const p of parts) {
    let tasks=0
    for (let i=0;i<p.shares.length;i++) if (expressed(p.shares[i],i,p)) {
      genes.add(i)
      tasks++
    }
    extra+=Math.max(0,tasks-1)
  }
  const points=genes.size+extra, links=parts.length-1
  // Rates on the energy meter, independent of cell area. The first
  // function is already covered by basal upkeep. Each extra link costs
  // slightly more as the number of cells to coordinate increases.
  return {types:genes.size,extra,points,genes:.02*Math.max(0,points-1),links:linkCost(links)}
}

// Pad sparse presets to one share per trait.
export function cell(genes, r = 1.55, parent = -1, angle = 0, focus = .6) {
  if (genes.length<TYPES.length) genes = genes.concat(Array(TYPES.length-genes.length).fill(0))
  return { genes, r, parent, angle, focus }
}

export function anatomy(genome, parts = [], elastic = false) {
  const active = []
  let fullMass = 0
  let mass = 0, cx = 0, cy = 0, cost = 0, fx = 0, fy = 0
  let mouth = 0, leaf = 0, flagellum = 0, jaw = 0, eye = 0, sensor = null
  let cilia=0, jet=0
  let spikes = 0, poison = 0, armor = 0, green = 0
  for (const [index,gene] of genome.entries()) {
    const { r, angle, genes, parent, focus } = gene
    const area = r * r
    fullMass += area
    let part = parts[index]
    if (!part) {
      const sum = genes.reduce((a, b) => a + b)
      const shares = genes.map(x => x / sum)
      const [m,l,t,,,spikes,poison,armor,cilia,jet] = shares.map(power)
      // Photosynthetic tissue competes with the jaw's contractile tissue
      // within a single cell. A dedicated jaw in a separate cell keeps its force.
      const j=power(shares[3]-(l ? .45*shares[1] : 0))
      part = {index, parent, r, shares, m,l,t,j,e:shares[4],focus,spikes,poison,armor,cilia,jet,
        wx:0, wy:0, shade:0, sun:0, light:0, loss:0, scar:0, photo:0,
        hp:1, growth:0, hurt:-1}
      parts.push(part)
    }
    part.r = r
    green += part.shares[1] * area
    if (!part.hp) continue
    // A surviving branch reattaches to the closest live ancestor. Even
    // a bite through the centre must leave a single connected animal.
    let base = parts[parent]
    while (base && !base.hp) base = parts[base.parent]
    base ??= active[0]
    let x = 0, y = 0, phi = angle
    if (base) {
      // Resolve occupied mounting points before relaxing the tissue.
      for (let t = 0; t < 16; t++) {
        x = base.x + (base.r + r) * .92 * Math.cos(phi)
        y = base.y + (base.r + r) * .92 * Math.sin(phi)
        if (!active.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < ((r + p.r) * .84) ** 2)) break
        phi += Math.PI / 8
      }
    }
    const {m,l,t,j,e} = part
    part.x = x
    part.y = y
    part.direction = base && t ? phi - Math.PI : 0
    active.push(part)
    mass += area
    cx += x * area
    cy += y * area
    mouth += m * area
    leaf += l * area
    flagellum += t * area
    cilia += part.cilia*area
    jet += part.jet*area
    jaw += j * area
    eye += e * area
    spikes += part.spikes * area
    poison += part.poison * area
    armor += part.armor * area
    if (e > 0 && (!sensor || sensor.e < e)) sensor = part
    cost += area ** .75
  }
  if (!active.length) throw Error('No surviving cells')
  for (const p of active) {
    p.x -= cx / mass
    p.y -= cy / mass
    const force = p.t * p.r * p.r
    fx += force * Math.cos(p.direction)
    fy += force * Math.sin(p.direction)
    p.prevX=p.prevY=undefined
  }
  const shape = elastic && active.length>1 ? form(active,mass,fx,fy) : null
  for (const p of active) {
    // Let peripheral mouths and jaws open outwards, clear of the body.
    p.facing = (p.j || p.m) && active.length > 1 ? Math.atan2(p.y,p.x) : 0
    if (p.homeX===undefined) { p.homeX=p.x; p.homeY=p.y }
  }
  // A new bud grows from the nearest surviving original neighbour.
  if (active.length<parts.length) for (const p of parts) {
    if (p.hp) continue
    let best = Infinity
    for (const q of active) {
      const dx=p.homeX-q.homeX, dy=p.homeY-q.homeY
      const distance = dx*dx+dy*dy
      if (distance<best) {
        p.mount = q
        p.budAngle = Math.atan2(dy,dx)
        best = distance
      }
    }
  }

  const kind = jaw > 0 && jaw * 3 >= leaf ? 2 : leaf > mouth ? 1 : 0
  const body = { parts, active, shape, fullMass, mass, radius:0, cost, fx, fy, twist:0, head: Math.atan2(fy, fx),
    motor:flagellum+cilia+jet, flagellum, cilia, jet, mouth, leaf, jaw, eye, spikes, poison, armor, sensor, kind,
    // Only plants regrow lost cells: bodies which are more leaf than anything else together.
    plant:green>.5*fullMass, mainMouth:null }
  body.complexity=complexity(active)
  body.geneticPoints=active.length===parts.length ? body.complexity.points : complexity(parts).points
  body.organCost=.1*eye+.08*jaw+.09*spikes+.14*poison+.1*armor
  body.digestion=1
  if (jaw && leaf) {
    body.organCost+=.32*Math.min(leaf,jaw)
    body.digestion=jaw/(jaw+.65*leaf)
  }

  measure(body)
  // Keep the main smooth mouth open at rest. Additional feeding sites
  // open when they eat. Every jaw retains its own set of teeth.
  let best = 0
  if (!jaw && mouth) for (const p of active) {
    const score = p.m*p.r*p.r*(1+Math.hypot(p.x,p.y)/body.radius)
    if (score>best) { best=score; body.mainMouth=p }
  }
  return body
}
