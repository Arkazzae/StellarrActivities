import { M, materials, type Material } from './materials.ts';
import { World } from './world.ts';

export const scenes = [
  ['section', 'Przekrój wulkanu'],
  ['density', 'Wieża gęstości'],
  ['cycle', 'Obieg wody'],
  ['vessels', 'Naczynia połączone'],
  ['circuit', 'Grzałka impulsowa'],
  ['optics', 'Most optoelektroniczny'],
  ['electrolysis', 'Elektroliza i sito'],
  ['stabilizer', 'Pułapka grawitacyjna'],
  ['piston', 'Tłok i sprężarka'],
  ['empty', 'Pusta komora'],
] as const;
export type Scene = typeof scenes[number][0];

// Every scene is drawn on the 448 × 252 design grid of the chamber. Sketch
// scales and clips that drawing onto whatever grid the world really has, so
// a scene loaded into a small test world stays a coarse copy of itself and
// never wraps a row. Only + − × ÷ and floor decide a cell: every peer of a
// shared chamber builds the scene locally and must get the same bytes.
const DESIGN_W = 448, DESIGN_H = 252;

class Sketch {
  readonly world: World;
  readonly w: number;
  readonly h: number;
  private readonly sx: number;
  private readonly sy: number;
  constructor(world: World) {
    this.world = world;
    this.w = world.width;
    this.h = world.height;
    this.sx = world.width / DESIGN_W;
    this.sy = world.height / DESIGN_H;
  }

  /** Inclusive design range → inclusive world range; never empty. */
  private span(a: number, b: number, scale: number, size: number): [number, number] {
    const lo = Math.min(size - 1, Math.max(0, Math.floor(a * scale)));
    const hi = Math.min(size - 1, Math.max(lo, Math.floor((b + 1) * scale) - 1));
    return [lo, hi];
  }

  /** The world cell of a design cell. */
  at(x: number, y: number) {
    return this.span(y, y, this.sy, this.h)[0] * this.w + this.span(x, x, this.sx, this.w)[0];
  }

  /** Visit every world cell of a design rectangle with its design coords. */
  each(x0: number, y0: number, x1: number, y1: number, visit: (x: number, y: number, i: number) => void) {
    const [cx0, cx1] = this.span(x0, x1, this.sx, this.w), [cy0, cy1] = this.span(y0, y1, this.sy, this.h);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) visit(Math.floor(cx / this.sx), Math.floor(cy / this.sy), cy * this.w + cx);
  }

  /** A filled rectangle; tone may follow the design position. */
  fill(x0: number, y0: number, x1: number, y1: number, m: Material, temp?: number, tone?: (x: number, y: number) => number) {
    this.each(x0, y0, x1, y1, (x, y, i) => this.world.set(i, m, temp ?? materials[m].temperature, tone?.(x, y)));
  }

  /** Only the empty cells of a rectangle. */
  pour(x0: number, y0: number, x1: number, y1: number, m: Material, temp?: number) {
    this.each(x0, y0, x1, y1, (_x, _y, i) => { if (!this.world.kind[i]) this.world.set(i, m, temp ?? materials[m].temperature); });
  }

  /** A one-cell outline. */
  ring(x0: number, y0: number, x1: number, y1: number, m: Material) {
    this.fill(x0, y0, x1, y0, m);
    this.fill(x0, y1, x1, y1, m);
    this.fill(x0, y0, x0, y1, m);
    this.fill(x1, y0, x1, y1, m);
  }

  erase(x0: number, y0: number, x1: number, y1: number) {
    this.each(x0, y0, x1, y1, (_x, _y, i) => { if (this.world.kind[i]) this.world.set(i, M.empty); });
  }

  put(x: number, y: number, m: Material, temp?: number) {
    const i = this.at(x, y);
    this.world.set(i, m, temp ?? materials[m].temperature);
    return i;
  }

  emitter(x: number, y: number, material: Material, every: number) {
    const i = this.at(x, y);
    this.world.emitters.push({ x: i % this.w, y: (i / this.w) | 0, material, every });
  }

  spark(x: number, y: number) {
    const i = this.at(x, y);
    this.world.brush(i % this.w, (i / this.w) | 0, 0, 'spark', M.empty);
  }

  /** A seeded value noise in [0, 1): smooth along x, fixed per scene seed. */
  ridge(length: number, step: number) {
    const knots = Array.from({ length: Math.ceil(length / step) + 2 }, () => this.world.random());
    return (x: number) => {
      const k = Math.max(0, x) / step, n = Math.floor(k), f = k - n;
      const s = f * f * (3 - 2 * f);
      return knots[n] + (knots[n + 1] - knots[n]) * s;
    };
  }
}

