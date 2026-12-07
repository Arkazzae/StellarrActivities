/**
 * Battle text provider: every string the engine pushes into floating texts
 * and banners lives here, once per locale. The simulation stays pure — the
 * strings never feed back into engine state — but the player sees the fight
 * in their own language. Polish is the original tongue of the game; English
 * mirrors it key for key.
 */

import type { FrameId, PartId } from './parts.ts';
import { WEATHER_SPECS } from './weather.ts';
import { FACTION_META, TANK_CLASSES, type Faction, type TankClassId, type WeatherType } from './types.ts';

export type BattleLocale = 'pl' | 'en';

/** District names per locale, indexed like `DISTRICTS` in maps.ts. */
export const DISTRICT_NAMES: Record<BattleLocale, string[]> = {
  pl: ['Metropolia Portowa', 'Strefa Przemysłowa', 'Cytadela Centrum'],
  en: ['Port Metropolis', 'Industrial Zone', 'Central Citadel'],
};

/** Part names per locale: the dock lists them and the floating texts shout them. */
export const PART_NAMES: Record<BattleLocale, Record<PartId, string>> = {
  pl: {
    gun_57: '57 mm',
    gun_40: '40 mm szybkostrzelne',
    gun_60_rail: '60 mm szynowe',
    gun_105: '105 mm haubica',
    gun_90: '90 mm długie',
    gun_twin37: '2×37 mm',
    gun_mortar120: '120 mm moździerz',
    ammo_ap: 'Przeciwpancerna',
    ammo_he: 'Odłamkowa HE',
    ammo_tungsten: 'Rdzeń wolframowy',
    ammo_tracer: 'Smugowa',
    ammo_thermite: 'Termitowa',
    armor_factory: 'Pancerz fabryczny',
    armor_mesh: 'Siatka',
    armor_plates: 'Płyty stalowe',
    armor_era: 'Kostki reaktywne',
    armor_composite: 'Kompozyt',
    drive_diesel: 'Diesel 400 KM',
    drive_turbodiesel: 'Turbodiesel 550 KM',
    drive_turbine: 'Turbina 560 KM',
    elec_radar: 'Radar dookólny',
    elec_shield: 'Generator tarczy',
    elec_injector: 'Wtrysk dopalacza',
    elec_repair: 'Moduł naprawczy',
    elec_jammer: 'Zagłuszacz',
    elec_link: 'Łącze dowodzenia',
  },
  en: {
    gun_57: '57 mm',
    gun_40: '40 mm autocannon',
    gun_60_rail: '60 mm rail',
    gun_105: '105 mm howitzer',
    gun_90: '90 mm long',
    gun_twin37: '2×37 mm',
    gun_mortar120: '120 mm mortar',
    ammo_ap: 'Armor-piercing',
    ammo_he: 'HE fragmentation',
    ammo_tungsten: 'Tungsten core',
    ammo_tracer: 'Tracer',
    ammo_thermite: 'Thermite',
    armor_factory: 'Factory armor',
    armor_mesh: 'Mesh',
    armor_plates: 'Steel plates',
    armor_era: 'Reactive blocks',
    armor_composite: 'Composite',
    drive_diesel: 'Diesel 400 hp',
    drive_turbodiesel: 'Turbodiesel 550 hp',
    drive_turbine: 'Turbine 560 hp',
    elec_radar: 'Rotating radar',
    elec_shield: 'Shield generator',
    elec_injector: 'Boost injector',
    elec_repair: 'Repair module',
    elec_jammer: 'Jammer',
    elec_link: 'Command link',
  },
};

/** Frame names per locale. */
export const FRAME_NAMES: Record<BattleLocale, Record<FrameId, string>> = {
  pl: {
    field: 'Polowa',
    ram: 'Taran',
    node: 'Węzeł',
    shade: 'Cień',
    fortress: 'Twierdza',
    wraith: 'Upiór',
    charge: 'Szarża',
  },
  en: {
    field: 'Field',
    ram: 'Ram',
    node: 'Node',
    shade: 'Shade',
    fortress: 'Fortress',
    wraith: 'Spectre',
    charge: 'Charge',
  },
};

