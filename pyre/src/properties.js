import { M, materials,               } from './materials.js';
import { celsius } from './temperature.js';

export const waterLike = new Set        ([M.water, M.distilled, M.soda, M.brine]);
// The two per-material displacement vetoes Powder Toy keeps in its can_move
// table: no powder ever ploughs through a sawdust bed (SAWD), and nothing at
// all displaces gel (GEL) — grains and liquids come to rest on its surface.
export const noPowderDisplace = new Set        ([M.sawdust]);
export const noDisplace = new Set        ([M.gel]);
// Water and soda water conduct like brine (TPT WATR, CBNW, SLTW); only
// distilled water insulates.
const conductors = new Set        ([M.metal, M.heater, M.brine, M.water, M.soda, M.iron, M.rust, M.filings, M.gold, M.lamp,
  M.tungsten, M.tungstenGrit, M.platinum, M.silicon, M.pSilicon, M.nSilicon, M.nobleGas,
  M.wire, M.photocell, M.forceEmitter, M.tempSensor, M.pressureSensor, M.mercury, M.tesc,
  M.rubidium, M.liquidRubidium, M.ttan, M.inst, M.rsst, M.etrd]);
// Materials an electric pulse lights up even though they are not conductors.
// Not hydrogen: TPT's H2 (Flammable 0) takes fire only from a flame, plasma
// or lava, so a pulse through wet wiring never sets off its bubbles.
export const sparkable = new Set        ([M.nobleGas, M.gunpowder, M.thermite, M.fusePowder]);
// Instrument shells and laboratory walls (conduct 0): their housing
// temperature is a setpoint, so no reaction, beam, spark or pulse may change
// it. Only the heat/cool brush and the inspector retrim them, on purpose.
export const heatInert = Uint8Array.from(materials, m => m.conduct === 0 ? 1 : 0);
// Bare conductors: an insulated line never trades current with them, so two
// parallel buses can touch without shorting.
const bareWires = new Set        ([M.metal, M.iron, M.rust, M.filings, M.gold, M.tungsten, M.tungstenGrit,
  M.platinum, M.brine, M.water, M.soda, M.silicon]);
// Everything an insulated wire is allowed to talk to.
const insulatedPeers = new Set        ([M.wire, M.battery, M.pSilicon, M.nSilicon, M.switch, M.photocell,
  M.lamp, M.heater, M.ntc, M.ptc, M.forceEmitter, M.tempSensor, M.pressureSensor, M.pump, M.cloner, M.drain]);

// Every conductor cell asks these membership tests every tick; like the FLAME
// and AIR tables, they are material-indexed lookups, not Sets.
const CONDUCTOR = Uint8Array.from(materials, (_, k) => (conductors.has(k) ? 1 : 0));
export const SPARKABLE = Uint8Array.from(materials, (_, k) => (sparkable.has(k) ? 1 : 0));
export const WATER_LIKE = Uint8Array.from(materials, (_, k) => (waterLike.has(k) ? 1 : 0));
export const NO_DISPLACE = Uint8Array.from(materials, (_, k) => (noDisplace.has(k) ? 1 : 0));
export const NO_POWDER_DISPLACE = Uint8Array.from(materials, (_, k) => (noPowderDisplace.has(k) ? 1 : 0));
export const POROUS = Uint8Array.from(materials, (_, k) => (k === M.sponge || k === M.gel || k === M.soil ? 1 : 0));

export function conducts(k        , temperature        ) {
  // TPT's QRTZ takes a pulse only below 173.15 K.
  if (k === M.quartz) return temperature < -100;
  if (k === M.ntc) return temperature > 100;
  if (k === M.ptc) return temperature < 100;
  return CONDUCTOR[k] === 1;
}

// Does a pulse cross the boundary between two touching materials? Only the
// insulated line needs this extra veto; every other pair keeps the old rule.
export function canLink(a        , b        ) {
  if (a !== M.wire && b !== M.wire) return true;
  return !bareWires.has(a) && !bareWires.has(b) && insulatedPeers.has(a) && insulatedPeers.has(b);
}