type Profile = [number, number][];
function profile(x: number, points: Profile) {
  for (let n = 1; n < points.length; n++) {
    const [x1, y1] = points[n];
    if (x <= x1) {
      const [x0, y0] = points[n - 1];
      return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
  }
  return points[points.length - 1][1];
}

// Bedded rock: gently dipping strata, each bed its own shade band, with a
// little grain inside the bed.
function strata(world: World, dip: number) {
  return (x: number, y: number) => {
    const bed = Math.floor((y + x * dip) / 5);
    const band = (bed * 37) % 7;
    return Math.min(255, 70 + band * 22 + Math.floor(world.random() * 40));
  };
}

// ---- Przekrój wulkanu -------------------------------------------------------
// A volcano in cross-section. A lava pump deep in the magma chamber shoves
// fresh melt up the conduit; it brims over the crater's low seaward lip, runs
// down the flank into the bay, boils the water into steam and sets into new
// black rock — a delta that grows for minutes. The steam drifts up, cools
// under the cold sky and rains back into the sea.
function section(world: World) {
  const s = new Sketch(world);
  const tone = strata(world, .12);
  const ground: Profile = [[0, 196], [24, 190], [52, 184], [88, 150], [122, 104], [150, 74],
    [158, 72], [172, 76], [186, 80], [216, 112], [240, 134], [254, 140], [256, 160], [258, 196],
    [270, 212], [300, 222], [360, 226], [448, 224]];
  const bump = s.ridge(DESIGN_W, 9);
  const conduit = (y: number) => 164 + (y - 180) * .06;
  // The melt sits in an insulating skin of baked rock, so the chamber and
  // the conduit stay molten however long the scene runs.
  const chamber = (x: number, y: number, grow: number) =>
    ((x - 160) / (52 + grow)) * ((x - 160) / (52 + grow)) + ((y - 212) / (16 + grow)) * ((y - 212) / (16 + grow)) < 1;
  const vent = (x: number, y: number, grow: number) => y > 70 - grow && y < 210 && Math.abs(x - conduit(y)) < 4 + grow;
  // A lava tube branches off the conduit and runs down inside the seaward
  // flank to a sea cliff: its skin keeps the melt molten all the way, and it
  // pours out of the cliff face into the bay.
  const [ax, ay, bx, by] = [168, 100, 255, 146];
  const tube = (x: number, y: number) => {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const ex = x - ax - t * dx, ey = y - ay - t * dy;
    return Math.sqrt(ex * ex + ey * ey);
  };
  s.each(0, 0, DESIGN_W - 1, DESIGN_H - 1, (x, y, i) => {
    const top = profile(x, ground) + bump(x) * 3;
    if (y < top || x > 256 && y < 160) return;
    const d = tube(x, y);
    if (chamber(x, y, 0) || vent(x, y, 0) || d < 2.5 && x < bx - 3) world.set(i, M.lava, 1500);
    else if (chamber(x, y, 3) || vent(x, y, 2) || d < 4.5) world.set(i, M.insulator, 600, 60 + Math.floor(world.random() * 60));
    else world.set(i, M.rock, 20, tone(x, y));
  });
  // The summit: a crusted plug over the conduit.
  s.erase(156, 64, 172, 71);
  // A beach and a sand bar on the inland side.
  s.each(0, 150, 100, 200, (x, y, i) => {
    const top = profile(x, ground) + bump(x) * 3;
    if (y >= top - 6 && y < top && !world.kind[i]) world.set(i, M.sand);
  });
  // The bay.
  s.each(230, 150, DESIGN_W - 1, 230, (x, y, i) => {
    if (y >= 168 && !world.kind[i]) world.set(i, M.water);
  });
  // The magma pump works just past the mouth of the tube, in the open air
  // under the overhang: every new drop falls free into the bay, so the
  // flow can never crust over its own source.
  s.fill(bx - 2, by + 2, bx + 6, by + 3, M.insulator, 600);
  s.emitter(bx + 7, by + 1, M.lava, 5);
}

// ---- Wieża gęstości ---------------------------------------------------------
// A tall glass tank of water under oil. Three feeds rain sand, gravel and
// sawdust into it without end: the mixture sorts itself — sawdust rides the
// oil, sand settles on the bottom and gravel sinks through the sand. The oil
// the grains displace spills over a weir into a drain.
function density(world: World) {
  const s = new Sketch(world);
  const L = 146, R = 301, T = 52, B = 232;
  s.fill(L, T, L + 1, B, M.glass);
  s.fill(R - 1, T, R, B, M.glass);
  s.fill(L, B - 1, R, B, M.glass);
  // Weir: a notch in the right wall at the oil line, a lip and a gutter
  // that runs down into a drain.
  const weir = 104;
  s.erase(R - 1, weir - 6, R, weir - 1);
  s.fill(R + 1, weir, R + 14, weir, M.glass);
  s.fill(R + 14, weir - 4, R + 14, weir, M.glass);
  s.fill(R + 10, weir + 1, R + 10, 220, M.glass);
  s.fill(R + 22, weir - 12, R + 22, 220, M.glass);
  s.fill(R + 10, 221, R + 22, 222, M.glass);
  for (let x = R + 12; x <= R + 20; x += 2) s.put(x, 220, M.drain);
  s.fill(L + 2, 146, R - 2, B - 2, M.water);
  s.fill(L + 2, weir + 2, R - 2, 145, M.oil);
  s.emitter(196, 18, M.sand, 12);
  s.emitter(224, 18, M.gravel, 16);
  s.emitter(252, 18, M.sawdust, 20);
}

// Filled rectangle with the material's default temperature, clamped to the
// grid so the demo layouts survive even tiny viewports.
function rect(world: World, x0: number, y0: number, x1: number, y1: number, material: Material, temp?: number) {
  const w = world.width, h = world.height;
  for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++)
    for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++)
      world.set(x + y * w, material, temp ?? materials[material].temperature);
}

