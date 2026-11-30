import { M, materials,               } from './materials.js';
import { World } from './world.js';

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
]         ;
                                             

// Every scene is drawn on the 448 × 252 design grid of the chamber. Sketch
// scales and clips that drawing onto whatever grid the world really has, so
// a scene loaded into a small test world stays a coarse copy of itself and
// never wraps a row. Only + − × ÷ and floor decide a cell: every peer of a
// shared chamber builds the scene locally and must get the same bytes.
const DESIGN_W = 448, DESIGN_H = 252;

class Sketch {
           world       ;
           w        ;
           h        ;
                   sx        ;
                   sy        ;
  constructor(world       ) {
    this.world = world;
    this.w = world.width;
    this.h = world.height;
    this.sx = world.width / DESIGN_W;
    this.sy = world.height / DESIGN_H;
  }

  /** Inclusive design range → inclusive world range; never empty. */
          span(a        , b        , scale        , size        )                   {
    const lo = Math.min(size - 1, Math.max(0, Math.floor(a * scale)));
    const hi = Math.min(size - 1, Math.max(lo, Math.floor((b + 1) * scale) - 1));
    return [lo, hi];
  }

  /** The world cell of a design cell. */
  at(x        , y        ) {
    return this.span(y, y, this.sy, this.h)[0] * this.w + this.span(x, x, this.sx, this.w)[0];
  }

