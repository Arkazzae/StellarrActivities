import { M, materials, type Material } from './materials.ts';
import { World } from './world.ts';

export const scenes = [
  ['section', 'Przekrój geologiczny'],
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

function rockTone(world: World, x: number, y: number) {
  // Deformed strata cut by two small faults, with grain inside each bed.
  const bend = 4 * Math.sin(x * .042) + 1.3 * Math.sin(x * .12) + x * .045;
  const fault = Number(x + y * .35 > 176) * 5 + Number(x - y * .18 > 208) * 7;
  const bed = Math.floor((y + bend + fault) * .62);
  const vein = Math.sin(bed * 2.75) * 28 + Math.sin(bed * .51) * 38;
  return Math.round(104 + vein + world.random() * 55);
}

function section(world: World) {
  const { width: w, height: h } = world;
  const floor: Profile = [[0,.47],[.07,.5],[.16,.64],[.29,.79],[.41,.89],[.53,.90],
    [.60,.83],[.65,.67],[.69,.61],[.72,.63],[.76,.79],[.81,.87],[.87,.85],[.90,.72],[.923,.56],[.946,.53],[.957,.43],[.981,.42],[1,.355]];
  const dune: Profile = [[0,.29],[.065,.33],[.14,.43],[.21,.50],[.275,.61],[.38,.76],
    [.43,.83],[.50,.89],[.56,.92],[1,1.2]];
  const corniceTop: Profile = [[0,.105],[.06,.13],[.10,.15],[.135,.20],[.19,.225],[.23,.245],[.26,.255]];
  const corniceBase: Profile = [[0,.225],[.08,.240],[.13,.268],[.16,.26],[.185,.31],[.198,.277],[.23,.286],[.26,.26]];
  // The geotherm: the crust below the aquifer floor is reheated towards
  // magma temperature, so the sill sits in its own contact aureole and the
  // chamber below stays molten. Under the lake the knee stays below the
  // water line — rock touching the aquifer never passes boiling. Right of
  // the water the crust can already be hot at reservoir depth.
  const geotherm = (y: number, u: number) =>
    Math.min(1160, 20 + Math.max(0, y / h - (u > .72 ? .76 : .9)) * 12000);
  for (let x = 0; x < w; x++) {
    const u = x / (w - 1);
    const crag = 1.5 * Math.sin(x * .25) + .8 * Math.sin(x * 1.32) + 1.1 * Math.sin(x * .71);
    const bed = Math.floor(profile(u, floor) * h + crag);
    const top = Math.floor(profile(u, dune) * h + Math.sin(x * .5) * .65);
    // An underground magma sill emerges beneath the lake. Its roof is a
    // band of impermeable insulator — the cold crust above may not drain the
    // magma's heat, and the aquifer above stays a lake instead of flashing
    // into steam. The vent is left open: its plume boils until it freezes shut.
    const sill = h * (.923 - (u - .48) * .18) + 1.7 * Math.sin(x * .15);
    const vent = Math.abs(x - w * .536 - 1.3 * Math.sin(bed * .22)) < 2.3;
    const ledgeTop = Math.floor(profile(u, corniceTop) * h + crag * .5);
    const ledgeBase = Math.floor(profile(u, corniceBase) * h + crag * .85);
    for (let y = 0; y < h; y++) {
      const i = x + y * w;
      if (y >= bed || (u < .26 && y >= ledgeTop && y <= ledgeBase)) {
        const thickness = 2 + 2.4 * Math.sin((u - .36) / .5 * Math.PI) + Math.sin(x * .23);
        if ((u > .37 && u < .85 && y >= sill && y < sill + thickness) || (vent && y < sill + 2 && y >= bed)) {
          world.set(i, M.lava, 1190);
        } else if (u > .35 && u < .86 && y >= sill - 7 && y < sill && !vent) {
          world.set(i, M.insulator, geotherm(y, u), rockTone(world, x, y));
        } else {
          world.set(i, M.rock, geotherm(y, u), rockTone(world, x, y));
        }
      } else if (y >= top && u < .56 || u < .26 && y >= ledgeTop - 3 && y < ledgeTop) {
        const seam = Math.sin(y * .67 - x * .13 + 2.8 * Math.sin(x * .052));
        world.set(i, M.sand, 20, Math.round(104 + seam * 44 + world.random() * 103));
      } else if (u > .86 && y >= bed - 2 && y < bed) {
        world.set(i, M.lava, 1190);
      } else if (u < .68 && y >= h * .715) {
        world.set(i, M.water);
      } else if (u > .72 && y >= h * .73) {
        world.set(i, M.lava, 1190);
      }
    }
  }
  const inlet = Math.floor(w * .26);
  const lip = Math.floor(h * .25);
  const magmaX = w - 2;
  const magmaY = Math.floor(profile(magmaX / (w - 1), floor) * h) - 4;
  // The surface drip only paints a flow on the hillside now; the sill itself
  // is fed by a PT-style magma pump with its mouth inside the sill. Since
  // ParticleCreate shoves into occupied cells, it injects fresh lava by
  // pushing its neighbours aside instead of waiting for an empty cell.
  world.emitters.push({ x: magmaX, y: magmaY, material: M.lava, every: 8 });
  const feedX = Math.round(w * .536);
  const feedSill = h * (.923 - (feedX / (w - 1) - .48) * .18) + 1.7 * Math.sin(feedX * .15);
  world.emitters.push({ x: feedX, y: Math.floor(feedSill) + 1, material: M.lava, every: 4 });
  world.emitters.push({ x: inlet, y: lip, material: M.sand, every: 5 });
  for (let y = lip; y < h * .62; y += 2 + Math.floor(world.random() * 3)) {
    world.set(y * w + inlet + Math.floor(world.random() * 3), M.sand);
  }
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

export function loadScene(world: World, scene: Scene) {
  world.reset(0x3a1d8c6);
  if (scene === 'empty') return;
  if (scene === 'section') { section(world); return; }
  if (scene === 'optics') { optics(world); return; }
  if (scene === 'electrolysis') { electrolysis(world); return; }
  if (scene === 'stabilizer') { stabilizer(world); return; }
  if (scene === 'piston') { compressor(world); return; }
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
      } else if (scene === 'density') {
        if (u > .24 && u < .76 && v > .12 && (u <= .26 || u >= .74 || v > .88)) world.set(i, M.rock);
        else if (u > .26 && u < .74 && v >= .62 && v < .89) world.set(i, M.oil);
        else if (u > .26 && u < .74 && v >= .45 && v < .62) world.set(i, M.water);
        else if ((x - w * .46) ** 2 + (y - h * .28) ** 2 < (h * .11) ** 2) world.set(i, M.sand);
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