// Light bridge: a battery pulses a directional lamp whose beam refracts in a
// glass slab, passes a cold blue filter and a hydrogen chamber, and reaches a
// photocell. The photocell feeds an insulated line that hops over a crossing
// bare-metal rail and drives a heater warming a tube of noble gas.
function optics(world: World) {
  const { width: w, height: h } = world;
  const c = Math.max(5, Math.round(h * .3));
  const bx = Math.max(1, Math.round(w * .05));
  rect(world, bx, c - 2, bx + 1, c + 2, M.battery);
  world.set(c * w + bx + 2, M.lamp);
  const gx = Math.round(w * .22);
  rect(world, gx, c - 6, gx + 1, c + 6, M.glass); // tall enough to catch the fan at wide screens
  const fx = Math.round(w * .32);
  rect(world, fx, c - 2, fx, c + 2, M.filter, -20);
  const hx0 = Math.round(w * .42), hx1 = Math.round(w * .58);
  rect(world, hx0, c - 4, hx1, c + 4, M.glass);
  // One glass column keeps the photocell off the gas: its pulse would spark
  // the hydrogen and blow the chamber up as soon as the beam arrives.
  rect(world, hx0 + 1, c - 3, hx1 - 2, c + 3, M.hydrogen);
  rect(world, hx1, c - 1, hx1, c + 1, M.photocell);
  const wx = Math.round(w * .7);
  const ry = Math.max(c + 5, Math.round(h * .55));
  const by = Math.min(h - 4, ry + 11); // bulb rows ry+5..ry+9 stay fully under the rail at ry
  rect(world, hx1 + 1, c, wx, c, M.wire);
  rect(world, wx, c + 1, wx, ry - 1, M.wire);
  rect(world, Math.round(w * .45), ry, w - 2, ry, M.metal); // the bare bus it crosses
  rect(world, wx, ry + 1, wx, by, M.wire);
  const htx = Math.round(w * .8);
  rect(world, wx + 1, by, htx - 1, by, M.wire);
  rect(world, htx, by - 1, htx + 1, by + 1, M.heater);
  rect(world, htx - 1, Math.max(1, by - 6), htx + 3, by - 2, M.glass);
  rect(world, htx, Math.max(2, by - 5), htx + 2, by - 3, M.nobleGas);
}

