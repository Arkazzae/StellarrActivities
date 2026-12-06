/**
 * Bilingual interface strings.
 *
 * Polish is the game's native tongue; English mirrors every key. The engine
 * carries its own battle-text provider (`game/battleText.ts`) — this table
 * covers everything the chrome says: HUD labels, the hangar, the modals, the
 * title screen and the display names of classes, evolutions, tactics and
 * paint jobs. The language follows the Stellarr locale on boot and every
 * subscriber re-renders when it changes.
 */

import { DISTRICT_NAMES, type BattleLocale } from "../game/battleText.ts";
import type {
  AiTactic,
  Difficulty,
  EvolutionId,
  Faction,
  TankBarrelId,
  TankChassisId,
  TankClassId,
  TankEmblemId,
  TankPaintId,
  UpgradeKey,
  WeatherType,
} from "../game/types.ts";

export type Lang = "pl" | "en";

let current: Lang = "pl";
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  for (const fn of listeners) fn();
}

export function subscribeLang(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function localeFromBrowser(): Lang {
  return (navigator.language || "en").toLowerCase().startsWith("pl") ? "pl" : "en";
}

/** Fill `{0}`, `{1}` … placeholders, same shape as the battle texts. */
export function fmt(template: string, ...args: Array<string | number>): string {
  return template.replace(/\{(\d+)\}/g, (whole, index) => {
    const value = args[Number(index)];
    return value === undefined ? whole : String(value);
  });
}

export interface UiStrings {
  hud: {
    scrap: string;
    score: string;
    ready: string;
    seconds: string;
    bases: string;
    tanks: string;
    sonarRadar: string;
    sonarHeal: string;
    evolutionHq: string;
    dockHq: string;
    hangarOpenTitle: string;
    hangarClosedTitle: string;
    allyTacticTitle: string;
    muteOn: string;
    muteOff: string;
    pause: string;
    pauseTitle: string;
    restart: string;
    restartTitle: string;
    respawnHeading: string;
    respawnLosses: string;
    returnToBase: string;
    upgradeTitle: string;
    max: string;
    costScrap: string;
    weatherTitle: string;
    vision: string;
    radarRange: string;
    factionTitle: string;
    interfaceLabel: string;
    hpShield: string;
    open: string;
    ko: string;
    destroyed: string;
    shieldActive: string;
    baseOpen: string;
    tactic: string;
    turrets: string;
    tanksAlive: string;
    respawn: string;
    losses: string;
    poi: string;
  };
  powerups: Record<
    "aim_optics" | "enemy_tracker" | "overdrive" | "piercer" | "artillery" | "turbo" | "emp",
    string
  >;
  upgrades: Record<UpgradeKey, { name: string; short: string }>;
  factions: Record<Faction, string>;
  tactics: Record<AiTactic, { name: string; short: string; description: string }>;
  classes: Record<TankClassId, { name: string; role: string; description: string }>;
  evolutions: Record<EvolutionId, { name: string; summary: string }>;
  weather: Record<WeatherType, { name: string; short: string }>;
  districts: string[];
  chassis: Record<TankChassisId, { name: string; bonus: string }>;
  barrels: Record<TankBarrelId, { name: string; bonus: string }>;
  emblems: Record<TankEmblemId, string>;
  paints: Record<TankPaintId, string>;
  hangar: {
    regionLabel: string;
    title: string;
    subtitle: string;
    scrap: string;
    close: string;
    evoHeading: string;
    evoCurrent: string;
    requires: string;
    active: string;
    passed: string;
    costScrap: string;
    selected: string;
    evolve: string;
    locked: string;
    tier: string;
    retrofitHeading: string;
    chassisHeading: string;
    barrelHeading: string;
    classHeading: string;
    retrofitCost: string;
    repairFull: string;
    armorFull: string;
    hull: {
      title: string;
      branch: string;
    };
    rows: {
      chassis: string;
      barrel: string;
      class: string;
      repair: string;
    };
    components: {
      title: string;
      install: string;
      installed: string;
      grade: string;
    };
    camoHeading: string;
    tacticHeading: string;
    autoAi: string;
    previewHint: string;
    previewLabel: string;
  };
  status: {
    pausedHeading: string;
    score: string;
    district: string;
    resume: string;
    restart: string;
    changeClass: string;
    clearHeading: string;
    clearSubtitle: string;
    nextSector: string;
    menu: string;
    victoryHeading: string;
    victorySubtitle: string;
    playAgain: string;
    gameOverTankHeading: string;
    gameOverTankSubtitle: string;
    gameOverAllyHeading: string;
    gameOverAllySubtitle: string;
    tryAgain: string;
    hqBases: string;
    enemies: string;
    turretKills: string;
    time: string;
    dialogLabel: string;
  };
  dock: { here: string; away: string };
  menu: {
    regionLabel: string;
    tagline: string;
    start: string;
    continueRun: string;
    difficultyGroup: string;
    difficultyStandard: string;
    difficultyVeteran: string;
    best: string;
    controlsHint: string;
    enterHint: string;
    canvasLabel: string;
    classLabel: string;
    modes: Record<"solo" | "coop" | "ffa", { name: string; desc: string }>;
    gameSetup: {
      title: string;
      weather: string;
    };
    settings: {
      title: string;
      language: string;
      langPl: string;
      langEn: string;
      sound: string;
      soundOn: string;
      soundOff: string;
      controls: string;
    };
    match: {
      title: string;
      roster: string;
      you: string;
      ready: string;
      notReady: string;
      start: string;
      startDisabled: string;
      factionPick: string;
    };
  };
  difficultyNames: Record<Difficulty, string>;
}

const PL: UiStrings = {
  menu: {
    regionLabel: "Menu Iron Bastion",
    tagline:
      "Wojna 4 frakcji o miasto 16px z mgłą wojny i dynamiczną pogodą. Ewoluuj czołg w bazie HQ i przejmuj punkty POI, aby odsłaniać wrogie twierdze.",
    start: "Rozpocznij grę",
    continueRun: "Kontynuuj · Dzielnica {0}",
    difficultyGroup: "Poziom trudności",
    difficultyStandard: "Standard",
    difficultyVeteran: "Weteran",
    best: "Rekord",
    controlsHint:
      "WASD Ruch · Mysz / Spacja Strzał · Shift Dopalacz · E Radar · B Baza / Ewolucja · T Taktyka AI",
    enterHint: "Enter lub Spacja aby zacząć",
    canvasLabel: "Pole bitwy Iron Bastion",
    classLabel: "Klasa",
    modes: {
      solo: {
        name: "Solo",
        desc: "Oryginalny run: jedna dzielnica, cztery frakcje, Twój czołg z dokiem ewolucji.",
      },
      coop: {
        name: "Co-op",
        desc: "2–4 ludzi w czołgach sojuszu contra frakcje AI. Wymaga komnaty Stellarr.",
      },
      ffa: {
        name: "PvP FFA",
        desc: "Free-for-all do 4 frakcji na arenie 48×32. Wymaga komnaty Stellarr.",
      },
    },
    gameSetup: {
      title: "Ustawienia rozgrywki",
      weather: "Pogoda",
    },
    settings: {
      title: "Ustawienia",
      language: "Język",
      langPl: "Polski",
      langEn: "English",
      sound: "Dźwięk",
      soundOn: "Włączony",
      soundOff: "Wyciszony",
      controls: "Sterowanie",
    },
    match: {
      title: "Match",
      roster: "Gracze",
      you: "ty",
      ready: "Gotowy",
      notReady: "Nie gotowy",
      start: "Rozpocznij match",
      startDisabled: "Czekaj na gotowych graczy (min. 2)",
      factionPick: "Frakcja",
    },
  },
  hud: {
    scrap: "Złom",
    score: "Wynik",
    ready: "GOTÓW",
    seconds: "{0}s",
    bases: "Bazy:",
    tanks: "Czołgi:",
    sonarRadar: "E Radar",
    sonarHeal: "E Napr.",
    evolutionHq: "Ewolucja HQ",
    dockHq: "Dok HQ",
    hangarOpenTitle: "Otwórz Dok Ewolucji i Modyfikacji w Bazie HQ [B]",
    hangarClosedTitle:
      "Wjedź w strefę Bazy HQ (Sojusz), aby ewoluować i modyfikować czołg [B]",
    allyTacticTitle: "Taktyka Sojuszu AI [T]: {0} — {1}",
    muteOn: "Włącz dźwięk [M]",
    muteOff: "Wycisz dźwięk [M]",
    pause: "Pauza [P / Esc]",
    pauseTitle: "Pauza",
    restart: "Restart [R]",
    restartTitle: "Restartuj dzielnicę",
    respawnHeading: "ODBUDOWA CZOŁGU W BAZIE HQ · {0}s",
    respawnLosses: "Zniszczenia: {0} · Kolejny respawn: {1}s",
    returnToBase: "WRÓĆ DO BAZY HQ [B], ABY EWOLUOWAĆ",
    upgradeTitle: "{0} [{1}] ({2}) — {3}",
    max: "MAKS",
    costScrap: "Koszt: {0} złomu",
    weatherTitle: "Pogoda: {0} · Widoczność (Fog of War): {1}% · Zasięg radaru: {2}%",
    vision: "WZR",
    radarRange: "RAD",
    factionTitle: "Status czterech frakcji i ich 3 punktów POI",
    interfaceLabel: "Interfejs gry",
    hpShield: "Pancerz {0} z {1}",
    open: "OTW",
    ko: "KO",
    destroyed: "ZNISZCZONA",
    shieldActive: "TARCZA AKTYWNA",
    baseOpen: "BAZA OTWARTA!",
    tactic: "Taktyka",
    turrets: "Działka",
    tanksAlive: "Czołgi",
    respawn: "Respawn",
    losses: "Straty",
    poi: "POI",
  },
  powerups: {
    aim_optics: "Linie",
    enemy_tracker: "Strzałki",
    overdrive: "Podwójne",
    piercer: "P-Panc",
    artillery: "Salwa HE",
    turbo: "Turbo",
    emp: "EMP",
  },
  upgrades: {
    cannon: { name: "Działo", short: "+DMG / Szybkostrzelność / Podwójna lufa" },
    armor: { name: "Pancerz", short: "+2 Maks. HP i naprawa" },
    engine: { name: "Silnik", short: "+Prędkość i szybszy Dash" },
    radar: { name: "Radar", short: "+Wzrok / Szybki skan / Przejmowanie POI" },
    shieldGen: { name: "Tarcza", short: "Regenerująca się tarcza energetyczna" },
    dash: { name: "Dopalacz", short: "Szybszy Dopalacz, krótszy cooldown" },
    ammo: { name: "Amunicja", short: "Lv1 Cegła · Lv2 Odłamki HE · Lv3 Przebicie Stali" },
  },
  factions: { blue: "Sojusz", red: "Szkarłatni", green: "Syndykat", violet: "Widmo" },
  tactics: {
    blitz: {
      name: "Szturm",
      short: "SZT",
      description: "Zmasowany atak na najbliższy punkt POI lub odsłoniętą bazę.",
    },
    flank: {
      name: "Oskrzydlenie",
      short: "OSK",
      description: "Zwiadowcy i Awangarda okrążają wroga z flanek.",
    },
    fortify: {
      name: "Obrona",
      short: "OBR",
      description: "Wycofanie do obrony własnych 3 punktów POI i bazy HQ.",
    },
    siege: {
      name: "Oblężenie",
      short: "OBL",
      description: "Ostrzał dystansowy artylerią i ciężkimi czołgami na cele HQ.",
    },
  },
  classes: {
    recon: {
      name: "Zwiadowca",
      role: "Szybki zwiad",
      description: "Najdalszy zasięg wzroku, szybki radar i zwinność.",
    },
    assault: {
      name: "Szturmowiec",
      role: "Czołg liniowy",
      description: "Zbalansowany pancerz i celne działo liniowe.",
    },
    heavy: {
      name: "Pancernik",
      role: "Ciężki pancerz",
      description: "Wysoki pancerz i pociski kruszące cegłę 1 strzałem.",
    },
    engineer: {
      name: "Inżynier",
      role: "Obrona i naprawa",
      description: "Szybciej przejmuje POI i naprawia sojuszników radarem.",
    },
  },
  evolutions: {
    mk1_base: {
      name: "Mk I · Kadłub Bazowy",
      summary: "Standardowy pancerz polowy. Zbieraj złom i wróć do bazy HQ, aby ewoluować.",
    },
    t2_stryker: {
      name: "Mk II · Łowca Stryker",
      summary: "+18% prędkości, szybszy Dash i działo dalekiego zasięgu.",
    },
    t2_siege: {
      name: "Mk II · Niszczyciel",
      summary: "+2 Maks. HP, +1 DMG, niszczy cegły 1 strzałem i pociski HE.",
    },
    t2_aegis: {
      name: "Mk II · Bastion Aegis",
      summary: "+3 Maks. HP, +1 regenerująca się tarcza i aura naprawy sojuszników.",
    },
    t3_phantom: {
      name: "Mk III · Widmo-Rail",
      summary: "Podwójne działo Rail, przebija stal i czołgi, maksymalna mobilność.",
    },
    t3_colossus: {
      name: "Mk III · Tytan Oblężniczy",
      summary: "+5 Maks. HP, +2 DMG, potężne pociski HE (24px) kruszące stal.",
    },
    t3_command: {
      name: "Mk III · Dowódca Polowy",
      summary: "Podwójne działo, +2 regenerujące tarcze, aura naprawy i +50% przejmowania POI.",
    },
  },
  weather: {
    clear: { name: "Bezchmurnie", short: "Czysto" },
    light_rain: { name: "Lekki deszcz", short: "Deszcz" },
    dense_fog: { name: "Gęsta mgła", short: "Mgła" },
    storm: { name: "Burza", short: "Burza" },
  },
  districts: DISTRICT_NAMES.pl,
  chassis: {
    standard: { name: "Standard", bonus: "Zbalansowany" },
    reactive: { name: "Reaktywny", bonus: "+1 Tarcza, +1 HP" },
    lightweight: { name: "Lekki", bonus: "+8% SPD, -12% Dash" },
  },
  barrels: {
    standard: { name: "Liniowa", bonus: "Uniwersalna" },
    rail: { name: "Długa Rail", bonus: "+22% pręd. pocisku" },
    howitzer: { name: "Haubica", bonus: "Odłamki HE (14px)" },
  },
  emblems: { star: "Gwiazda", chevron: "Szewron", stripe: "Pasy", cross: "Celownik" },
  paints: {
    desert: "Pustynny",
    arctic: "Arktyczny",
    forest: "Leśny",
    crimson: "Gwardzista",
    obsidian: "Obsydian",
    cobalt: "Kobaltowy",
  },
  hangar: {
    regionLabel: "Hangar Bazy HQ — Ewolucja i Modyfikacje",
    title: "DOK EWOLUCJI HQ",
    subtitle:
      "Ewoluuj kadłub w bazie, wymieniaj uzbrojenie i wyznaczaj doktrynę bojową sojuszników AI.",
    scrap: "Złom",
    close: "Wróć do bitwy [B]",
    evoHeading: "1. Drzewo Ewolucji Czołgu (Tier 1 → Tier 2 → Tier 3)",
    evoCurrent: "Aktualnie: {0}",
    requires: "Wymaga:",
    active: "AKTYWNA",
    passed: "POMINIĘTA",
    costScrap: "{0} Złomu",
    selected: "Wybrano",
    evolve: "Ewoluuj",
    locked: "Zablokowane",
    tier: "TIER {0}",
    retrofitHeading: "2. Modyfikacje Polowe w Bazie",
    chassisHeading: "Podwozie (Przebudowa: {0} Złomu)",
    barrelHeading: "Lufa (Przebudowa: {0} Złomu)",
    classHeading: "Zmiana Klasy Czołgu ({0} Złomu)",
    retrofitCost: "{0}",
    repairFull: "Pełna Naprawa ({0}/{1}) · {2}",
    armorFull: "Pancerz Pełny ({0}/{1})",
    hull: {
      title: "Kadłub",
      branch: "Następna gałąź",
    },
    rows: {
      chassis: "Podwozie",
      barrel: "Lufa",
      class: "Klasa",
      repair: "Naprawa",
    },
    components: {
      title: "Drzewo komponentów",
      install: "Montuj LV{0}",
      installed: "ZAMONTOWANE",
      grade: "LV{0}",
    },
    camoHeading: "Kamuflaż i Emblemat (Darmowe w bazie)",
    tacticHeading: "3. Taktyka Sojuszu AI [T]",
    autoAi: "Auto AI",
    previewHint: "Porusz myszą, aby obrócić wieżę",
    previewLabel: "Podgląd 16px czołgu {0}",
  },
  status: {
    pausedHeading: "Pauza",
    score: "Wynik",
    district: "Dzielnica",
    resume: "Wznów grę",
    restart: "Restart",
    changeClass: "Zmień klasę",
    clearHeading: "Dzielnica zdobyta",
    clearSubtitle: "Wszystkie 3 wrogie bazy HQ w {0} zostały zniszczone",
    nextSector: "Następna dzielnica",
    menu: "Zmień klasę / Menu",
    victoryHeading: "Miasto zdobyte",
    victorySubtitle: "Wszystkie wrogie frakcje i ich ufortyfikowane bazy HQ zostały rozbite",
    playAgain: "Zagraj ponownie",
    gameOverTankHeading: "Czołg zniszczony",
    gameOverTankSubtitle: "Twój pancerz uległ zniszczeniu na linii frontu",
    gameOverAllyHeading: "Baza zniszczona",
    gameOverAllySubtitle: "Wroga frakcja przełamała obronę i zniszczyła bazę Sojuszu",
    tryAgain: "Spróbuj ponownie",
    hqBases: "Bazy HQ",
    enemies: "Wrogowie",
    turretKills: "Działka {0}",
    time: "Czas {0}s",
    dialogLabel: "Status rozgrywki",
  },
  dock: { here: "BAZA [B]", away: "DOK HQ" },
  difficultyNames: { standard: "Standard", veteran: "Weteran" },
};

const EN: UiStrings = {
  menu: {
    regionLabel: "Iron Bastion menu",
    tagline:
      "A four-faction war for a 16px city with fog of war and living weather. Evolve your tank at the HQ base and capture POI points to expose enemy fortresses.",
    start: "Start game",
    continueRun: "Continue · District {0}",
    difficultyGroup: "Difficulty",
    difficultyStandard: "Standard",
    difficultyVeteran: "Veteran",
    best: "Best",
    controlsHint:
      "WASD Move · Mouse / Space Fire · Shift Boost · E Radar · B Base / Evolution · T AI Tactic",
    enterHint: "Press Enter or Space to begin",
    canvasLabel: "Iron Bastion battlefield",
    classLabel: "Class",
    modes: {
      solo: {
        name: "Solo",
        desc: "The original run: one district, four factions, your tank with the evolution dock.",
      },
      coop: {
        name: "Co-op",
        desc: "Two to four humans in alliance tanks against the AI factions. Needs a Stellarr chamber.",
      },
      ffa: {
        name: "PvP FFA",
        desc: "Free-for-all of up to four factions on the 48×32 arena. Needs a Stellarr chamber.",
      },
    },
    gameSetup: {
      title: "Game setup",
      weather: "Weather",
    },
    settings: {
      title: "Settings",
      language: "Language",
      langPl: "Polski",
      langEn: "English",
      sound: "Sound",
      soundOn: "On",
      soundOff: "Muted",
      controls: "Controls",
    },
    match: {
      title: "Match",
      roster: "Players",
      you: "you",
      ready: "Ready",
      notReady: "Not ready",
      start: "Start match",
      startDisabled: "Wait for ready players (min. 2)",
      factionPick: "Faction",
    },
  },
  hud: {
    scrap: "Scrap",
    score: "Score",
    ready: "READY",
    seconds: "{0}s",
    bases: "Bases:",
    tanks: "Tanks:",
    sonarRadar: "E Radar",
    sonarHeal: "E Heal",
    evolutionHq: "HQ Evolution",
    dockHq: "HQ Dock",
    hangarOpenTitle: "Open the Evolution & Retrofit Dock at the HQ base [B]",
    hangarClosedTitle: "Drive into the HQ base zone to evolve and modify your tank [B]",
    allyTacticTitle: "Allied AI tactic [T]: {0} — {1}",
    muteOn: "Unmute [M]",
    muteOff: "Mute [M]",
    pause: "Pause [P / Esc]",
    pauseTitle: "Pause",
    restart: "Restart [R]",
    restartTitle: "Restart district",
    respawnHeading: "TANK REBUILDING AT HQ · {0}s",
    respawnLosses: "Losses: {0} · Next respawn: {1}s",
    returnToBase: "RETURN TO HQ BASE [B] TO EVOLVE",
    upgradeTitle: "{0} [{1}] ({2}) — {3}",
    max: "MAX",
    costScrap: "Cost: {0} scrap",
    weatherTitle: "Weather: {0} · Visibility (fog of war): {1}% · Radar range: {2}%",
    vision: "VIS",
    radarRange: "RAD",
    factionTitle: "Status of the four factions and their 3 POI points",
    interfaceLabel: "Game interface",
    hpShield: "Armor {0} of {1}",
    open: "OPEN",
    ko: "KO",
    destroyed: "DESTROYED",
    shieldActive: "SHIELD ACTIVE",
    baseOpen: "BASE OPEN!",
    tactic: "Tactic",
    turrets: "Turrets",
    tanksAlive: "Tanks",
    respawn: "Respawn",
    losses: "Losses",
    poi: "POI",
  },
  powerups: {
    aim_optics: "Lines",
    enemy_tracker: "Arrows",
    overdrive: "Twin",
    piercer: "Piercer",
    artillery: "HE Barrage",
    turbo: "Turbo",
    emp: "EMP",
  },
  upgrades: {
    cannon: { name: "Cannon", short: "+DMG / Fire rate / Twin barrel" },
    armor: { name: "Armor", short: "+2 Max HP and repair" },
    engine: { name: "Engine", short: "+Speed and faster dash" },
    radar: { name: "Radar", short: "+Vision / Fast scan / POI capture" },
    shieldGen: { name: "Shield", short: "Regenerating energy shield" },
    dash: { name: "Boost", short: "Faster dash, shorter cooldown" },
    ammo: { name: "Ammo", short: "Lv1 Brick · Lv2 HE Frag · Lv3 Steel Pen" },
  },
  factions: { blue: "Alliance", red: "Scarlet", green: "Syndicate", violet: "Wraith" },
  tactics: {
    blitz: {
      name: "Blitz",
      short: "BLZ",
      description: "Massed assault on the nearest POI or an exposed base.",
    },
    flank: {
      name: "Flank",
      short: "FLK",
      description: "Recons and Vanguard circle around the enemy wings.",
    },
    fortify: {
      name: "Fortify",
      short: "FTF",
      description: "Fall back to defend the 3 home POI points and the HQ.",
    },
    siege: {
      name: "Siege",
      short: "SGE",
      description: "Standoff shelling with artillery and heavy tanks on HQ targets.",
    },
  },
  classes: {
    recon: {
      name: "Recon",
      role: "Fast scouting",
      description: "Longest vision range, fast radar and agility.",
    },
    assault: {
      name: "Assault",
      role: "Line tank",
      description: "Balanced armor and a accurate line cannon.",
    },
    heavy: {
      name: "Heavy",
      role: "Heavy armor",
      description: "High armor and shells that crack brick in one shot.",
    },
    engineer: {
      name: "Engineer",
      role: "Defense and repair",
      description: "Captures POI faster and repairs allies with radar pulses.",
    },
  },
  evolutions: {
    mk1_base: {
      name: "Mk I · Base Hull",
      summary: "Standard field armor. Collect scrap and return to the HQ to evolve.",
    },
    t2_stryker: {
      name: "Mk II · Stryker Hunter",
      summary: "+18% speed, faster dash and a long-range cannon.",
    },
    t2_siege: {
      name: "Mk II · Destroyer",
      summary: "+2 Max HP, +1 DMG, cracks brick in one shot and HE shells.",
    },
    t2_aegis: {
      name: "Mk II · Aegis Bastion",
      summary: "+3 Max HP, +1 regenerating shield and an ally repair aura.",
    },
    t3_phantom: {
      name: "Mk III · Wraith-Rail",
      summary: "Twin rail cannon, pierces steel and tanks, maximum mobility.",
    },
    t3_colossus: {
      name: "Mk III · Siege Titan",
      summary: "+5 Max HP, +2 DMG, mighty HE shells (24px) that crush steel.",
    },
    t3_command: {
      name: "Mk III · Field Marshal",
      summary: "Twin cannon, +2 regenerating shields, repair aura and +50% POI capture.",
    },
  },
  weather: {
    clear: { name: "Clear", short: "Clear" },
    light_rain: { name: "Light rain", short: "Rain" },
    dense_fog: { name: "Dense fog", short: "Fog" },
    storm: { name: "Storm", short: "Storm" },
  },
  districts: DISTRICT_NAMES.en,
  chassis: {
    standard: { name: "Standard", bonus: "Balanced" },
    reactive: { name: "Reactive", bonus: "+1 Shield, +1 HP" },
    lightweight: { name: "Lightweight", bonus: "+8% SPD, -12% dash" },
  },
  barrels: {
    standard: { name: "Line", bonus: "All-round" },
    rail: { name: "Long Rail", bonus: "+22% projectile speed" },
    howitzer: { name: "Howitzer", bonus: "HE fragments (14px)" },
  },
  emblems: { star: "Star", chevron: "Chevron", stripe: "Stripes", cross: "Reticle" },
  paints: {
    desert: "Desert",
    arctic: "Arctic",
    forest: "Forest",
    crimson: "Guard",
    obsidian: "Obsidian",
    cobalt: "Cobalt",
  },
  hangar: {
    regionLabel: "HQ Base Hangar — Evolution and Modifications",
    title: "HQ EVOLUTION DOCK",
    subtitle:
      "Evolve the hull in base, swap armament and set the battle doctrine for your AI allies.",
    scrap: "Scrap",
    close: "Back to the battle [B]",
    evoHeading: "1. Tank Evolution Tree (Tier 1 → Tier 2 → Tier 3)",
    evoCurrent: "Currently: {0}",
    requires: "Requires:",
    active: "ACTIVE",
    passed: "PASSED",
    costScrap: "{0} Scrap",
    selected: "Selected",
    evolve: "Evolve",
    locked: "Locked",
    tier: "TIER {0}",
    retrofitHeading: "2. Field Modifications at Base",
    chassisHeading: "Chassis (Retrofit: {0} Scrap)",
    barrelHeading: "Barrel (Retrofit: {0} Scrap)",
    classHeading: "Tank Class Swap ({0} Scrap)",
    retrofitCost: "{0}",
    repairFull: "Full Repair ({0}/{1}) · {2}",
    armorFull: "Armor Full ({0}/{1})",
    hull: {
      title: "Hull",
      branch: "Next branch",
    },
    rows: {
      chassis: "Chassis",
      barrel: "Barrel",
      class: "Class",
      repair: "Repair",
    },
    components: {
      title: "Component tree",
      install: "Install LV{0}",
      installed: "INSTALLED",
      grade: "LV{0}",
    },
    camoHeading: "Camo and Emblem (Free at base)",
    tacticHeading: "3. Allied AI Tactic [T]",
    autoAi: "Auto AI",
    previewHint: "Move the mouse to turn the turret",
    previewLabel: "16px tank preview of {0}",
  },
  status: {
    pausedHeading: "Paused",
    score: "Score",
    district: "District",
    resume: "Resume game",
    restart: "Restart",
    changeClass: "Change class",
    clearHeading: "District captured",
    clearSubtitle: "All 3 enemy HQ bases in {0} were destroyed",
    nextSector: "Next district",
    menu: "Change class / Menu",
    victoryHeading: "City captured",
    victorySubtitle: "Every enemy faction and their fortified HQ bases were broken",
    playAgain: "Play again",
    gameOverTankHeading: "Tank destroyed",
    gameOverTankSubtitle: "Your armor was shattered on the front line",
    gameOverAllyHeading: "Base destroyed",
    gameOverAllySubtitle: "An enemy faction broke the defense and razed the Alliance base",
    tryAgain: "Try again",
    hqBases: "HQ Bases",
    enemies: "Enemies",
    turretKills: "Turrets {0}",
    time: "Time {0}s",
    dialogLabel: "Run status",
  },
  dock: { here: "BASE [B]", away: "HQ DOCK" },
  difficultyNames: { standard: "Standard", veteran: "Veteran" },
};

const TABLES: Record<Lang, UiStrings> = { pl: PL, en: EN };

/** The string bundle for the active language. */
export function T(): UiStrings {
  return TABLES[current];
}

export type { BattleLocale };
