/**
 * Battle text provider: every string the engine pushes into floating texts
 * and banners lives here, once per locale. The simulation stays pure — the
 * strings never feed back into engine state — but the player sees the fight
 * in their own language. Polish is the original tongue of the game; English
 * mirrors it key for key.
 */

import { EVOLUTION_SPECS } from './evolution.ts';
import { WEATHER_SPECS } from './weather.ts';
import { FACTION_META, TANK_CLASSES, type EvolutionId, type Faction, type TankClassId, type UpgradeKey, type WeatherType } from './types.ts';

export type BattleLocale = 'pl' | 'en';

/** District names per locale, indexed like `DISTRICTS` in maps.ts. */
export const DISTRICT_NAMES: Record<BattleLocale, string[]> = {
  pl: ['Metropolia Portowa', 'Strefa Przemysłowa', 'Cytadela Centrum'],
  en: ['Port Metropolis', 'Industrial Zone', 'Central Citadel'],
};

export interface BattleTexts {
  /** Opening banner when a run starts: district · faction count · class. */
  startBanner(sectorIndex: number, tankClass: TankClassId): string;
  /** Banner when the player evolves inside the HQ dock. */
  evolveBanner(evolutionId: EvolutionId): string;
  /** Banner when the weather flips mid-sector. */
  weatherBanner(type: WeatherType): string;
  /** Floating text when the weather flips: "WEATHER: X". */
  weatherText(type: WeatherType): string;
  /** Banner when a faction HQ shield drops or comes back. */
  shieldDownBanner(faction: Faction): string;
  shieldRestoredBanner(faction: Faction): string;
  /** Floating text for a permanent upgrade purchase, level and all. */
  upgradeText(key: UpgradeKey, level: number): string;
  /** Floating text for an in-base class swap: "CLASS: X". */
  classSwapText(tankClass: TankClassId): string;
  /** Floating text for an evolution pick: "EVOLVED: CODENAME!". */
  evolutionText(codename: string): string;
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
  evolveBanner(evolutionId) {
    return `EWOLUCJA CZOŁGU · ${EVOLUTION_SPECS[evolutionId].name.toUpperCase()}`;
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
  upgradeText(key, level) {
    switch (key) {
      case 'armor':
        return `PANCERZ LV${level} (+2 HP)`;
      case 'cannon':
        return `DZIAŁO LV${level}`;
      case 'engine':
        return `SILNIK LV${level}`;
      case 'radar':
        return `RADAR LV${level}`;
      case 'shieldGen':
        return `TARCZA LV${level} (+1)`;
      case 'dash':
        return `DOPALACZ LV${level}`;
      case 'ammo':
        if (level >= 3) return 'AMUNICJA LV3 (PRZEBICIE STALI)';
        if (level === 2) return 'AMUNICJA LV2 (ODŁAMKI HE)';
        return 'AMUNICJA LV1 (CEGŁA)';
    }
  },
  evolutionText(codename) {
    return `EWOLUCJA: ${codename}!`;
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
};

const en: BattleTexts = {
  startBanner(sectorIndex, tankClass) {
    return `${DISTRICT_NAMES.en[sectorIndex]?.toUpperCase() ?? 'CITY'} · 4 FACTIONS · ${EN_CLASS_NAMES[tankClass]}`;
  },
  evolveBanner(evolutionId) {
    return `TANK EVOLVED · ${EVOLUTION_SPECS[evolutionId].codename}`;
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
  upgradeText(key, level) {
    switch (key) {
      case 'armor':
        return `ARMOR LV${level} (+2 HP)`;
      case 'cannon':
        return `CANNON LV${level}`;
      case 'engine':
        return `ENGINE LV${level}`;
      case 'radar':
        return `RADAR LV${level}`;
      case 'shieldGen':
        return `SHIELD LV${level} (+1)`;
      case 'dash':
        return `BOOST LV${level}`;
      case 'ammo':
        if (level >= 3) return 'AMMO LV3 (STEEL PENETRATOR)';
        if (level === 2) return 'AMMO LV2 (HE FRAGMENTS)';
        return 'AMMO LV1 (BRICK BREAKER)';
    }
  },
  evolutionText(codename) {
    return `EVOLVED: ${codename}!`;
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
};

export const BATTLE_TEXTS: Record<BattleLocale, BattleTexts> = { pl, en };