// Sieve cell: an indestructible M.wall chamber, a grate floor that keeps the
// salt and sand grains on top while the water soaks through and dissolves the
// salt into brine. Platinum electrodes wired to batteries sit submerged and
// split the brine back into hydrogen and oxygen.
function electrolysis(world: World) {
  const { width: w, height: h } = world;
  const x0 = Math.round(w * .16), x1 = Math.round(w * .84);
  const y0 = Math.max(1, Math.round(h * .1)), y1 = Math.min(h - 1, Math.round(h * .9));
  rect(world, x0, y0, x1, y0, M.wall);
  rect(world, x0, y1, x1, y1, M.wall);
  rect(world, x0, y0, x0, y1, M.wall);
  rect(world, x1, y0, x1, y1, M.wall);
  const gy = Math.round(h * .55);
  rect(world, x0 + 1, gy, x1 - 1, gy, M.grate);
  for (let y = gy - 4; y < gy; y++)
    for (let x = x0 + 1; x < x1; x++) world.set(x + y * w, world.random() < .4 ? M.salt : M.sand);
  for (let y = gy + 1; y < y1; y++)
    for (let x = x0 + 1; x < x1; x++)
      world.set(x + y * w, y > y1 - 6 && x % 9 < 2 ? M.brine : M.water);
  const ey = y1 - 4;
  for (const cx of [Math.round(w * .33), Math.round(w * .67)]) {
    rect(world, cx - 2, ey, cx + 2, ey, M.platinum);
    rect(world, cx - 1, ey + 1, cx + 1, ey + 1, M.battery);
  }
}

// Gravity trap: a sealed zero-G chamber of M.gravWall with four switched-on,
// deeply cooled M.gravPump stabilisers in its corners. They hold a drop of
// molten gold (lava carrying M.gold) and a cloud of ionised noble gas in the
// heart of the cage, while outside — in honest Earth gravity — an M.cloner
// hops sand from its pad down into an open M.drain.
function stabilizer(world: World) {
  const { width: w, height: h } = world;
  const x0 = Math.max(2, Math.round(w * .32)), x1 = Math.min(w - 3, Math.round(w * .72));
  const y0 = Math.max(2, Math.round(h * .12)), y1 = Math.min(h - 3, Math.round(h * .8));
  rect(world, x0, y0, x1, y0, M.gravWall);
  rect(world, x0, y1, x1, y1, M.gravWall);
  rect(world, x0, y0, x0, y1, M.gravWall);
  rect(world, x1, y0, x1, y1, M.gravWall);
  for (const [px, py] of [[x0 + 2, y0 + 2], [x1 - 2, y0 + 2], [x0 + 2, y1 - 2], [x1 - 2, y1 - 2]]) {
    world.set(px + py * w, M.gravPump, -165); // repelling stabilisers
    world.brush(px, py, 0, 'spark', M.empty);
  }
  const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
  for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const i = cx + ox + (cy + oy) * w;
    world.set(i, M.lava, 1450);
    world.meltProduct[i] = M.gold;
  }
  for (const [ox, oy] of [[-3, -3], [0, -4], [3, -3], [-2, -2], [2, -2], [0, -2]]) {
    const i = cx + ox + (cy + oy) * w;
    world.set(i, M.plasma);
    world.meltProduct[i] = M.nobleGas; // the ionised cloud condenses back to gas
  }
  const floor = h - 2;
  rect(world, 1, floor, Math.max(1, x0 - 2), floor, M.rock);
  const gx = Math.max(2, x0 - 8);
  rect(world, gx + 4, floor - 1, gx + 4, floor - 1, M.drain);
  rect(world, gx, floor - 6, gx, floor - 6, M.cloner);
  rect(world, gx, floor - 7, gx + 1, floor - 7, M.sand); // the feed pad it latches onto
}