export const capacity = Float32Array.from(materials, (_, k) => {
  if (waterLike.has(k)) return 2.4;
  // Steam is still water — it holds its heat like the liquid it came from.
  if (k === M.steam) return 2.4;
  if (k === M.metal || k === M.gold) return 0.8;
  return 1;
});

/**
 * TPT's per-element Diffusion, read off master's element files: the random
 * walk a gas takes through still air. WTRV (steam) 0.75, FOG 0.99, HYGN 3,
 * OXYG 3, CO2 1, PLSM 0.3, GAS (oil vapour) 0.75, RFRG (refrigerant gas)
 * 1.3; smoke and fire carry 0 and move on wind and buoyancy alone.
 * Nitrogen and the noble gas have no master counterpart and stay at 0;
 * Pyre's own grains (spark, neutron, antimatter) are not gases TPT diffuses.
 */
export const diffusion = Float32Array.from(materials, (_, k) => {
  switch (k) {
    case M.steam: return .75;
    case M.fog: return .99;
    case M.hydrogen: return 3;
    case M.warp: return 3;
    case M.oxygen: return 3;
    case M.co2: return 1;
    case M.plasma: return .3;
    case M.oilVapour: return .75;
    case M.gas: return .75;
    case M.vrsg: return .75;
    case M.boyl: return .18;
    case M.refrigGas: return 1.3;
    default: return 0;
  }
});

// Gleba chłonie wodę jak gąbka — tyle że mniej: to luźna próchnica, nie gąbka.
export const porous = (k        ) => POROUS[k] === 1;
export const poreLimit = (k        ) => (k === M.sponge ? 12 : k === M.soil ? 6 : 8);

                
             
                   
 

// The solid named in result is carried with a molten particle as it moves.
const glass = { at: celsius(1973), result: M.glass };
const quartz = { at: celsius(2573.15), result: M.quartz };
const iron = { at: celsius(1687), result: M.iron };
const tungsten = { at: celsius(3695), result: M.tungsten };
export const melting                                  = {
  [M.sand]: glass, [M.glass]: glass, [M.shards]: glass,
  [M.quartz]: quartz, [M.quartzDust]: quartz,
  [M.iron]: iron, [M.filings]: iron, [M.rust]: iron,
  [M.ceramic]: { at: celsius(2887.15), result: M.ceramic },
  [M.clay]: { at: celsius(1256), result: M.clay },
  [M.rock]: { at: celsius(1943.15), result: M.rock },
  // Concrete melts like the rock it is made of and sets as rock.
  [M.concrete]: { at: celsius(1943.15), result: M.rock },
  [M.gravel]: { at: celsius(983), result: M.gravel },
  // Roast the humus out of soil and what sets back is sterile gravel.
  [M.soil]: { at: celsius(983), result: M.gravel },
  [M.brick]: { at: celsius(1223), result: M.brick },
  [M.gold]: { at: celsius(1337), result: M.gold },
  [M.metal]: { at: celsius(1273), result: M.metal },
  [M.salt]: { at: celsius(1173), result: M.salt },
  [M.tungsten]: tungsten, [M.tungstenGrit]: tungsten,
  [M.silicon]: { at: celsius(3538.15), result: M.silicon },
  [M.pSilicon]: { at: celsius(1687), result: M.pSilicon },
  [M.nSilicon]: { at: celsius(1687), result: M.nSilicon },
  // TPT's INWR, NTCT and PTCT melt at 1687 K and set back into themselves.
  // TPT's CNCT (Pyre's cement powder) melts at 1123 K.
  [M.cement]: { at: celsius(1123), result: M.cement },
  [M.wire]: { at: celsius(1687), result: M.wire },
  [M.ntc]: { at: celsius(1687), result: M.ntc },
  [M.ptc]: { at: celsius(1687), result: M.ptc },
  [M.platinum]: { at: celsius(2041.15), result: M.platinum },
  // TPT LITH melts at 453.65 K. Its own rule melts it, after the ignition
  // check, so a lump in the open burns and only a sealed one melts.
  [M.lithium]: { at: celsius(453.65), result: M.lithium },
  // TPT STNE (983 K), TTAN (1941 K) and POLO (526.95 K) all melt into
  // lava; the points are written in degrees, the way the table reads them.
  // Rubidium is not here: it melts into liquid rubidium at 312 K through
  // its own rule, and the liquid freezes back at 311 K — the pair keeps
  // its hysteresis out of the melting table.
  [M.stone]: { at: 709.85, result: M.stone },
  [M.ttan]: { at: 1667.85, result: M.ttan },
  [M.polo]: { at: 253.8, result: M.polo },
};
/** Materials whose rule does the melting itself (see melting above). */
export const meltsInRule = Uint8Array.from({ length: 256 }, (_, k) => k === M.lithium ? 1 : 0);