export interface BattleTexts {
  /** Opening banner when a run starts: district · faction count · class. */
  startBanner(sectorIndex: number, tankClass: TankClassId): string;
  /** Banner when a new frame is built in the dock. */
  frameBuiltBanner(frame: FrameId): string;
  /** Banner when a destroyed HQ hands over a frame blueprint. */
  blueprintBanner(frame: FrameId): string;
  /** Banner when the weather flips mid-sector. */
  weatherBanner(type: WeatherType): string;
  /** Floating text when the weather flips: "WEATHER: X". */
  weatherText(type: WeatherType): string;
  /** Banner when a faction HQ shield drops or comes back. */
  shieldDownBanner(faction: Faction): string;
  shieldRestoredBanner(faction: Faction): string;
  /** Banner when a rival side fields a new tech tier: "SCARLET · TECH 3 · TURBODIESEL". */
  techBanner(faction: Faction, level: number, part: PartId): string;
  /** Floating texts for dock work: buying, mounting, storing, scrapping, frames. */
  partBought(part: PartId): string;
  partMounted(part: PartId): string;
  partStored(part: PartId): string;
  partScrapped(value: number): string;
  frameSwitched(frame: FrameId): string;
  /** A wreck dropped a part, picked up into storage. */
  partFound(part: PartId): string;
  /** A wreck part with no room in storage, scrapped on the spot. */
  partFoundScrapped(value: number): string;
  /** HQ destroyed and its blueprint taken instead of the scrap. */
  hqBlueprint(frame: FrameId): string;
  /** Floating text for an in-base class swap: "CLASS: X". */
  classSwapText(tankClass: TankClassId): string;
  poiCaptured(label: string): string;
  poiLost(label: string): string;
  respawnText(seconds: number): string;

  ffaBanner: string;
  hqRepaired: string;
  radarScan: string;
  tankRebuilt: string;
  shieldPlus: string;
  hqRepairTick: string;
  turretDestroyed: string;
  shieldHint: string;
  hqDestroyed: string;
  allyBaseDestroyed: string;
  alarmAllianceShield: string;
  hqShieldDown: string;
  baseExposed: string;
  pickupOverdrive: string;
  pickupPiercer: string;
  pickupRepair: string;
  pickupShield: string;
  pickupArtillery: string;
  pickupTurbo: string;
  pickupAimOptics: string;
  pickupEnemyTracker: string;
  pickupEmp: string;
  eraBlock: string;
  newPaint: string;
  dashRam: string;
}

/** English display names for the ids the banners name-drop. */
const EN_CLASS_NAMES: Record<TankClassId, string> = {
  recon: 'RECON',
  assault: 'ASSAULT',
  heavy: 'HEAVY',
  engineer: 'ENGINEER',
};

const EN_FACTION_NAMES: Record<Faction, string> = {
  blue: 'ALLIANCE',
  red: 'SCARLET',
  green: 'SYNDICATE',
  violet: 'WRAITH',
};

const EN_WEATHER_NAMES: Record<WeatherType, string> = {
  clear: 'CLEAR SKIES',
  light_rain: 'LIGHT RAIN',
  dense_fog: 'DENSE FOG',
  storm: 'STORM',
};