// Piston compressor: a sealed wall chamber whose ceiling carries an M.piston
// ram port. A hand-sparked piston walks its M.frame beam down through the
// vacuum above a heavy CO₂ pool; once the beam tip dips into the gas, every
// further stroke has nowhere to go and crushes the pocket against the floor —
// the pressure view shows the chamber lighting up as the gas pushes back.
function compressor(world: World) {
  const { width: w, height: h } = world;
  const x0 = Math.max(1, Math.round(w * .2));
  const x1 = Math.min(w - 2, x0 + Math.max(10, Math.round(w * .55)));
  const bot = Math.min(h - 2, Math.round(h * .84));
  const top = Math.max(1, bot - 13);
  rect(world, x0, top, x1, top, M.wall);
  rect(world, x0, bot, x1, bot, M.wall);
  rect(world, x0, top, x0, bot, M.wall);
  rect(world, x1, top, x1, bot, M.wall);
  const cx = (x0 + x1) >> 1;
  rect(world, cx, top, cx, top, M.piston); // ram port sealed into the ceiling
  rect(world, cx, top + 1, cx, top + 3, M.frame);
  for (let y = Math.max(top + 4, bot - 5); y < bot; y++)
    for (let x = x0 + 1; x < x1; x++)
      if (world.kind[y * w + x] === M.empty) world.set(y * w + x, M.co2);
  world.brush(cx, top, 0, 'spark', M.empty); // the ram goes to work at once
}

function legacy(world: World, scene: Scene) {
  const { width: w, height: h } = world;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h, i = x + y * w;
      if (scene === 'vessels') {
        const left = Math.floor(w * .32), right = Math.floor(w * .68), floor = Math.floor(h * .80);
        const arm = Math.max(5, Math.floor(w * .04)), top = Math.floor(h * .22);
        if (x < left || x > right || y < top || y > floor) continue;
        if (x < left + 2 || x > right - 2 || y > floor - 2 ||
            (x >= left + arm && x <= right - arm && y <= floor - arm)) world.set(i, M.glass);
        else if (x < left + arm && y > top + 4 || y > floor - arm) world.set(i, M.water);
      } else if (scene === 'circuit') {
        const left = Math.floor(w * .43), right = Math.floor(w * .76), floor = Math.floor(h * .74);
        const wire = Math.floor(h * .55), source = Math.floor(w * .19);
        const end = Math.floor(w * .62);
        if (x >= source - 6 && x < source && y >= wire - 4 && y <= wire + 4) world.set(i, M.battery);
        else if (x >= end && x < end + 6 && y >= wire - 3 && y <= wire + 3) world.set(i, M.heater);
        else if (x >= source && x < end && (y === wire || y === wire + 1)) world.set(i, M.metal);
        else if (x >= left && x <= right && y >= h * .44 && y <= floor &&
            (x < left + 2 || x > right - 2 || y >= floor - 1)) world.set(i, M.glass);
        else if (x > left && x < right && y > h * .51 && y < floor) world.set(i, M.water);
      } else {
        const bottom = .86 + Math.sin(x * .04) * .035;
        if (v > bottom || (u > .12 && u < .84 && v > .21 + u * .1 && v < .24 + u * .1)) world.set(i, M.rock);
        else if (u >= .1 && u < .45 && v > .77) world.set(i, M.lava);
        else if (v > .56 && v < .77) world.set(i, M.water);
        else if (u > .30 && u < .68 && v > .14 && v < .27) world.set(i, M.ice);
      }
    }
  }
}

export function loadScene(world: World, scene: Scene) {
  world.reset(0x3a1d8c6);
  if (scene === 'empty') return;
  if (scene === 'section') { section(world); return; }
  if (scene === 'density') { density(world); return; }
  if (scene === 'optics') { optics(world); return; }
  if (scene === 'electrolysis') { electrolysis(world); return; }
  if (scene === 'stabilizer') { stabilizer(world); return; }
  if (scene === 'piston') { compressor(world); return; }
  legacy(world, scene);
}
