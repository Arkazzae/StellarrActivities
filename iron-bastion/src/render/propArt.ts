/**
 * Hand-placed pixel art for the arena's fixed props: brick and steel wall
 * tiles (seamless), the four-bastion HQ, the defence-turret emplacement and
 * its rotating faction head, explosive fuel drums and the POI capture pad.
 *
 * Same language as the tanks in `tankArt.ts`: an ink outline, a lit top/left
 * edge, a shaded bottom/right edge and small mechanical tells (rivets, seams,
 * vents, hazard stripes). Every function paints into a canvas the caller
 * sized; nothing here touches the DOM, so it is cheap to bake once at load.
 */

const INK = "#090b0f";
const WHITE = "#ffffff";

type Ctx = CanvasRenderingContext2D;

function parseHex(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Blend two #rrggbb colours; t = 0 keeps `a`, t = 1 gives `b`. */
export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const ch = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  return `#${ch(ar, br)}${ch(ag, bg)}${ch(ab, bb)}`;
}

/** Stable 0..1 noise per pixel so bakes never change between loads. */
function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x + 101, 374761393) ^ Math.imul(y + 211, 668265263) ^ Math.imul(seed + 7, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Pixel pen; with `flash` every surface turns white and the ink stays. */
function pen(ctx: Ctx, flash = false) {
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = flash && color !== INK ? WHITE : color;
    ctx.fillRect(x, y, w, h);
  };
  const dot = (x: number, y: number, color: string) => rect(x, y, 1, 1, color);
  /** A block with `cut` pixels chamfered off every corner. */
  const chamfer = (x: number, y: number, w: number, h: number, color: string, cut = 1) => {
    for (let i = 0; i <= cut; i++) rect(x + cut - i, y + i, w - 2 * (cut - i), h - 2 * i, color);
  };
  return { rect, dot, chamfer };
}

/** Diagonal yellow/black hazard paint along a strip. */
function hazard(ctx: Ctx, x: number, y: number, w: number, h: number, phase = 0): void {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      ctx.fillStyle = ((xx + yy + phase) >> 1) % 2 === 0 ? "#ca8a04" : "#1c1917";
      ctx.fillRect(xx, yy, 1, 1);
    }
  }
}

// ------------------------------------------------------------ walls ---

const BRICK_TONES = ["#b4482e", "#a63f27", "#bf5233", "#9c3a25", "#b04a2c"];

/**
 * A 16px brick course tile in running bond: four 3px courses over 1px
 * mortar, bricks 7px with a lit top row and a shaded underside. Tiles
 * seamlessly both ways. `damaged` adds a crack, chips and soot.
 */
export function drawBrickTile(ctx: Ctx, damaged: boolean): void {
  const { rect, dot } = pen(ctx);
  rect(0, 0, 16, 16, "#2b1712");
  for (let row = 0; row < 4; row++) {
    const y = row * 4;
    const off = row % 2 === 1 ? 4 : 0;
    // Mortar line along the top of the course, a hair lighter than the joints.
    rect(0, y, 16, 1, "#341c16");
    for (let k = 0; k < 2; k++) {
      const x0 = off + k * 8;
      const tone = BRICK_TONES[(row * 3 + k * 2 + (damaged ? 1 : 0)) % BRICK_TONES.length];
      for (const shift of [0, -16]) {
        const bx = x0 + 1 + shift;
        rect(bx, y + 1, 7, 3, tone);
        rect(bx, y + 1, 7, 1, mixHex(tone, "#f8b08a", 0.35));
        rect(bx, y + 3, 7, 1, mixHex(tone, INK, 0.32));
        dot(bx, y + 2, mixHex(tone, "#f8b08a", 0.18));
        dot(bx + 6, y + 2, mixHex(tone, INK, 0.2));
        // One fleck of grit per brick.
        const fx = bx + 1 + Math.floor(hash(row, k, 3) * 5);
        dot(fx, y + 2, hash(row, k, 9) > 0.5 ? mixHex(tone, "#f8b08a", 0.28) : mixHex(tone, INK, 0.35));
      }
    }
  }

  if (!damaged) return;

  const CRACK = "#120b09";
  const HOLE = "#1a0d0a";
  // A jagged crack running corner to corner, with a branch.
  const crack: Array<[number, number]> = [
    [3, 1], [4, 2], [4, 3], [5, 4], [6, 5], [6, 6], [7, 7], [8, 8], [8, 9], [9, 10],
    [10, 11], [10, 12], [11, 13], [12, 14], [9, 6], [10, 5], [11, 5], [12, 4], [6, 10], [5, 11],
  ];
  for (const [x, y] of crack) dot(x, y, CRACK);
  // A punched-in chip: dark hole, lit lower lip, rubble.
  rect(10, 6, 3, 2, HOLE);
  rect(10, 8, 3, 1, "#7c2d1e");
  dot(11, 6, CRACK);
  dot(13, 8, "#d97757");
  rect(2, 9, 2, 2, HOLE);
  dot(2, 11, "#7c2d1e");
  dot(4, 9, "#d97757");
  // Soot bloom around the crack.
  ctx.fillStyle = "rgba(10, 6, 5, 0.32)";
  ctx.fillRect(4, 4, 7, 7);
  ctx.fillRect(6, 2, 3, 11);
}

