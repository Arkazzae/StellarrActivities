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
  ['antipowder', 'Antypył'],
  ['fireworks', 'Pokaz fajerwerków'],
  ['crystals', 'Grota kryształów'],
  ['garden', 'Ogród'],
  ['foundry', 'Odlewnia'],
  ['lake', 'Zamarzające jezioro'],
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

// ---- Antypył ------------------------------------------------------------------
// Two hourglasses on wooden stands. In the left one sand runs down through
// the neck as usual; the right one stands the same way up, yet its
// antipowder runs from the bottom bulb up through the neck and hangs from
// the top as an upside-down heap. A feed in each full bulb keeps it topped
// up, an overflow drain at its fill line takes the surplus, and drains at
// the far end of the other bulb stop the heap at its size. On the right,
// a weightless cage with a warm stabiliser in its heart: the sand and the
// antipowder its feeds release part ways, the sand gathering into a ball
// round the core and the antipowder pushed off into the corners.
function antipowder(world: World) {
  const s = new Sketch(world);
  const hourglass = (cx: number, grain: Material) => {
    const top = 24, bottom = 228, neck = 126, half = 102, bulb = 38;
    // Half-width of the bore: rounded bulbs pinched to a one-cell neck.
    const reach = (y: number) => {
      const t = Math.abs(y - neck) / half;
      const g = t < .6 ? 1 - ((.6 - t) / .6) * ((.6 - t) / .6) : 1 - ((t - .6) / .4) * ((t - .6) / .4) * .3;
      return bulb * g;
    };
    const inside = (x: number, y: number) => y >= top && y <= bottom && Math.abs(x - cx) <= reach(y);
    s.each(cx - bulb - 3, top - 2, cx + bulb + 3, bottom + 2, (x, y, i) => {
      if (inside(x, y)) return;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          if (inside(x + dx, y + dy)) { world.set(i, M.glass); return; }
    });
    // The wooden stand: caps and two posts.
    s.fill(cx - bulb - 8, top - 8, cx + bulb + 8, top - 3, M.wood);
    s.fill(cx - bulb - 8, bottom + 3, cx + bulb + 8, bottom + 8, M.wood);
    s.fill(cx - bulb - 8, top - 2, cx - bulb - 6, bottom + 2, M.wood);
    s.fill(cx + bulb + 6, top - 2, cx + bulb + 8, bottom + 2, M.wood);
    // The full bulb (top for sand, bottom for antipowder) and a small heap
    // already in the other one.
    const up = grain === M.antiPowder;
    s.each(cx - bulb, top, cx + bulb, bottom, (x, y, i) => {
      if (!inside(x, y)) return;
      const d = up ? neck - y : y - neck; // distance from the neck into the heap's bulb
      const full = up ? y > neck + 8 && y < neck + 78 : y < neck - 8 && y > neck - 78;
      const heap = d > 0 && Math.abs(d) > half - 14 + Math.abs(x - cx) / 3 - 10;
      if (full || heap) world.set(i, grain);
    });
    // Feed at the outer end of the full bulb, overflow at its fill line,
    // and drains in the far corners of the other bulb.
    const sign = up ? 1 : -1;
    s.emitter(cx - 6, neck + sign * 96, grain, 2);
    s.emitter(cx + 6, neck + sign * 96, grain, 2);
    for (const side of [-1, 1]) {
      s.put(cx + side * Math.floor(reach(neck + sign * 80)), neck + sign * 80, M.drain);
      s.put(cx + side * Math.floor(reach(neck - sign * 100)), neck - sign * 100, M.drain);
    }
  };
  hourglass(64, M.sand);
  hourglass(170, M.antiPowder);
  // The weightless cage.
  const L = 278, R = 386, T = 72, B = 180, cx = 332, cy = 126;
  s.ring(L, T, R, B, M.gravWall);
  s.ring(L + 1, T + 1, R - 1, B - 1, M.gravWall);
  s.fill(cx - 2, cy - 2, cx + 1, cy + 1, M.gravPump, 300);
  s.spark(cx, cy);
  // A ball of sand already held round the core.
  s.each(cx - 16, cy - 16, cx + 15, cy + 15, (x, y, i) => {
    const r = (x - cx + .5) * (x - cx + .5) + (y - cy + .5) * (y - cy + .5);
    if (r < 200 && !world.kind[i]) world.set(i, M.sand);
  });
  // Eight antipowder feeds just off the ball: every grain is thrown out to
  // the cage, whose inner face is lined with drains that take only
  // antipowder. Two slow sand feeds further out show the same pull drawing
  // sand in.
  for (const [dx, dy] of [[24, 0], [17, 17], [0, 24], [-17, 17], [-24, 0], [-17, -17], [0, -24], [17, -17]])
    s.emitter(cx + dx, cy + dy, M.antiPowder, 2);
  s.each(L + 2, T + 2, R - 2, B - 2, (x, y, i) => {
    if (x !== L + 2 && x !== R - 2 && y !== T + 2 && y !== B - 2) return;
    world.set(i, M.drain);
    world.meltProduct[i] = M.antiPowder;
  });
  s.emitter(cx - 38, cy - 30, M.sand, 60);
  s.emitter(cx + 40, cy + 28, M.sand, 60);
}