// Laboratory constructions deliberately have no melting entry above: M.wall
// never melts at any temperature and M.grate stays solid even under lava or
// thermite heat, so the grate can filter hot brine, vapour or molten rock
// while every grain is sieved out on top of it. The gravWall shield and the
// gravPump stabiliser are laboratory hardware too: they survive plasma and
// lava alike, so a pump can hold molten gold in mid-air. The engineering
// components of Etap 6B — pressure pump, force emitter, both sensors, the
// dispenser and the drain — are the same indestructible instrument steel, and
// so are the Etap 7 actuator pair: the piston and the beam it drives.
export const fireproof = new Set          ([M.wall, M.grate, M.fanWall, M.gravWall, M.gravPump,
  M.pump, M.forceEmitter, M.tempSensor, M.pressureSensor, M.cloner, M.drain, M.piston, M.frame]);

export function meltingPoint(k          , pressure        ) {
  const point = melting[k]?.at ?? celsius(973); // Lava painted directly has no source material.
  return k === M.ceramic ? point + Math.max(0, pressure) * 10 : point;
}

// TPT's PROP_HOT_GLOW: the last 800 degrees on the way to its own melting
// point redden matter and then white it out — a glow that belongs to the
// temperature, not the material. Rock stays out: it already reads molten from
// 280 °C up, and fire, plasma and lava carry their own radiance.
const hotGlowIds           = [M.metal, M.iron, M.gold, M.platinum, M.silicon, M.glass, M.ceramic, M.concrete, M.brick, M.ttan];
export const HOT_GLOW = Uint8Array.from(materials, (_, k) => Number(hotGlowIds.includes(k)));
export const glowsHot = (k        ) => HOT_GLOW[k] === 1;

// TPT's flame family: the kinds that light their neighbours, lava only once
// it is hot enough to glow. Flammables roll from anything in the family
// within two cells (chance(Flammable + pv·10, 1000)); the table carries TPT's
// Flammable values for the materials it lists.
export const FLAME = Uint8Array.from(materials, (_, k) => k === M.fire || k === M.plasma || k === M.lava || k === M.spark ? 1 : 0);
export const LAVA_LIGHTS = 400;
const flammableIds           = [M.wood, M.oil, M.plant, M.sponge, M.gunpowder, M.dust, M.oilVapour, M.nitro, M.c4, M.acid, M.diesel, M.rubidium, M.liquidRubidium, M.gas, M.grav];
const flammableValues = [20, 20, 20, 20, 600, 10, 600, 1000, 1000, 40, 2, 1000, 1000, 600, 10];
// Uint16, not Uint8: the source's Flammable reaches 1000 for the pressure
// sensitive charges, and a byte silently wrapped gunpowder's and oil vapour's
// 600 down to 88 — the source's own numbers, now kept whole.
export const FLAMMABLE = Uint16Array.from(materials, (_, k) => {
  const at = flammableIds.indexOf(k);
  return at < 0 ? 0 : flammableValues[at];
});
const explosiveIds           = [M.gunpowder, M.dust, M.oilVapour, M.nitro, M.c4, M.rubidium, M.liquidRubidium];
export const EXPLOSIVE = Uint8Array.from(materials, (_, k) => Number(explosiveIds.includes(k)));