/**
 * A 16px riveted armour plate with a diamond tread pattern. The right and
 * bottom seams are dark, the top and left edges lit, so a run of tiles
 * reads as a bolted grid of plates.
 */
export function drawSteelTile(ctx: Ctx): void {
  const { rect, dot } = pen(ctx);
  rect(0, 0, 16, 16, "#3b4452");
  rect(0, 0, 15, 1, "#8b99ab");
  rect(0, 1, 1, 14, "#6b7a8c");
  rect(1, 1, 14, 1, "#4f5a69");
  rect(0, 15, 16, 1, "#141920");
  rect(15, 0, 1, 16, "#141920");
  rect(1, 14, 14, 1, "#283039");
  rect(14, 1, 1, 13, "#2e3641");

  // Diamond tread: short raised bars alternating direction.
  for (let y = 4; y < 12; y += 3) {
    for (let x = 4; x < 12; x += 3) {
      if (((x + y) / 3) % 2 === 0) {
        dot(x + 1, y, "#6f7c8d");
        dot(x, y + 1, "#283039");
      } else {
        dot(x, y, "#6f7c8d");
        dot(x + 1, y + 1, "#283039");
      }
    }
  }

  // Corner rivets.
  for (const [rx, ry] of [[2, 2], [12, 2], [2, 12], [12, 12]] as const) {
    dot(rx, ry, "#b4c0ce");
    dot(rx + 1, ry, "#6b7889");
    dot(rx, ry + 1, "#6b7889");
    dot(rx + 1, ry + 1, "#1c222b");
  }
}

// --------------------------------------------------------------- HQ ---

/**
 * The 32px command bunker: a square keep with a bastion tower on each
 * corner, a vent on the north wall, a blast door on the south wall and a
 * hazard-ringed yard where the faction core and radar sit. Faction colour
 * is added at draw time (tower beacons, core) so one bake serves all four.
 * `flash` gives the white hit silhouette.
 */