// ---- Pokaz fajerwerków ---------------------------------------------------------
// A long fuse winds down a board of stone shelves inside a dark housing, row
// by row, glowing a cell at a time and jumping the one-cell gaps left in it:
// the countdown. Its last cell lights a magnesium flare, which burns
// white-hot for a few seconds. Meanwhile the mortars on the columns keep
// firing: each drops its own shell to the foot of the bore, where an
// igniter of sparks lights it (a spark sinks and goes out, so unlike a
// flame it never blocks the bore), and the shell climbs out and bursts
// into sparks of one colour.
function fireworks(world: World) {
  const s = new Sketch(world);
  const tone = strata(world, .05);
  // The ground.
  s.fill(8, 232, 439, 243, M.rock, 20, tone);
  // The fuse board, housed in the dark wall so the falling sparks never
  // reach it.
  const L = 14, R = 150, T = 100, B = 231;
  s.fill(L, T, R, T + 1, M.wall);
  s.fill(L, T, L + 1, B, M.wall);
  s.fill(R - 1, T, R, B, M.wall);
  // Each row of fuse lies in a stone groove, a shelf under it and a cover
  // over it: on an open shelf the updraft of its own flares would blow the
  // grains apart into gaps too wide for the glow. The rows run left and
  // right in turn, joined by short fuse columns in stone slots.
  const rows = 7, pitch = 16, first = T + 13, lo = L + 6, hi = R - 6;
  for (let k = 0; k < rows; k++) {
    const y = first + k * pitch;
    const rightward = k % 2 === 0, end = rightward ? hi : lo;
    const into = k ? (rightward ? lo : hi) : -1; // where the column from above comes in
    s.fill(L + 2, y + 1, R - 2, y + 1, M.rock);
    s.fill(L + 2, y - 1, R - 2, y - 1, M.rock);
    if (into >= 0) s.put(into, y - 1, M.fusePowder);
    // The fuse; every 23rd cell is left out, a gap the glow jumps.
    s.each(lo, y, hi, y, (x, _y, i) => { if ((x - L) % 23 !== 11) world.set(i, M.fusePowder); });
    // Close the groove beyond the fuse's ends.
    s.fill(L + 2, y, lo - 1, y, M.rock);
    s.fill(hi + 1, y, R - 2, y, M.rock);
    if (k === rows - 1) {
      // The last row ends in a magnesium flare in the open: the groove's
      // cover stops short of it.
      s.erase(hi + 1, y - 1, R - 2, y - 1);
      s.fill(hi + 1, y - 2, R - 2, y, M.magnesium);
      break;
    }
    // The column down to the next row, through a hole in the shelf.
    s.fill(end - 1, y + 1, end + 1, y + pitch - 1, M.rock);
    s.fill(end, y + 1, end, y + pitch - 1, M.fusePowder);
  }
  // The match: the first cell of the top row is already glowing.
  s.put(lo, first, M.fusePowder, 450);
  // Mortars: short ceramic tubes on stone columns of different heights,
  // each with a shell feed and a spark igniter at the foot of the bore.
  const mortar = (x: number, floor: number, every: number) => {
    s.fill(x - 4, floor + 1, x + 4, 231, M.rock, 20, tone);
    s.fill(x - 3, floor - 9, x - 2, floor, M.ceramic);
    s.fill(x + 2, floor - 9, x + 3, floor, M.ceramic);
    s.emitter(x, floor - 6, M.firework, every);
    s.emitter(x - 1, floor, M.spark, 2);
  };
  [[178, 196, 181], [214, 156, 167], [250, 118, 149], [286, 86, 137],
    [322, 92, 143], [358, 126, 157], [394, 162, 173], [430, 200, 191]].forEach(([x, floor, every]) => mortar(x, floor, every));
}