  /** Visit every world cell of a design rectangle with its design coords. */
  each(x0        , y0        , x1        , y1        , visit                                           ) {
    const [cx0, cx1] = this.span(x0, x1, this.sx, this.w), [cy0, cy1] = this.span(y0, y1, this.sy, this.h);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) visit(Math.floor(cx / this.sx), Math.floor(cy / this.sy), cy * this.w + cx);
  }

  /** A filled rectangle; tone may follow the design position. */
  fill(x0        , y0        , x1        , y1        , m          , temp         , tone                                   ) {
    this.each(x0, y0, x1, y1, (x, y, i) => this.world.set(i, m, temp ?? materials[m].temperature, tone?.(x, y)));
  }

  /** Only the empty cells of a rectangle. */
  pour(x0        , y0        , x1        , y1        , m          , temp         ) {
    this.each(x0, y0, x1, y1, (_x, _y, i) => { if (!this.world.kind[i]) this.world.set(i, m, temp ?? materials[m].temperature); });
  }

  /** A one-cell outline. */
  ring(x0        , y0        , x1        , y1        , m          ) {
    this.fill(x0, y0, x1, y0, m);
    this.fill(x0, y1, x1, y1, m);
    this.fill(x0, y0, x0, y1, m);
    this.fill(x1, y0, x1, y1, m);
  }

  /** An axis-aligned polyline, one cell thick. */
  line(points                    , m          ) {
    for (let n = 1; n < points.length; n++) {
      const [x0, y0] = points[n - 1], [x1, y1] = points[n];
      this.fill(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), m);
    }
  }

  erase(x0        , y0        , x1        , y1        ) {
    this.each(x0, y0, x1, y1, (_x, _y, i) => { if (this.world.kind[i]) this.world.set(i, M.empty); });
  }

  put(x        , y        , m          , temp         ) {
    const i = this.at(x, y);
    this.world.set(i, m, temp ?? materials[m].temperature);
    return i;
  }

  emitter(x        , y        , material          , every        ) {
    const i = this.at(x, y);
    this.world.emitters.push({ x: i % this.w, y: (i / this.w) | 0, material, every });
  }

  spark(x        , y        ) {
    const i = this.at(x, y);
    this.world.brush(i % this.w, (i / this.w) | 0, 0, 'spark', M.empty);
  }

  /** A seeded value noise in [0, 1): smooth along x, fixed per scene seed. */
  ridge(length        , step        ) {
    const knots = Array.from({ length: Math.ceil(length / step) + 2 }, () => this.world.random());
    return (x        ) => {
      const k = Math.max(0, x) / step, n = Math.floor(k), f = k - n;
      const s = f * f * (3 - 2 * f);
      return knots[n] + (knots[n + 1] - knots[n]) * s;
    };
  }
}

                                  
function profile(x        , points         ) {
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
function strata(world       , dip        ) {
  return (x        , y        ) => {
    const bed = Math.floor((y + x * dip) / 5);
    const band = (bed * 37) % 7;
    return Math.min(255, 70 + band * 22 + Math.floor(world.random() * 40));
  };
}

// ---- Przekrój wulkanu -------------------------------------------------------
// A coastal volcano in cross-section. Its magma chamber and conduit glow in a
// skin of baked rock that keeps them molten; a lava tube carries the melt
// out to the sea cliff, where it pours from an overhang into the bay. Each
// drop that meets the water sets into new rock at once and boils a puff of
// steam: a new island of black rock rises out of the bay for minutes, while
// the steam drifts up, cools under the sky and rains back into the sea.
function section(world       ) {
  const s = new Sketch(world);
  const tone = strata(world, .12);
  const ground          = [[0, 200], [30, 194], [60, 184], [96, 150], [126, 116], [150, 96],
    [160, 92], [176, 93], [188, 98], [270, 172], [282, 176], [300, 214], [340, 226], [448, 230]];
  const bump = s.ridge(DESIGN_W, 9);
  const conduit = (y        ) => 168 + (y - 180) * .04;
  const chamber = (x        , y        , grow        ) =>
    ((x - 160) / (52 + grow)) * ((x - 160) / (52 + grow)) + ((y - 216) / (14 + grow)) * ((y - 216) / (14 + grow)) < 1;
  const vent = (x        , y        , grow        ) => y > 104 - grow && y < 212 && Math.abs(x - conduit(y)) < 3.5 + grow;
  // Baked rock: a dark skin that passes no heat, so the melt never freezes.
  const skin = () => 140 + Math.floor(world.random() * 100);
  // The lava channel: a groove down the seaward flank, 5 cells deep, lined
  // with the same skin, from the crater lip to the shore pool.
  const flank = (x        ) => profile(x, ground);
  s.each(0, 0, DESIGN_W - 1, DESIGN_H - 1, (x, y, i) => {
    const top = profile(x, ground) + bump(x) * (x > 186 && x < 300 ? 0 : 3);
    if (y < top) return;
    const groove = x >= 186 && x <= 282 && y < flank(x) + 6;
    const lining = x >= 184 && x <= 284 && y < flank(x) + 9;
    if (chamber(x, y, 0) || vent(x, y, 0)) world.set(i, M.lava, 1500);
    else if (groove) return;
    else if (chamber(x, y, 3) || vent(x, y, 2) || lining) world.set(i, M.wall, 20, skin());
    else world.set(i, M.rock, 20, tone(x, y));
  });
  // The crater: a skin-lined bowl, open over the conduit.
  s.fill(152, 96, 188, 108, M.wall, 20);
  s.erase(158, 92, 186, 102);
  // Dunes on the inland side.
  s.each(0, 150, 110, 210, (x, y, i) => {
    const top = profile(x, ground) + bump(x) * 3;
    if (y >= top - 5 && y < top && !world.kind[i]) world.set(i, M.sand);
  });
  // The bay.
  s.each(284, 184, DESIGN_W - 1, DESIGN_H - 1, (_x, _y, i) => {
    if (!world.kind[i]) world.set(i, M.water);
  });
  // The shore pool where the channel ends: the melt meets the bay through
  // its open side, and a sink in its back wall swallows what arrives, so the
  // flow runs on without ever filling the scene with rock.
  s.put(280, 182, M.drain);
  s.put(280, 180, M.drain);
  s.emitter(172, 96, M.lava, 2);
}

// ---- Wieża gęstości ---------------------------------------------------------
// A tall glass tank of water under oil. Three feeds rain sand, gravel and
// sawdust into it without end: the mixture sorts itself — sawdust rides the
// oil, sand settles on the bottom and gravel sinks through the sand. The oil
// the grains displace spills over a weir into a drain.
function density(world       ) {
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
  s.emitter(204, 10, M.sand, 9);
  s.emitter(205, 10, M.gravel, 13);
  s.emitter(234, 10, M.magnesium, 22);
  s.emitter(258, 10, M.sawdust, 26);
}

// ---- Grzałka i garnek -------------------------------------------------------
// A battery sends pulses down a bare metal line through a PTC thermistor into
// a heater strip under the stone floor of a ceramic pot. The pot simmers:
// steam bubbles climb through the water, condense on the cold metal lid and
// drip back, so the pot never runs dry. The thermistor sits by the heater and
// lets pulses through only below 100 °C, so the strip regulates itself
// instead of glowing ever hotter.
function circuit(world       ) {
  const s = new Sketch(world);
  // The pot: ceramic walls, a stone floor that passes the heat, a metal lid.
  s.fill(168, 104, 172, 200, M.ceramic);
  s.fill(276, 104, 280, 200, M.ceramic);
  s.fill(168, 196, 280, 200, M.rock);
  s.fill(162, 100, 286, 103, M.metal);
  s.fill(173, 132, 275, 195, M.water);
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
function optics(world       ) {
  const s = new Sketch(world);
  const L = 100, R = 348, T = 56, B = 196;
  const line = (points                    , m          ) => s.line(points, m);
  // Each side: a bank of five lamps fed from behind by an insulated bus (a
  // lamp shines away from the side its pulse came in), and at the far end a
  // plate of five photocells whose bus runs on round the corner to the next
  // bank.
  s.fill(L + 4, T - 2, L + 4, T + 2, M.lamp); // top bank, shines right
  s.fill(R - 2, T + 4, R + 2, T + 4, M.lamp); // right bank, shines down
  s.fill(R - 4, B - 2, R - 4, B + 2, M.lamp); // bottom bank, shines left
  s.fill(L - 2, B - 4, L + 2, B - 4, M.lamp); // left bank, shines up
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
function electrolysis(world       ) {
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
  for (const x of [L + 1, R - 1]) {
    const i = s.put(x, surface, M.cloner);
    world.meltProduct[i] = M.distilled;
  }
  // The vent in the lid.
  for (let x = 216; x <= 232; x += 4) s.put(x, T + 1, M.drain);
}

// Gravity trap: a sealed zero-G chamber of M.gravWall with four switched-on,
// deeply cooled M.gravPump stabilisers in its corners. They hold a drop of
// molten gold (lava carrying M.gold) and a cloud of ionised noble gas in the
// heart of the cage, while outside — in honest Earth gravity — an M.cloner
// hops sand from its pad down into an open M.drain.
function stabilizer(world       ) {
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

// ---- Tłok i sprężarka ---------------------------------------------------------
// Two sealed cylinders with a pool of heavy CO₂ at the foot of each and a
// ram of pistons in each head. Two pressure sensors in the head run each
// cylinder with no hand on it: while it is below +0.1 the low one pulses
// krzem P and the ram walks down; when the ram crushes the gas against the
// floor and the pressure passes +0.5 the high one pulses krzem N and the
// ram reels home. The pressure leaks away and the low sensor calls again —
// a compressor that keeps cycling, the two cylinders out of step. The head
// row shares its air block with the bore, and the ram is half the bore
// wide, so the sensors and the gates read the gas, not the cold wall.
function compressor(world       ) {
  const s = new Sketch(world);
  const T = 92, B = 145;
  const cylinder = (x0        , extended         ) => {
    const x1 = x0 + 35; // walls 2 thick around a 32-wide bore aligned to the air grid
    s.fill(x0, T, x1, T + 3, M.wall);
    s.fill(x0, B - 1, x1, B, M.wall);
    s.fill(x0, T, x0 + 1, B, M.wall);
    s.fill(x1 - 1, T, x1, B, M.wall);
    const row = T + 4, ram0 = x0 + 10, ram1 = x0 + 25;
    s.fill(x0 + 2, row, x1 - 2, row, M.wall);
    s.fill(ram0, row, ram1, row, M.piston);
    s.fill(ram0, row + 1, ram1, row + (extended ? 28 : 12), M.frame);
    s.put(ram0 - 1, row, M.pSilicon);
    s.put(ram1 + 1, row, M.nSilicon);
    // Setpoints are housing temperatures: (t − 20) × 0.05 j.u.
    const low = s.put(ram0 - 2, row, M.pressureSensor, 22); // +0.1 j.u.
    world.content[low] = 1; // below-threshold mode
    s.put(ram1 + 2, row, M.pressureSensor, 30); // +0.5 j.u., above-threshold mode
    s.pour(x0 + 2, 128, x1 - 2, B - 2, M.co2);
    if (extended) s.spark(ram0, row);
  };
  cylinder(166, false);
  cylinder(246, true);
}

function legacy(world       , scene       ) {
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

export function loadScene(world       , scene       ) {
  world.reset(0x3a1d8c6);
  if (scene === 'empty') return;
  if (scene === 'section') { section(world); return; }
  if (scene === 'density') { density(world); return; }
  if (scene === 'circuit') { circuit(world); return; }
  if (scene === 'optics') { optics(world); return; }
  if (scene === 'electrolysis') { electrolysis(world); return; }
  if (scene === 'stabilizer') { stabilizer(world); return; }
  if (scene === 'piston') { compressor(world); return; }
  legacy(world, scene);
}