export function drawHqBunker(ctx: Ctx, flash = false): void {
  const { rect, dot, chamfer } = pen(ctx, flash);
  const WALL = "#4b5563";
  const WALL_LIT = "#8b99ab";
  const WALL_SOFT = "#6b7889";
  const WALL_SHADE = "#2f3742";
  const YARD = "#1c232d";

  // Silhouette: keep plus four towers.
  chamfer(2, 2, 28, 28, INK);
  for (const [tx, ty] of [[0, 0], [23, 0], [0, 23], [23, 23]] as const) chamfer(tx, ty, 9, 9, INK, 2);

  // Keep walls.
  rect(3, 3, 26, 26, WALL);
  rect(4, 3, 24, 1, WALL_LIT);
  rect(3, 4, 1, 24, WALL_SOFT);
  rect(4, 28, 24, 1, WALL_SHADE);
  rect(28, 4, 1, 24, WALL_SHADE);

  // Yard: inked inner edge, a hazard-painted apron, the core's inked well.
  rect(8, 8, 16, 16, INK);
  rect(9, 9, 14, 14, YARD);
  rect(8, 24, 16, 1, WALL_LIT);
  rect(24, 8, 1, 17, WALL_SOFT);
  if (!flash) {
    hazard(ctx, 9, 9, 14, 2);
    hazard(ctx, 9, 21, 14, 2, 1);
    hazard(ctx, 9, 11, 2, 10);
    hazard(ctx, 21, 11, 2, 10, 1);
    // The walls' shadow across the apron's top/left.
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillRect(9, 9, 14, 1);
    ctx.fillRect(9, 10, 1, 13);
  }
  rect(11, 11, 10, 10, INK);
  rect(12, 12, 8, 8, "#111821");

  // North wall: intake vent grille.
  rect(12, 4, 8, 3, INK);
  for (let x = 13; x < 19; x += 2) rect(x, 5, 1, 1, "#3b4452");
  // South wall: blast door with hazard edge.
  rect(12, 25, 8, 4, INK);
  rect(13, 25, 6, 3, "#5d6a7b");
  rect(16, 25, 1, 3, INK);
  if (!flash) hazard(ctx, 13, 28, 6, 1);
  // Plate seams across the side walls.
  rect(4, 15, 4, 1, WALL_SHADE);
  rect(4, 16, 4, 1, WALL_SOFT);
  rect(24, 15, 4, 1, WALL_SHADE);
  rect(24, 16, 4, 1, WALL_SOFT);
  // East/west walls: firing slits.
  rect(4, 13, 2, 1, INK);
  rect(4, 18, 2, 1, INK);
  rect(26, 13, 2, 1, INK);
  rect(26, 18, 2, 1, INK);
  // Wall rivets.
  for (const x of [10, 22]) {
    dot(x, 5, WALL_LIT);
    dot(x, 26, WALL_SOFT);
  }
  for (const y of [10, 22]) {
    dot(5, y, WALL_LIT);
    dot(26, y, WALL_SOFT);
  }

  // Bastion towers: domed tops with a beacon socket in the middle.
  for (const [tx, ty] of [[0, 0], [23, 0], [0, 23], [23, 23]] as const) {
    chamfer(tx + 1, ty + 1, 7, 7, "#55616f", 1);
    rect(tx + 2, ty + 1, 5, 1, WALL_LIT);
    rect(tx + 1, ty + 2, 1, 5, WALL_SOFT);
    rect(tx + 2, ty + 7, 5, 1, WALL_SHADE);
    rect(tx + 7, ty + 2, 1, 5, WALL_SHADE);
    rect(tx + 3, ty + 3, 3, 3, INK);
  }
}

// ---------------------------------------------------------- turrets ---

/**
 * The 16px defence emplacement under the rotating head: an octagonal
 * concrete pad with a turret race ring, four bolts and hazard chevrons on
 * the corners. `flash` gives the white hit silhouette.
 */
export function drawTurretBase(ctx: Ctx, flash = false): void {
  const { rect, dot, chamfer } = pen(ctx, flash);
  chamfer(1, 1, 14, 14, INK, 3);
  chamfer(2, 2, 12, 12, "#424b58", 3);
  rect(5, 2, 6, 1, "#7a8798");
  rect(2, 5, 1, 6, "#5d6a7b");
  rect(5, 13, 6, 1, "#262d37");
  rect(13, 5, 1, 6, "#262d37");
  if (!flash) {
    for (const [x, y, dx, dy] of [[4, 3, 1, 1], [11, 3, -1, 1], [4, 12, 1, -1], [11, 12, -1, -1]] as const) {
      dot(x, y, "#ca8a04");
      dot(x - dx, y + dy, "#ca8a04");
    }
  }
  // Turret race ring.
  chamfer(4, 4, 8, 8, INK, 2);
  chamfer(5, 5, 6, 6, "#262d37", 1);
  for (const [x, y] of [[7, 2], [2, 7], [13, 8], [8, 13]] as const) dot(x, y, "#a8b4c4");
}

/**
 * The rotating twin-cannon head, facing +x around the 16px canvas centre:
 * an armoured faction-coloured housing with a sensor eye, a counterweight
 * at the back and two barrels with bright muzzles.
 */
export function drawTurretHead(
  ctx: Ctx,
  colors: { color: string; dark: string; light: string },
  flash: boolean,
): void {
  const { rect, dot, chamfer } = pen(ctx, flash);
  // Barrels.
  rect(10, 5, 6, 6, INK);
  rect(10, 6, 5, 1, colors.light);
  rect(10, 9, 5, 1, colors.light);
  rect(10, 7, 5, 1, mixHex(colors.color, INK, 0.45));
  rect(10, 10, 5, 1, mixHex(colors.color, INK, 0.45));
  rect(10, 8, 6, 1, INK);
  dot(15, 6, mixHex(colors.light, WHITE, 0.6));
  dot(15, 9, mixHex(colors.light, WHITE, 0.6));
  rect(12, 5, 1, 6, INK);
  // Counterweight.
  rect(3, 6, 3, 4, INK);
  rect(4, 7, 1, 2, colors.dark);
  // Housing.
  chamfer(4, 4, 8, 8, INK, 2);
  chamfer(5, 5, 6, 6, colors.color, 1);
  rect(6, 5, 4, 1, colors.light);
  rect(5, 6, 1, 4, mixHex(colors.color, colors.light, 0.45));
  rect(6, 10, 4, 1, colors.dark);
  rect(10, 6, 1, 4, mixHex(colors.color, colors.dark, 0.5));
  // Sensor eye and a hatch.
  dot(9, 7, INK);
  dot(9, 8, flash ? WHITE : "#fef08a");
  dot(6, 8, colors.dark);
}