// TPT's acid vulnerability per material, read off the source's Hardness: the
// acid rolls the neighbour's number out of 1000 against every contact within
// radius 2, so 0 — gold, glass, quartz, the noble metals, diamond, uranium,
// the inert gases, the structural machines — never dissolves, while rust (50)
// and iron (49) fall fast and wood (16) and the ices (20) give up steadily.
// Pyre's own materials take their closest counterpart's value: filings and
// crushedCoal from iron and coal, the ray machines from ARAY, magnesium from
// LITH, ash and soil from the mineral and water families, nitrogen and the
// noble gas from the inert O2 row. The source protects CLNE and PCLN with an
// explicit whitelist; here the same immunity is the table's zero.
const acidVulnIds           = [
  M.sand, M.gravel, M.salt, M.water, M.oil, M.lava, M.rock, M.wood, M.ice, M.steam,
  M.smoke, M.fire, M.brine, M.glass, M.shards, M.metal, M.battery, M.heater, M.insulator, M.clay,
  M.paste, M.pressedPaste, M.brick, M.ceramic, M.wax, M.meltedWax, M.sawdust, M.sponge, M.gel, M.co2,
  M.dryIce, M.soda, M.snow, M.rime, M.fog, M.iron, M.rust, M.filings, M.gold, M.quartz,
  M.quartzDust, M.seed, M.plant, M.oxygen, M.liquidNitrogen, M.solidNitrogen, M.nitrogen, M.distilled, M.liquidOxygen, M.ntc,
  M.ptc, M.lamp, M.filter, M.plasma, M.tungsten, M.tungstenGrit, M.silicon, M.nSilicon, M.pSilicon, M.platinum,
  M.nobleGas, M.coal, M.crushedCoal, M.hydrogen, M.gunpowder, M.thermite, M.switch, M.wire, M.photocell,
  M.wall, M.fanWall, M.grate, M.gravWall, M.gravPump, M.pump, M.forceEmitter, M.tempSensor, M.pressureSensor,
  M.cloner, M.drain, M.piston, M.frame, M.dust, M.cement, M.concrete, M.lithium, M.magnesium, M.antiPowder,
  M.uranium, M.fusePowder, M.firework, M.spark, M.yeast, M.deadYeast, M.freezePowder, M.ash, M.soil, M.vine,
  M.oilVapour, M.tnt, M.bomb, M.gravityBomb, M.demolish, M.rayEmitter, M.rayPoint, M.particleRay, M.dupRay, M.neutron,
  M.deuterium, M.antiMatter, M.isotopeZ, M.plutonium, M.nitro, M.c4, M.mercury, M.diamond,
  M.refrigLiquid, M.refrigGas, M.diesel, M.c5, M.calmFlame,
  M.shield1, M.shield2, M.shield3, M.shield4,
  M.goo, M.vibr, M.sing,
  M.warp, M.bcln, M.fsep,
  M.vsns, M.lsns, M.dtec, M.ldtc, M.tesc,
  M.lcrv, M.acel, M.soap,
  M.dcel, M.ignt, M.rubidium, M.liquidRubidium, M.polo, M.anar, M.stone, M.ttan,
  M.gas, M.glow, M.grav, M.conv, M.stor,
  M.hswc, M.inst, M.dlay, M.iszs, M.pvod, M.rpel, M.rsss, M.rsst,
  M.wwld, M.etrd, M.virs, M.vrss, M.vrsg,
  M.prti, M.prto, M.wifi,
  M.emp, M.tron,
  M.prot,
  M.base, M.boyl,
];
const acidVulnValues = [
  1, 1, 1, 20, 5, 2, 1, 16, 20, 4,
  1, 1, 20, 0, 0, 1, 1, 0, 10, 2,
  18, 18, 1, 0, 10, 2, 29, 31, 19, 0,
  20, 20, 20, 32, 30, 49, 50, 49, 0, 0,
  0, 19, 10, 0, 0, 20, 0, 20, 0, 1,
  1, 1, 1, 0, 1, 1, 0, 0, 0, 0,
  0, 18, 18, 0, 10, 2, 1, 1, 1,
  0, 0, 0, 0, 1, 9, 1, 1, 1,
  0, 0, 1, 0, 30, 2, 2, 14, 14, 29,
  0, 19, 28, 21, 31, 31, 20, 1, 20, 10,
  1, 1, 20, 20, 20, 1, 1, 1, 1, 0,
  19, 0, 0, 0, 3, 1, 18, 0,
  21, 21, 5, 0, 1,
  1, 1, 1, 1,
  12, 0, 0,
  30, 12, 27,
  1, 1, 1, 0, 1,
  1, 1,
  19,
  1, 1, 1, 2, 0, 29, 1, 48,
  1, 2, 30, 1, 1,
  1, 1, 1, 1, 1, 1, 0, 50,
  0, 1, 20, 1, 0,
  0, 0, 2,
  3, 0,
  0,
  0, 1,
];
export const acidVuln = Uint16Array.from(materials, (_, k) => {
  const at = acidVulnIds.indexOf(k);
  return at < 0 ? 0 : acidVulnValues[at];
});
// The charges acid sets off on contact: TPT's PLEX, NITR, GUNP, RBDM and
// LRBD — the two radioactive bulks have no Pyre counterpart, the rest do.
export const ACID_TRIGGER = new Set        ([M.nitro, M.c4, M.gunpowder]);

