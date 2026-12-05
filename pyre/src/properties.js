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
  M.wire, M.photocell, M.forceEmitter, M.tempSensor, M.pressureSensor, M.mercury]);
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
 * OXYG 3, CO2 1, PLSM 0.3, GAS (oil vapour) 0.75; smoke and fire carry 0 and
 * move on wind and buoyancy alone. Nitrogen and the noble gas have no master
 * counterpart and stay at 0; Pyre's own grains (spark, neutron, antimatter)
 * are not gases TPT diffuses.
 */
export const diffusion = Float32Array.from(materials, (_, k) => {
  switch (k) {
    case M.steam: return .75;
    case M.fog: return .99;
    case M.hydrogen: return 3;
    case M.oxygen: return 3;
    case M.co2: return 1;
    case M.plasma: return .3;
    case M.oilVapour: return .75;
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
export const fireproof = new Set          ([M.wall, M.grate, M.gravWall, M.gravPump,
  M.pump, M.forceEmitter, M.tempSensor, M.pressureSensor, M.cloner, M.drain, M.piston, M.frame]);

export function meltingPoint(k          , pressure        ) {
  const point = melting[k]?.at ?? celsius(973); // Lava painted directly has no source material.
  return k === M.ceramic ? point + Math.max(0, pressure) * 10 : point;
}

// TPT's PROP_HOT_GLOW: the last 800 degrees on the way to its own melting
// point redden matter and then white it out — a glow that belongs to the
// temperature, not the material. Rock stays out: it already reads molten from
// 280 °C up, and fire, plasma and lava carry their own radiance.
const hotGlowIds           = [M.metal, M.iron, M.gold, M.platinum, M.silicon, M.glass, M.ceramic, M.concrete, M.brick];
export const HOT_GLOW = Uint8Array.from(materials, (_, k) => Number(hotGlowIds.includes(k)));
export const glowsHot = (k        ) => HOT_GLOW[k] === 1;

// TPT's flame family: the kinds that light their neighbours, lava only once
// it is hot enough to glow. Flammables roll from anything in the family
// within two cells (chance(Flammable + pv·10, 1000)); the table carries TPT's
// Flammable values for the materials it lists.
export const FLAME = Uint8Array.from(materials, (_, k) => k === M.fire || k === M.plasma || k === M.lava || k === M.spark ? 1 : 0);
export const LAVA_LIGHTS = 400;
const flammableIds           = [M.wood, M.oil, M.plant, M.sponge, M.gunpowder, M.dust, M.oilVapour, M.nitro, M.c4];
const flammableValues = [20, 20, 20, 20, 600, 10, 600, 1000, 1000];
// Uint16, not Uint8: the source's Flammable reaches 1000 for the pressure
// sensitive charges, and a byte silently wrapped gunpowder's and oil vapour's
// 600 down to 88 — the source's own numbers, now kept whole.
export const FLAMMABLE = Uint16Array.from(materials, (_, k) => {
  const at = flammableIds.indexOf(k);
  return at < 0 ? 0 : flammableValues[at];
});
const explosiveIds           = [M.gunpowder, M.dust, M.oilVapour, M.nitro, M.c4];
export const EXPLOSIVE = Uint8Array.from(materials, (_, k) => Number(explosiveIds.includes(k)));

export const FIRE_IONIZATION = celsius(2773);
// What a cell's meltProduct holds. For nearly every material it is a
// material id (the solid a melt sets into, the water a frost came from, the
// fuel of a flame, the gas plasma came from, the feed a dispenser latched),
// which snapshots remap between builds. These keep a port side instead.
export const meltProductIsSide = new Set        ([M.piston]);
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