/**
 * A 20px artillery pit seen from above: a ring of sandbags with lit tops
 * and shaded flanks, a dark gun pit, ready-rack shells and corner stakes.
 */
export function drawArtilleryBase(ctx: Ctx, flash = false): void {
  const { rect, dot } = pen(ctx, flash);
  const size = 20;
  const c = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.hypot(dx, dy);
      if (d > 9.6) continue;
      if (d > 8.7) {
        dot(x, y, INK);
      } else if (d > 6.2) {
        // Sandbags: alternating bags, lit towards the top-left.
        const ang = Math.atan2(dy, dx);
        const bag = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 14) % 2;
        const lean = dx + dy;
        const base = bag ? "#a8926a" : "#9a845d";
        const color = d > 8.0 ? (lean < 0 ? "#8a7550" : "#5f4f33") : lean < -2 ? "#c9b48a" : lean > 3 ? "#7a6644" : base;
        dot(x, y, color);
      } else if (d > 5.4) {
        dot(x, y, INK);
      } else {
        // Gun pit floor: packed dark earth, a little lighter at the far wall.
        dot(x, y, dy > 2 ? "#2b2620" : "#3a332a");
      }
    }
  }
  if (!flash) {
    // Bag seams.
    for (const [x, y] of [[4, 4], [15, 4], [4, 15], [15, 15], [10, 2], [2, 10], [17, 10], [10, 17]] as const) {
      dot(x, y, "#5f4f33");
    }
    // Ready rack: three shells along the back wall.
    for (const x of [7, 9, 11]) {
      rect(x, 14, 1, 2, "#b45309");
      dot(x, 13, "#fbbf24");
    }
    // Hazard stakes at the pit mouth.
    dot(13, 6, "#ca8a04");
    dot(6, 6, "#ca8a04");
  }
}

/**
 * The rotating howitzer, facing +x on a 24px canvas around its centre: a
 * faction-painted gun shield, recoil cylinders, a long tube with a fume
 * extractor and a slotted muzzle brake, and the breech block behind.
 */
export function drawArtilleryHead(
  ctx: Ctx,
  colors: { color: string; dark: string; light: string },
  flash: boolean,
): void {
  const { rect, dot, chamfer } = pen(ctx, flash);
  const tube = "#8c96a3";
  const tubeDark = "#4b5563";
  // Long tube.
  rect(13, 10, 9, 4, INK);
  rect(13, 11, 8, 1, tube);
  rect(13, 12, 8, 1, tubeDark);
  // Fume extractor.
  rect(16, 9, 2, 6, INK);
  rect(16, 10, 2, 1, "#a8b4c4");
  rect(16, 11, 2, 2, tube);
  rect(16, 13, 2, 1, tubeDark);
  // Muzzle brake with a dark slot.
  rect(20, 9, 4, 6, INK);
  rect(20, 10, 3, 4, colors.light);
  rect(20, 13, 3, 1, mixHex(colors.light, INK, 0.4));
  rect(21, 9, 1, 6, INK);
  // Recoil cylinders alongside the tube root.
  rect(10, 8, 5, 2, INK);
  rect(10, 14, 5, 2, INK);
  rect(10, 8, 4, 1, "#a8b4c4");
  rect(10, 15, 4, 1, tubeDark);
  // Breech block and trail behind the shield.
  rect(3, 10, 5, 4, INK);
  rect(4, 11, 3, 2, tubeDark);
  dot(4, 11, "#a8b4c4");
  // Gun shield: chamfered faction plate with a lit edge and a sight slit.
  chamfer(6, 5, 7, 14, INK, 2);
  chamfer(7, 6, 5, 12, colors.color, 1);
  rect(8, 6, 3, 1, colors.light);
  rect(7, 8, 1, 8, mixHex(colors.color, colors.light, 0.45));
  rect(8, 17, 3, 1, colors.dark);
  rect(11, 8, 1, 8, mixHex(colors.color, colors.dark, 0.5));
  dot(10, 9, INK);
  dot(10, 14, INK);
  dot(9, 12, flash ? WHITE : "#fef08a");
}