export const FIRE_IONIZATION = celsius(2773);
// What a cell's meltProduct holds. For nearly every material it is a
// material id (the solid a melt sets into, the water a frost came from, the
// fuel of a flame, the gas plasma came from, the feed a dispenser latched,
// the filter of a drain, the target of a detector), which snapshots remap
// between builds and validate against the material table. A few kinds
// borrow the byte for something else; this table is the one place that says
// which, and snapshot loads, stamp pastes and stamp rotations all read it:
//   material  a material id (0 = none)
//   side      a port side + 1 (0 none, then up, right, down, left): pistons
//   heading   a heading 0..3 (up, right, down, left), meaningful while the
//             cell is carrying (content != 0): pipe cargo
//   tronHeading  the TRON head's heading, in the source's order 0..3 (left,
//             up, right, down), meaningful while it is a head (content != 0)
//   opaque    a counter, tally, state or flag: copied verbatim
                                                                                        
const meltProductOverrides = new Map                        ([
  [M.piston, 'side'],
  [M.pipe, 'heading'], [M.tron, 'tronHeading'],
  // The virus death clock (250 at birth) and the sleeping forms' copy of it.
  [M.virs, 'opaque'], [M.vrss, 'opaque'], [M.vrsg, 'opaque'],
  // Growing-tree direction / leaf mark, belly tally, decay count, charge
  // state machine, previous generation, ignition flag.
  [M.plant, 'opaque'], [M.sing, 'opaque'], [M.polo, 'opaque'],
  [M.lcrv, 'opaque'], [M.wwld, 'opaque'], [M.ignt, 'opaque'],
]);
export const meltProductUse                            =
  materials.map((_, k) => meltProductOverrides.get(k) ?? 'material');
// Latent heat of the water cycle, in Pyre's heat units: melting, boiling,
// and the two together for frost that skips the liquid.
export const WATER_MELT = 6;
export const WATER_BOIL = 12;
export const WATER_SUBLIME = WATER_MELT + WATER_BOIL;
// World.payLatent results that are not a surplus.
export const LATENT_IDLE = -2;
// What a fuel does once its deferred ignition comes due (World.kindle).
export const KINDLE_FLAME = 0, KINDLE_DEFLAGRATE = 1, KINDLE_HYDROGEN = 2, KINDLE_DUST_FLASH = 3;
export const LATENT_CHARGING = -1;
export const BRINE_FREEZING = celsius(252.05);

export function liquidMobility(k        , water        ) {
  switch (k) {
    case M.lava:
      return 0.25;
    case M.paste:
      return 0.18;
    case M.meltedWax:
      return 0.53;
    case M.mercury:
      // The liquid metal beads rather than pours: slower than water, far
      // faster than lava.
      return 0.7;
    case M.gel:
      return 0.1 + 0.09 * water;
    default:
      return 1;
  }
}
