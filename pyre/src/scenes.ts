import { M, materials, type Material } from './materials.ts';
import { World } from './world.ts';

export const scenes = [
  ['section', 'Przekrój wulkanu'],
  ['density', 'Wieża gęstości'],
  ['cycle', 'Obieg wody'],
  ['circuit', 'Grzałka z termistorem'],
  ['optics', 'Pierścień światła'],
  ['electrolysis', 'Elektroliza'],
  ['stabilizer', 'Mała planeta'],
  ['piston', 'Sprężarka'],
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

  /** An axis-aligned polyline, one cell thick. */
  line(points: [number, number][], m: Material) {
    for (let n = 1; n < points.length; n++) {
      const [x0, y0] = points[n - 1], [x1, y1] = points[n];
      this.fill(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), m);
    }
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
// A volcano by the sea, in cross-section. The magma chamber and the conduit
// glow inside a dark skin of baked rock that passes no heat, so they stay
// molten for as long as the scene runs. At the summit the conduit feeds a
// lava lake: fresh melt spatters into it from the vent and a sink in the
// crater wall swallows the overflow, so the lake neither crusts over nor
// buries the mountain. Rain keeps falling into the crater; every drop that
// lands on the lava flashes into a puff of steam, which drifts off, cools
// and rains down the cold flanks into the bay.
function section(world: World) {
  const s = new Sketch(world);
  const tone = strata(world, .12);
  const ground: Profile = [[0, 178], [12, 184], [30, 212], [56, 214], [74, 196], [100, 158], [130, 120],
    [154, 100], [162, 96], [184, 96], [194, 102], [232, 134], [270, 170], [290, 184], [320, 214], [360, 228],
    [410, 228], [428, 200], [440, 174], [448, 168]];
  const bump = s.ridge(DESIGN_W, 9);
  const conduit = (y: number) => 173 + (y - 180) * .04;
  const chamber = (x: number, y: number, grow: number) =>
    ((x - 168) / (54 + grow)) * ((x - 168) / (54 + grow)) + ((y - 218) / (13 + grow)) * ((y - 218) / (13 + grow)) < 1;
  const vent = (x: number, y: number, grow: number) => y > 104 - grow && y < 214 && Math.abs(x - conduit(y)) < 3.5 + grow;
  // Baked rock: a dark skin that passes no heat, so the melt never freezes.
  const skin = () => 140 + Math.floor(world.random() * 100);
  // The crater bowl, lined with the same skin.
  const bowl = (x: number, y: number, grow: number) =>
    ((x - 173) / (16 + grow)) * ((x - 173) / (16 + grow)) + ((y - 94) / (11 + grow)) * ((y - 94) / (11 + grow)) < 1 && y >= 94;
  s.each(0, 0, DESIGN_W - 1, DESIGN_H - 1, (x, y, i) => {
    const top = profile(x, ground) + bump(x) * 3;
    if (bowl(x, y, 0)) {
      if (y >= 98) world.set(i, M.lava, 1500);
      return;
    }
    if (y < top && !bowl(x, y, 2)) return;
    if (chamber(x, y, 0) || vent(x, y, 0)) world.set(i, M.lava, 1500);
    else if (chamber(x, y, 3) || vent(x, y, 2) || bowl(x, y, 2)) world.set(i, M.wall, 20, skin());
    else world.set(i, M.rock, 20, tone(x, y));
  });
  // Dunes round a small lake on the inland side, and the bay.
  s.each(60, 150, 110, 212, (x, y, i) => {
    const top = profile(x, ground) + bump(x) * 3;
    if (y >= top - 5 && y < top && !world.kind[i]) world.set(i, M.sand);
  });
  s.each(10, 200, 80, DESIGN_H - 1, (_x, _y, i) => { if (!world.kind[i]) world.set(i, M.water); });
  s.each(270, 186, 430, DESIGN_H - 1, (_x, _y, i) => { if (!world.kind[i]) world.set(i, M.water); });
  // The vent spatters fresh melt into the lake; the sink in the crater wall
  // keeps its level.
  s.emitter(173, 96, M.lava, 3);
  s.put(158, 98, M.drain);
  s.put(188, 98, M.drain);
  // Rain over the crater.
  s.emitter(164, 20, M.water, 21);
  s.emitter(182, 20, M.water, 25);
}

// ---- Wieża gęstości ---------------------------------------------------------
// A tall glass tank of water under oil. Three feeds rain sand, gravel and
// sawdust into it without end: the mixture sorts itself — sawdust rides the
// oil, sand settles on the bottom and gravel sinks through the sand. The oil
// the grains displace spills over a weir into a drain.
function density(world: World) {
  const s = new Sketch(world);
  const L = 166, R = 282, T = 40, B = 236;
  s.fill(L, T, L + 1, B, M.glass);
  s.fill(R - 1, T, R, B, M.glass);
  s.fill(L, B - 1, R, B, M.glass);
  // Weir: a notch in the right wall at the oil line and a spout into a
  // drain cup, so the level never climbs to the rim.
  const weir = 84;
  s.erase(R - 1, weir - 5, R, weir - 1);
  s.fill(R + 1, weir, R + 8, weir, M.glass);
  s.fill(R + 6, weir + 1, R + 6, weir + 12, M.glass);
  s.fill(R + 18, weir - 6, R + 18, weir + 12, M.glass);
  s.fill(R + 6, weir + 13, R + 18, weir + 14, M.glass);
  for (let x = R + 8; x <= R + 16; x += 2) s.put(x, weir + 12, M.drain);
  s.fill(L + 2, 148, R - 2, B - 2, M.water);
  s.fill(L + 2, weir + 14, R - 2, 147, M.oil);
  // Sand and gravel share one stream, so the heavier gravel visibly sinks
  // through the sand; magnesium (as dense as water) comes to rest on the
  // water under the oil; sawdust floats on top of it all.
  // Starter beds, so the tower shows its layers from the first frame.
  s.each(L + 2, B - 12, R - 2, B - 2, (x, y, i) => {
    const d = Math.abs(x - 205);
    if (y >= B - 2 - Math.max(0, 10 - d / 4)) world.set(i, y > B - 6 - Math.max(0, 6 - d / 4) ? M.gravel : M.sand);
  });
  s.each(214, 132, 254, 147, (x, y, i) => { if (y >= 147 - Math.max(0, 6 - Math.abs(x - 234) / 3)) world.set(i, M.magnesium); });
  s.each(240, 80, 276, 97, (x, y, i) => { if (y >= 97 - Math.max(0, 5 - Math.abs(x - 258) / 3) && !world.kind[i]) world.set(i, M.sawdust); });
  s.emitter(204, 10, M.sand, 9);
  s.emitter(205, 10, M.gravel, 13);
  s.emitter(234, 10, M.magnesium, 22);
  s.emitter(258, 10, M.sawdust, 26);
}

// ---- Obieg wody ----------------------------------------------------------------
// A sealed terrarium: a warm sea at the foot of a stone mountain. A heater
// under the sea floor, held below a few hundred degrees by a PTC thermistor,
// keeps the sea simmering. The steam climbs, cools under the cold metal lid
// over the sea and falls back as rain. No water enters or leaves. (Pyre's
// air carries vapour sideways only by diffusion, so the cloud does not drift
// over the mountain: the rain falls where the sea gave the steam up.)
function cycle(world: World) {
  const s = new Sketch(world);
  const L = 40, R = 408, T = 72, B = 212;
  s.fill(L, T, R, T + 1, M.wall);
  s.fill(L, T, 204, T + 1, M.metal);
  s.fill(L, B - 1, R, B, M.wall);
  s.fill(L, T, L + 1, B, M.wall);
  s.fill(R - 1, T, R, B, M.wall);
  const tone = strata(world, -.2);
  const ground: Profile = [[42, 204], [198, 204], [214, 188], [250, 156], [290, 126], [318, 114],
    [344, 120], [376, 140], [406, 150]];
  const bump = s.ridge(DESIGN_W, 7);
  s.each(L + 2, T + 2, R - 2, B - 2, (x, y, i) => {
    if (y >= profile(x, ground) + bump(x) * 4) world.set(i, M.rock, 20, tone(x, y));
  });
  // The sea floor: a thin stone plate over the heater strip.
  s.fill(L + 2, 204, 204, 207, M.rock, 20, tone);
  s.fill(L + 2, 168, 200, 203, M.water, 90); // a warm sea, so the cycle runs from the start
  s.fill(48, 208, 196, 209, M.heater);
  // Battery and thermistor outside the frame, the line through the wall.
  s.fill(8, 200, 22, 216, M.battery);
  s.line([[23, 208], [43, 208]], M.metal);
  s.fill(44, 208, 47, 208, M.ptc);
}

// ---- Grzałka i garnek -------------------------------------------------------
// A battery sends pulses down a bare metal line through a PTC thermistor into
// a heater strip under the stone floor of a ceramic pot. The pot simmers:
// steam bubbles climb through the water, condense on the cold metal lid and
// drip back, so the pot never runs dry. The thermistor sits by the heater and
// lets pulses through only below 100 °C, so the strip regulates itself
// instead of glowing ever hotter.
function circuit(world: World) {
  const s = new Sketch(world);
  // The pot: ceramic walls, a stone floor that passes the heat, a metal lid.
  s.fill(168, 104, 172, 200, M.ceramic);
  s.fill(276, 104, 280, 200, M.ceramic);
  s.fill(168, 196, 280, 200, M.rock);
  s.fill(162, 100, 286, 103, M.metal);
  s.fill(173, 132, 275, 195, M.water, 90); // hot from the tap, so it simmers at once
  // The heater strip under the floor, on a dark stand.
  s.fill(178, 201, 270, 202, M.heater);
  s.fill(160, 203, 288, 208, M.wall);
  // Battery, the line and the thermistor next to the heater.
  s.fill(84, 192, 100, 210, M.battery);
  s.line([[101, 201], [173, 201]], M.metal);
  s.fill(174, 201, 177, 201, M.ptc);
}

// ---- Pierścień światła --------------------------------------------------
// Four lamps and four photocells at the corners of a square: each beam
// lights a photocell, the photocell's pulse runs down an insulated wire to
// the next lamp, which fires the next beam. Started once, the light chases
// itself round the ring for ever, with no battery at all. Filters colour
// three of the beams, and a branch from one photocell flashes a neon tube in
// the middle on every lap.
function optics(world: World) {
  const s = new Sketch(world);
  const L = 100, R = 348, T = 56, B = 196;
  const line = (points: [number, number][], m: Material) => s.line(points, m);
  // Each side: a bank of five lamps fed from behind by an insulated bus (a
  // lamp shines away from the side its pulse came in), and at the far end a
  // plate of five photocells whose bus runs on round the corner to the next
  // bank.
  s.fill(L + 4, T - 2, L + 4, T + 2, M.lamp); // top bank, shines right
  s.fill(R - 4, B - 2, R - 4, B + 2, M.lamp); // bottom bank, shines left
  // A lamp fed from a lamp beside it shines into that neighbour and is lost,
  // and the side feed wins over the bus behind; the banks that shine up or
  // down keep a gap between their lamps.
  for (const dx of [-2, 0, 2]) {
    s.put(R + dx, T + 4, M.lamp); // right bank, shines down
    s.put(L + dx, B - 4, M.lamp); // left bank, shines up
  }
  s.fill(R - 4, T - 2, R - 4, T + 2, M.photocell);
  s.fill(R - 2, B - 4, R + 2, B - 4, M.photocell);
  s.fill(L + 4, B - 2, L + 4, B + 2, M.photocell);
  s.fill(L - 2, T + 4, L + 2, T + 4, M.photocell);
  line([[R - 3, T - 2], [R - 3, T + 3], [R + 2, T + 3]], M.wire);
  line([[R + 2, B - 3], [R - 3, B - 3], [R - 3, B + 2]], M.wire);
  line([[L + 3, B + 2], [L + 3, B - 3], [L - 2, B - 3]], M.wire);
  line([[L - 2, T + 3], [L + 3, T + 3], [L + 3, T - 2]], M.wire);
  // Each corner sits in a dark housing on its outer side, and a collimator
  // after every bank swallows the slanting rays of its fan, so only a
  // straight bar of light crosses the ring.
  for (const [x, y, dx, dy] of [[L, T, -1, -1], [R, T, 1, -1], [R, B, 1, 1], [L, B, -1, 1]]) {
    s.fill(Math.min(x + 4 * dx, x + 6 * dx), y - 6, Math.max(x + 4 * dx, x + 6 * dx), y + 6, M.wall);
    s.fill(x - 6, Math.min(y + 4 * dy, y + 6 * dy), x + 6, Math.max(y + 4 * dy, y + 6 * dy), M.wall);
  }
  const reach = 30;
  s.fill(L + 6, T - 5, L + 6 + reach, T - 4, M.wall); s.fill(L + 6, T + 4, L + 6 + reach, T + 5, M.wall);
  s.fill(R - 5, T + 6, R - 4, T + 6 + reach, M.wall); s.fill(R + 4, T + 6, R + 5, T + 6 + reach, M.wall);
  s.fill(R - 6 - reach, B - 5, R - 6, B - 4, M.wall); s.fill(R - 6 - reach, B + 4, R - 6, B + 5, M.wall);
  s.fill(L - 5, B - 6 - reach, L - 4, B - 6, M.wall); s.fill(L + 4, B - 6 - reach, L + 5, B - 6, M.wall);
  // Filters tint three sides: cold passes blue, warm green, hot red.
  s.fill(224, T - 2, 224, T + 2, M.filter, -20);
  s.fill(R - 2, 126, R + 2, 126, M.filter, 20);
  s.fill(224, B - 2, 224, B + 2, M.filter, 120);
  // A sealed glass tank of water on the top beam: the bar of light crosses
  // it straight, square to its walls.
  s.fill(150, T - 9, 190, T + 9, M.glass);
  s.fill(151, T - 8, 189, T + 8, M.water);
  // The neon tube: a one-cell bore of noble gas sealed in glass, fed from the
  // bottom-left plate through bare metal and a tungsten electrode (the
  // plasma would melt a plain metal tip). A wider or folded bore would crack
  // its glass with the pop of the discharge.
  s.fill(182, 124, 270, 128, M.glass);
  s.fill(185, 126, 267, 126, M.nobleGas);
  s.put(184, 126, M.tungsten);
  line([[L + 4, B - 3], [L + 4, 126], [183, 126]], M.metal);
  // Light the ring: a spark on every bus (a lamp sparked by hand would
  // always shine right), four pulses chasing each other.
  for (const [x, y] of [[L + 3, T], [R, T + 3], [R - 3, B], [L, B - 3]]) s.spark(x, y);
}

// ---- Elektroliza ------------------------------------------------------------
// A tank of distilled water with two glass bells standing in it, a platinum
// plate under each. A battery under the tank pulses both plates through
// metal leads; every pulse splits the water over each plate cell, two cells
// of hydrogen to one of oxygen, and the bubbles rise into the bells and
// push the water in them down. The bells stay under the surface (Pyre has no
// air pressure to hold a column up). Float valves at the waterline top the
// tank up; once a bell is full, the gas escapes and a vent in the lid takes it.
function electrolysis(world: World) {
  const s = new Sketch(world);
  const L = 116, R = 332, T = 50, B = 218, surface = 96;
  s.fill(L, T, R, T + 1, M.wall);
  s.fill(L, B - 3, R, B, M.wall);
  s.fill(L, T, L + 1, B, M.wall);
  s.fill(R - 1, T, R, B, M.wall);
  s.fill(L + 2, surface, R - 2, B - 4, M.distilled);
  for (const cx of [168, 280]) {
    // The bell: open at the foot, sealed at the top, under water.
    s.fill(cx - 9, 104, cx + 9, 104, M.glass);
    s.fill(cx - 9, 105, cx - 9, 196, M.glass);
    s.fill(cx + 9, 105, cx + 9, 196, M.glass);
    // The plate, flush with the floor so the gas is born on top of it.
    s.fill(cx - 1, B - 3, cx + 1, B - 3, M.platinum);
    s.fill(cx, B - 2, cx, B + 6, M.metal);
  }
  // The leads meet at a battery under the tank.
  s.fill(168, B + 6, 280, B + 6, M.metal);
  s.fill(220, B + 7, 228, B + 11, M.battery);
  // Float valves: a dispenser in each wall at the waterline drips fresh
  // distilled water in only while the level stands below it.
  // A dispenser fills diagonal cells too, so a lip of wall over the water
  // shields the one above the waterline.
  for (const [x, dx] of [[L + 1, 1], [R - 1, -1]]) {
    const i = s.put(x, surface, M.cloner);
    world.meltProduct[i] = M.distilled;
    s.put(x + dx, surface - 1, M.wall);
  }
  // The vent in the lid.
  for (let x = 216; x <= 232; x += 4) s.put(x, T + 1, M.drain);
}

// ---- Mała planeta -------------------------------------------------------------
// A sealed cage of gravity shield: inside there is no weight at all. A 4 × 4
// block of switched-on stabilisers in its heart, set warm, pulls everything
// in the cage towards it. Six sources on a ring round the core keep
// releasing sand, water and gravel, which drift inwards onto a starter
// planet and make it grow for minutes. Outside the cage, in ordinary
// gravity, a source pours sand into a stone cup for comparison.
function stabilizer(world: World) {
  const s = new Sketch(world);
  const L = 150, R = 298, T = 52, B = 200;
  s.ring(L, T, R, B, M.gravWall);
  s.ring(L - 1, T - 1, R + 1, B + 1, M.gravWall);
  const cx = 224, cy = 126;
  // A starter planet: water round a rocky core.
  s.each(cx - 10, cy - 10, cx + 10, cy + 10, (x, y, i) => {
    const r = (x - cx + .5) * (x - cx + .5) + (y - cy + .5) * (y - cy + .5);
    if (r < 100) world.set(i, r < 30 ? M.gravel : r < 60 ? M.sand : M.water);
  });
  s.fill(cx - 2, cy - 2, cx + 1, cy + 1, M.gravPump, 300);
  s.spark(cx, cy);
  // Six feeds on a ring round the core, so the planet grows from all sides;
  // none sits square to the core, or its grains would stack in one line.
  for (const [dx, dy, m] of [[54, 14, M.sand], [14, 54, M.water], [-40, 40, M.gravel], [-54, -14, M.sand],
    [-14, -54, M.water], [40, -40, M.water]] as [number, number, Material][])
    s.emitter(cx + dx, cy + dy, m, 24);
  // Outside: the same sand under plain weight, poured into a stone cup.
  s.fill(40, 196, 110, 199, M.rock);
  s.fill(40, 176, 43, 199, M.rock);
  s.fill(107, 176, 110, 199, M.rock);
  s.emitter(75, 70, M.sand, 16);
}

// ---- Tłok i sprężarka ---------------------------------------------------------
// Four sealed cylinders with a pool of heavy CO₂ at the foot of each and a
// ram of pistons in each head. Two pressure sensors in the head run each
// cylinder with no hand on it: while it is below +0.1 the low one pulses
// krzem P and the ram walks down; when the ram crushes the gas against the
// floor and the pressure passes +0.5 the high one pulses krzem N and the
// ram reels home. The pressure leaks away and the low sensor calls again —
// a compressor that keeps cycling, the cylinders out of step. The head
// row shares its air block with the bore, and the ram is half the bore
// wide, so the sensors and the gates read the gas, not the cold wall.
function compressor(world: World) {
  const s = new Sketch(world);
  const T = 92, B = 145;
  const cylinder = (x0: number, beam: number, running: boolean) => {
    const x1 = x0 + 35; // walls 2 thick around a 32-wide bore aligned to the air grid
    s.fill(x0, T, x1, T + 3, M.wall);
    s.fill(x0, B - 1, x1, B, M.wall);
    s.fill(x0, T, x0 + 1, B, M.wall);
    s.fill(x1 - 1, T, x1, B, M.wall);
    const row = T + 4, ram0 = x0 + 10, ram1 = x0 + 25;
    s.fill(x0 + 2, row, x1 - 2, row, M.wall);
    s.fill(ram0, row, ram1, row, M.piston);
    s.fill(ram0, row + 1, ram1, row + beam, M.frame);
    s.put(ram0 - 1, row, M.pSilicon);
    s.put(ram1 + 1, row, M.nSilicon);
    // Setpoints are housing temperatures: (t − 20) × 0.05 j.u.
    const low = s.put(ram0 - 2, row, M.pressureSensor, 22); // +0.1 j.u.
    world.content[low] = 1; // below-threshold mode
    s.put(ram1 + 2, row, M.pressureSensor, 30); // +0.5 j.u., above-threshold mode
    s.pour(x0 + 2, 128, x1 - 2, B - 2, M.co2);
    if (running) s.spark(ram0, row);
  };
  // Four cylinders, started at different points of the stroke.
  cylinder(142, 12, false);
  cylinder(186, 28, true);
  cylinder(230, 20, true);
  cylinder(274, 14, false);
}

const BUILDERS: Record<Exclude<Scene, 'empty'>, (world: World) => void> = {
  section, density, cycle, circuit, optics, electrolysis, stabilizer, piston: compressor,
};

export function loadScene(world: World, scene: Scene) {
  world.reset(0x3a1d8c6);
  if (scene !== 'empty') BUILDERS[scene](world);
}