// ---- Grota kryształów ------------------------------------------------------------
// A cave in bedded rock. Brine drips from six points in the roof onto seed
// crystals of quartz on the floor: every drop a crystal takes adds a cell of
// quartz and leaves fresh water behind, so the stalagmites grow towards the
// drips for minutes, each in the colour of its own seed. The rest of the
// brine runs down into a pool in the floor, where needles of quartz stand
// up from the bottom as far as the brine reaches. Drains in the floor and at
// the rim of the pool take away the fresh water the crystals leave behind.
function crystals(world: World) {
  const s = new Sketch(world);
  const tone = strata(world, -.08);
  const roof: Profile = [[30, 170], [44, 110], [80, 78], [150, 62], [224, 56], [298, 62], [368, 78], [404, 110], [418, 170]];
  const ground: Profile = [[30, 170], [44, 196], [90, 204], [150, 208], [180, 212], [188, 230], [260, 230], [268, 212],
    [298, 208], [358, 204], [404, 196], [418, 170]];
  const bump = s.ridge(DESIGN_W, 11);
  const roofAt = (x: number) => profile(x, roof) + bump(x) * 5;
  const floorAt = (x: number) => profile(x, ground);
  s.each(8, 8, DESIGN_W - 9, DESIGN_H - 9, (x, y, i) => {
    if (!(x > 30 && x < 418 && y > roofAt(x) && y < floorAt(x))) world.set(i, M.rock, 20, tone(x, y));
  });
  // Drains in the floor between the crystals take the water they leave and
  // the brine they let run off.
  for (const x of [50, 102, 145, 303, 346, 398]) {
    const y = Math.ceil(floorAt(x));
    s.fill(x, y - 3, x, y, M.drain);
  }
  // The pool, already seeded with needles.
  s.pour(182, 214, 266, 232, M.brine);
  for (let x = 192; x <= 256; x += 6) s.put(x, 229, M.quartz);
  for (const x of [183, 265]) s.put(x, 213, M.drain);
  // The drips: a rock nub in the roof with a feed just under its tip, and a
  // seed crystal on the floor under each, every one its own shade.
  [[78, 11, 30], [126, 9, 90], [164, 12, 150], [284, 10, 200], [322, 9, 120], [370, 11, 250]].forEach(([x, every, shade]) => {
    const top = Math.floor(roofAt(x));
    s.fill(x - 2, top - 2, x + 2, top + 3, M.rock, 20, tone);
    s.fill(x - 1, top + 4, x + 1, top + 6, M.rock, 20, tone);
    s.fill(x, top + 7, x, top + 7, M.rock, 20, tone);
    s.emitter(x, top + 9, M.brine, every);
    const floor = Math.ceil(floorAt(x));
    s.fill(x - 4, floor - 4, x + 4, floor + 1, M.quartz, 20, () => shade);
  });
}