// ------------------------------------------------------------ props ---

/**
 * A 12px fuel drum seen from the top: inked rim, lit and shaded flanks, a
 * lid ring, a bung cap and a yellow flame warning in the middle.
 */
export function drawFuelBarrel(ctx: Ctx): void {
  const { dot } = pen(ctx);
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const dx = x + 0.5 - 6;
      const dy = y + 0.5 - 6;
      const d = Math.hypot(dx, dy);
      if (d > 5.6) continue;
      if (d > 4.6) {
        dot(x, y, INK);
        continue;
      }
      const lean = dx + dy;
      let color = lean < -3 ? "#f87171" : lean < -1 ? "#ef4444" : lean > 3 ? "#7f1d1d" : "#c62828";
      if (d > 2.6 && d <= 3.5) color = lean < 0 ? "#991b1b" : "#6b1414";
      dot(x, y, color);
    }
  }
  // Bung cap and vent.
  dot(3, 4, "#d4d4d8");
  dot(4, 3, "#a1a1aa");
  dot(8, 8, "#52525b");
  // Flame warning.
  dot(5, 5, "#facc15");
  dot(6, 5, "#facc15");
  dot(5, 6, "#facc15");
  dot(6, 6, "#ca8a04");
  dot(6, 4, "#fde047");
}

/**
 * The 48px POI capture pad: a concrete slab in four panels with lit and
 * shaded edges, a hazard-striped border, a painted capture ring with ticks
 * and a lamp in the middle. Owner colour is tinted over it at draw time.
 */
export function drawPoiPad(ctx: Ctx): void {
  const { rect, dot, chamfer } = pen(ctx);
  chamfer(0, 0, 48, 48, INK, 1);
  rect(1, 1, 46, 46, "#2a313c");
  rect(2, 1, 44, 1, "#4a5463");
  rect(1, 2, 1, 44, "#3e4756");
  rect(2, 46, 44, 1, "#1a1f27");
  rect(46, 2, 1, 44, "#1a1f27");

  // Slab texture and panel seams.
  for (let y = 2; y < 46; y++) {
    for (let x = 2; x < 46; x++) {
      const n = hash(x, y, 41);
      if (n > 0.93) dot(x, y, "#323a46");
      else if (n < 0.05) dot(x, y, "#232933");
    }
  }
  for (const s of [16, 32]) {
    rect(s, 2, 1, 44, "#1c222b");
    rect(s + 1, 2, 1, 44, "#343d4a");
    rect(2, s, 44, 1, "#1c222b");
    rect(2, s + 1, 44, 1, "#343d4a");
  }

  // Hazard border inside the rim.
  hazard(ctx, 3, 3, 42, 2);
  hazard(ctx, 3, 43, 42, 2);
  hazard(ctx, 3, 5, 2, 38);
  hazard(ctx, 43, 5, 2, 38);
  rect(5, 5, 38, 1, "#1c222b");
  rect(5, 5, 1, 38, "#1c222b");

  // Painted capture ring with four ticks.
  for (let y = 6; y < 42; y++) {
    for (let x = 6; x < 42; x++) {
      const dx = x + 0.5 - 24;
      const dy = y + 0.5 - 24;
      const d = Math.hypot(dx, dy);
      if (d > 12.2 && d <= 14.2) dot(x, y, dx + dy < -4 ? "#8592a3" : dx + dy > 4 ? "#4b5563" : "#64748b");
      else if (d > 14.2 && d <= 15) dot(x, y, "#1c222b");
      else if (d <= 12.2 && d > 11.4) dot(x, y, "#20262f");
    }
  }
  for (const [x, y, w, h] of [[23, 7, 2, 4], [23, 37, 2, 4], [7, 23, 4, 2], [37, 23, 4, 2]] as const) {
    rect(x, y, w, h, "#94a3b8");
  }

  // Centre lamp housing.
  rect(20, 20, 8, 8, INK);
  rect(21, 21, 6, 6, "#334155");
  rect(21, 21, 6, 1, "#64748b");
  rect(22, 22, 4, 4, "#92400e");
  rect(22, 22, 3, 3, "#f59e0b");
  dot(22, 22, "#fde68a");
}

/** Canvas painter shortcuts for the atlas builder. */
export function paintCanvas(size: number, draw: (ctx: Ctx) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  return c;
}