const pl: BattleTexts = {
  startBanner(sectorIndex, tankClass) {
    const cls = TANK_CLASSES[tankClass];
    return `${DISTRICT_NAMES.pl[sectorIndex]?.toUpperCase() ?? 'MIASTO'} · 4 FRAKCJE · ${cls.name.toUpperCase()}`;
  },
  frameBuiltBanner(frame) {
    return `NOWA RAMA · ${FRAME_NAMES.pl[frame].toUpperCase()}`;
  },
  blueprintBanner(frame) {
    return `PLAN RAMY ZDOBYTY · ${FRAME_NAMES.pl[frame].toUpperCase()}`;
  },
  weatherBanner(type) {
    return WEATHER_SPECS[type].bannerText;
  },
  weatherText(type) {
    return `POGODA: ${WEATHER_SPECS[type].name.toUpperCase()}`;
  },
  shieldDownBanner(faction) {
    if (faction === 'blue') return 'ALARM! TARCZA BAZY SOJUSZU OPADŁA!';
    return `TARCZA ${FACTION_META[faction].name.toUpperCase()} OPADŁA · BAZA ODSŁONIĘTA!`;
  },
  shieldRestoredBanner(faction) {
    return `TARCZA ${FACTION_META[faction].name.toUpperCase()} ODNOWIONA`;
  },
  techBanner(faction, level, part) {
    return `${FACTION_META[faction].name.toUpperCase()} · TECHNOLOGIA ${level} · ${PART_NAMES.pl[part].toUpperCase()}`;
  },
  partBought(part) {
    return `KUPIONO: ${PART_NAMES.pl[part].toUpperCase()}`;
  },
  partMounted(part) {
    return `ZAMONTOWANO: ${PART_NAMES.pl[part].toUpperCase()}`;
  },
  partStored(part) {
    return `DO MAGAZYNU: ${PART_NAMES.pl[part].toUpperCase()}`;
  },
  partScrapped(value) {
    return `ROZEBRANO +${value} ZŁOMU`;
  },
  frameSwitched(frame) {
    return `RAMA: ${FRAME_NAMES.pl[frame].toUpperCase()}`;
  },
  partFound(part) {
    return `CZĘŚĆ Z WRAKU: ${PART_NAMES.pl[part].toUpperCase()}`;
  },
  partFoundScrapped(value) {
    return `MAGAZYN PEŁNY · +${value} ZŁOMU`;
  },
  hqBlueprint(frame) {
    return `HQ ZNISZCZONE · PLAN RAMY ${FRAME_NAMES.pl[frame].toUpperCase()}`;
  },
  classSwapText(tankClass) {
    return `KLASA: ${TANK_CLASSES[tankClass].name.toUpperCase()}`;
  },
  poiCaptured(label) {
    return `POI ${label} PRZEJĘTY +75 ZŁOMU`;
  },
  poiLost(label) {
    return `UTRACONO POI ${label}!`;
  },
  respawnText(seconds) {
    return `RESPAWN ${seconds.toFixed(1)}s`;
  },

  ffaBanner: 'ARENA PORTOWA · FFA · 4 FRAKCJE',
  hqRepaired: 'PEŁNA NAPRAWA HQ',
  radarScan: 'SKAN RADAROWY',
  tankRebuilt: 'CZOŁG ODBUDOWANY!',
  shieldPlus: 'TARCZA +1',
  hqRepairTick: 'NAPRAWA HQ +1',
  turretDestroyed: 'DZIAŁKO ZNISZCZONE +60',
  shieldHint: 'TARCZA · ODBIJ 3 POI TEJ BAZY!',
  hqDestroyed: 'HQ ZNISZCZONE +150 ZŁOMU',
  allyBaseDestroyed: 'BAZA SOJUSZNICZA ZNISZCZONA!',
  alarmAllianceShield: 'ALARM! TARCZA BAZY SOJUSZU OPADŁA!',
  hqShieldDown: 'TARCZA HQ ZNISZCZONA!',
  baseExposed: 'BAZA ODSŁONIĘTA!',
  pickupOverdrive: 'PODWÓJNE DZIAŁO',
  pickupPiercer: 'POCISKI P-PANC',
  pickupRepair: 'NAPRAWA +2 HP',
  pickupShield: 'POLE SIŁOWE +2',
  pickupArtillery: 'SALWA BURZĄCA',
  pickupTurbo: 'TURBO SILNIK',
  pickupAimOptics: 'LINIE STRZAŁU WROGA (18s)',
  pickupEnemyTracker: 'STRZAŁKI TAKTYCZNE (20s)',
  pickupEmp: 'IMPULS EMP',
  eraBlock: 'KOSTKI REAKTYWNE',
  newPaint: 'NOWY KAMUFLAŻ',
  dashRam: 'TARAN!',
};