// ---- Ogród ---------------------------------------------------------------------
// A brick planter of damp soil between two trellis towers joined by an arch.
// A vine planted at the foot of the left tower spreads over its lattice,
// crosses the arch a cell at a time and reaches the right tower some four
// minutes in. Below, the first seeds already lie on the bed, and every
// three-quarters of a minute another drops from a chute: each drinks from
// the damp soil, waits a few seconds and grows into a small branching tree,
// whose trunk then closes its chute.
function garden(world: World) {
  const s = new Sketch(world);
  // The planter: damp soil in a brick box.
  s.fill(14, 229, 433, 233, M.brick);
  s.fill(14, 206, 17, 233, M.brick);
  s.fill(430, 206, 433, 233, M.brick);
  s.each(18, 212, 429, 228, (_x, _y, i) => { world.set(i, M.soil); world.content[i] = 4; });
  // Two trellis towers: a frame and a lattice of crossed laths, every lath
  // gapped every few cells, because a vine never crosses a whole lath and
  // a closed diamond would trap it.
  const top = 120, foot = 211;
  for (const [x0, x1] of [[24, 64], [384, 424]]) {
    s.each(x0, top, x1, foot, (x, y, i) => {
      const edge = (x === x0 || x === x1) && y % 6 !== 3 || y === top && x % 6 !== 3;
      const lath = ((x + y) % 12 === 0 || (x - y + 1200) % 12 === 0) && y % 4 !== 1;
      if (edge || lath) world.set(i, M.wood);
    });
  }
  // The arch between them, one lath thick.
  const crown = 96;
  const arch = (x: number) => Math.floor(crown + (top - crown) * ((x - 224) / 160) * ((x - 224) / 160));
  for (let x = 64; x < 384; x++) {
    const a = arch(x), b = arch(x + 1);
    s.fill(x, Math.min(a, b), x, Math.max(a, b), M.wood);
  }
  // The vine, planted at the foot of the left tower.
  s.fill(27, foot - 3, 29, foot, M.vine);
  // Two seeds on the bed sprout within seconds; the chutes drop the rest one
  // at a time, the first almost at once, the last after four minutes.
  for (const x of [84, 364]) s.put(x, 211, M.seed);
  [124, 164, 204, 244, 284, 324].forEach((x, k) => s.emitter(x, 205, M.seed, 300 + k * 1900));
}

// ---- Odlewnia ------------------------------------------------------------------
// Four thermite casts on timers. Over each crucible hangs a fuse coiled in
// stone grooves, each coil longer than the one before, all four lit
// together. When the glow reaches the middle of a coil's last row, it
// lights a magnesium ribbon that runs down a short stone slot into the
// crucible; the magnesium burns white-hot and sets off the thermite
// charge, which turns into molten iron. The melt runs through the grate in
// the crucible's floor into a ceramic mould below and sets there into an
// ingot. The casts follow one another for five minutes. (Fuse powder is
// heavier than magnesium: the grains of the row right over the slot sink
// into it and the ribbon rises to meet the row, so the glow lights the
// ribbon a cell before the middle.)
function foundry(world: World) {
  const s = new Sketch(world);
  const tone = strata(world, .05);
  s.fill(8, 200, 439, 243, M.rock, 20, tone);
  [[20, 1], [127, 5], [234, 10], [341, 15]].forEach(([x0, rows]) => {
    const x1 = x0 + 86, cx = x0 + 43, cup = 150;
    // The coil: rows of fuse in grooves two cells apart, joined at
    // alternate ends, the last row four cells over the crucible; the
    // first cell is already glowing.
    const last = cup - 4, top = last - 2 * (rows - 1), lo = x0 + 6, hi = x1 - 6;
    s.fill(x0 + 2, top - 1, x1 - 2, last + 1, M.rock, 20, tone);
    for (let k = 0; k < rows; k++) {
      const y = top + 2 * k;
      s.fill(lo, y, hi, y, M.fusePowder);
      if (k < rows - 1) s.put(k % 2 ? lo : hi, y + 1, M.fusePowder);
    }
    s.put(lo, top, M.fusePowder, 450);
    // Under the middle of the last row a magnesium ribbon in a stone slot
    // reaches down to the magnesium layer in the crucible.
    s.fill(cx - 1, last + 2, cx + 1, cup + 1, M.rock, 20, tone);
    s.fill(cx, last + 1, cx, cup + 1, M.magnesium);
    // The crucible: a lidded ceramic cup with a grate for a floor, full of
    // thermite under a level layer of magnesium. The lid keeps the sparks
    // of a neighbour's cast off this one's magnesium.
    s.fill(cx - 18, cup - 1, cx - 17, cup + 16, M.ceramic);
    s.fill(cx + 17, cup - 1, cx + 18, cup + 16, M.ceramic);
    s.fill(cx - 16, cup - 1, cx - 2, cup, M.ceramic);
    s.fill(cx + 2, cup - 1, cx + 16, cup, M.ceramic);
    s.fill(cx - 16, cup + 15, cx + 16, cup + 16, M.grate);
    s.fill(cx - 16, cup + 4, cx + 16, cup + 14, M.thermite);
    s.fill(cx - 16, cup + 2, cx + 16, cup + 3, M.magnesium);
    // The mould under it, standing on the foundry floor.
    s.fill(cx - 22, cup + 20, cx - 21, 199, M.ceramic);
    s.fill(cx + 21, cup + 20, cx + 22, 199, M.ceramic);
  });
}

// ---- Zamarzające jezioro --------------------------------------------------------
// A lake in a rock basin under a cloud that sheds flakes of freezing powder.
// Every flake that lands turns the water round it into ice that keeps
// cooling itself and spreads its frost on through the water, so the ice
// sheet grows flake by flake for minutes. At the far end a warm spring, a
// heater under the shallows held at 60 °C by a temperature sensor, keeps a
// patch of open water that the frost never takes.
function frozenLake(world: World) {
  const s = new Sketch(world);
  const tone = strata(world, .06);
  const bed: Profile = [[8, 92], [36, 118], [80, 196], [150, 226], [250, 230], [320, 206], [360, 140], [412, 140], [430, 112], [440, 92]];
  s.each(8, 80, DESIGN_W - 9, DESIGN_H - 9, (x, y, i) => {
    if (y >= profile(x, bed)) world.set(i, M.rock, 20, tone(x, y));
  });
  s.pour(20, 114, 432, 236, M.water, 6);
  // The cloud: flakes fall from five points, out of step. The first few
  // are already on their way down.
  for (const [x, y] of [[96, 60], [178, 50], [250, 66], [312, 56]]) s.put(x, y, M.freezePowder);
  [[70, 331], [140, 433], [210, 383], [280, 467], [330, 409]].forEach(([x, every]) => s.emitter(x, 20, M.freezePowder, every));
  // The warm spring: a heater under the shallows at the right end. A
  // temperature sensor under it, set to 60 °C, pulses it through an
  // insulated wire whenever it cools below that.
  s.fill(368, 141, 408, 142, M.heater);
  s.fill(386, 143, 391, 145, M.wall);
  const sensor = s.put(388, 143, M.tempSensor, 60);
  world.content[sensor] = 1; // fire below the setpoint
  s.put(389, 143, M.wire);
}

const BUILDERS: Record<Exclude<Scene, 'empty'>, (world: World) => void> = {
  section, density, cycle, circuit, optics, electrolysis, stabilizer, piston: compressor, antipowder, fireworks, crystals, garden, foundry, lake: frozenLake,
};

export function loadScene(world: World, scene: Scene) {
  world.reset(0x3a1d8c6);
  if (scene !== 'empty') BUILDERS[scene](world);
}