const en: BattleTexts = {
  startBanner(sectorIndex, tankClass) {
    return `${DISTRICT_NAMES.en[sectorIndex]?.toUpperCase() ?? 'CITY'} · 4 FACTIONS · ${EN_CLASS_NAMES[tankClass]}`;
  },
  frameBuiltBanner(frame) {
    return `NEW FRAME · ${FRAME_NAMES.en[frame].toUpperCase()}`;
  },
  blueprintBanner(frame) {
    return `FRAME BLUEPRINT TAKEN · ${FRAME_NAMES.en[frame].toUpperCase()}`;
  },
  weatherBanner(type) {
    switch (type) {
      case 'clear':
        return 'CLEAR SKIES · FULL VISIBILITY';
      case 'light_rain':
        return 'WEATHER SHIFT · LIGHT RAIN';
      case 'dense_fog':
        return 'DENSE FOG ROLLING IN · LOW VISIBILITY';
      case 'storm':
        return 'STORM · RADAR AND FOG INTERFERENCE';
    }
  },
  weatherText(type) {
    return `WEATHER: ${EN_WEATHER_NAMES[type]}`;
  },
  shieldDownBanner(faction) {
    if (faction === 'blue') return 'ALARM! ALLIANCE BASE SHIELD DOWN!';
    return `${EN_FACTION_NAMES[faction]} SHIELD DOWN · BASE EXPOSED!`;
  },
  shieldRestoredBanner(faction) {
    return `${EN_FACTION_NAMES[faction]} SHIELD RESTORED`;
  },
  techBanner(faction, level, part) {
    return `${EN_FACTION_NAMES[faction]} · TECH ${level} · ${PART_NAMES.en[part].toUpperCase()}`;
  },
  partBought(part) {
    return `BOUGHT: ${PART_NAMES.en[part].toUpperCase()}`;
  },
  partMounted(part) {
    return `MOUNTED: ${PART_NAMES.en[part].toUpperCase()}`;
  },
  partStored(part) {
    return `STORED: ${PART_NAMES.en[part].toUpperCase()}`;
  },
  partScrapped(value) {
    return `SCRAPPED +${value} SCRAP`;
  },
  frameSwitched(frame) {
    return `FRAME: ${FRAME_NAMES.en[frame].toUpperCase()}`;
  },
  partFound(part) {
    return `WRECK PART: ${PART_NAMES.en[part].toUpperCase()}`;
  },
  partFoundScrapped(value) {
    return `STORAGE FULL · +${value} SCRAP`;
  },
  hqBlueprint(frame) {
    return `HQ DESTROYED · ${FRAME_NAMES.en[frame].toUpperCase()} BLUEPRINT`;
  },
  classSwapText(tankClass) {
    return `CLASS: ${EN_CLASS_NAMES[tankClass]}`;
  },
  poiCaptured(label) {
    return `POI ${label} CAPTURED +75 SCRAP`;
  },
  poiLost(label) {
    return `POI ${label} LOST!`;
  },
  respawnText(seconds) {
    return `RESPAWN ${seconds.toFixed(1)}s`;
  },

  ffaBanner: 'PORT ARENA · FFA · 4 FACTIONS',
  hqRepaired: 'HQ FULLY REPAIRED',
  radarScan: 'RADAR SCAN',
  tankRebuilt: 'TANK REBUILT!',
  shieldPlus: 'SHIELD +1',
  hqRepairTick: 'HQ REPAIR +1',
  turretDestroyed: 'TURRET DESTROYED +60',
  shieldHint: 'SHIELD · CAPTURE 3 POI OF THIS BASE!',
  hqDestroyed: 'HQ DESTROYED +150 SCRAP',
  allyBaseDestroyed: 'ALLIED BASE DESTROYED!',
  alarmAllianceShield: 'ALARM! ALLIANCE BASE SHIELD DOWN!',
  hqShieldDown: 'HQ SHIELD DESTROYED!',
  baseExposed: 'BASE EXPOSED!',
  pickupOverdrive: 'TWIN CANNON',
  pickupPiercer: 'PIERCING SHOTS',
  pickupRepair: 'REPAIR +2 HP',
  pickupShield: 'FORCE FIELD +2',
  pickupArtillery: 'HE BARRAGE',
  pickupTurbo: 'TURBO ENGINE',
  pickupAimOptics: 'ENEMY FIRING LINES (18s)',
  pickupEnemyTracker: 'TACTICAL ARROWS (20s)',
  pickupEmp: 'EMP BURST',
  eraBlock: 'REACTIVE BLOCKS',
  newPaint: 'NEW PAINT',
  dashRam: 'RAMMED!',
};

export const BATTLE_TEXTS: Record<BattleLocale, BattleTexts> = { pl, en };