/**
 * Bilingual interface strings.
 *
 * Polish is the game's native tongue; English mirrors every key. The engine
 * carries its own battle-text provider (`game/battleText.ts`) — this table
 * covers everything the chrome says: HUD labels, the hangar, the modals, the
 * title screen and the display names of classes, tactics, paint jobs and
 * what every tank part does (part and frame names live with the battle texts). The language follows the Stellarr locale on boot and every
 * subscriber re-renders when it changes.
 */

import { DISTRICT_NAMES, type BattleLocale } from "../game/battleText.ts";
import type { PartId } from "../game/parts.ts";
import type {
  AiTactic,
  Difficulty,
  EnemyArchetype,
  Faction,
  TankClassId,
  TankEmblemId,
  TankPaintId,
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
    /** Faction research level on the HQ cards. */
    tech: string;
    poi: string;
  };
  powerups: Record<
    "aim_optics" | "enemy_tracker" | "overdrive" | "piercer" | "artillery" | "turbo" | "emp",
    string
  >;
  /** What each part does, one line for the dock list. */
  parts: Record<PartId, string>;
  /** Where a wreck-only part comes from: "Scout wreck". */
  wreckOf: Record<EnemyArchetype, string>;
  factions: Record<Faction, string>;
  tactics: Record<AiTactic, { name: string; short: string; description: string }>;
  classes: Record<TankClassId, { name: string; role: string; description: string }>;
  weather: Record<WeatherType, { name: string; short: string }>;
  districts: string[];
  emblems: Record<TankEmblemId, string>;
  paints: Record<TankPaintId, string>;
  hangar: {
    regionLabel: string;
    title: string;
    subtitle: string;
    scrap: string;
    close: string;
    frameHeading: string;
    slotsHeading: string;
    storageHeading: string;
    storageFree: string;
    slots: {
      gun: string;
      ammo: string;
      armor: string;
      drive: string;
      elec: string;
    };
    socketOf: string;
    slotNotes: {
      gun: string;
      ammo: string;
      armor: string;
      drive: string;
      elec: string;
    };
    emptySocket: string;
    emptySocketFx: string;
    tonnes: string;
    mounted: string;
    inStorage: string;
    factoryFree: string;
    priceScrap: string;
    removeCurrent: string;
    actMountedNote: string;
    actWreckOnly: string;
    actWreckNote: string;
    actTooHeavy: string;
    actTooHeavyNote: string;
    actStorageFull: string;
    actStorageFullNote: string;
    actDuplicate: string;
    actDuplicateNote: string;
    actUnmount: string;
    actUnmountNote: string;
    actFromStorage: string;
    actFree: string;
    actBuy: string;
    actShortScrap: string;
    actCatalogNote: string;
    oldToStorage: string;
    oldFactory: string;
    oldEmpty: string;
    scrapIt: string;
    frameMounted: string;
    frameSwitchFree: string;
    frameBuild: string;
    frameBlueprintFrom: string;
    frameNeedsPlans: string;
    frameTooHeavy: string;
    frameInfo: string;
    frameActSwitch: string;
    frameActBuild: string;
    frameActLocked: string;
    frameLockedMk2: string;
    frameLockedMk3: string;
    frameTooHeavyNote: string;
    frameSwitchNote: string;
    frameExtraHp: string;
    frameExtraRepair: string;
    frameExtraJammer: string;
    frameExtraRam: string;
    partsMass: string;
    partsMassAfter: string;
    capacity: string;
    overBy: string;
    massLine: string;
    statArmor: string;
    statSpeed: string;
    statReload: string;
    statVision: string;
    was: string;
    previewNow: string;
    previewAfter: string;
    repairFull: string;
    repairDone: string;
    paintButton: string;
    partsButton: string;
    camoHeading: string;
    emblemHeading: string;
    camoNote: string;
    awayNote: string;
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
    difficultyElite: string;
    /** One line per level: what the AI gets on it. */
    difficultyHints: Record<Difficulty, string>;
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
      startRefused: string;
      lost: string;
      factionPick: string;
      empty: string;
      running: string;
      runningNote: string;
    };
    needsVoice: string;
  };
  net: { syncing: string; leaderless: string };
  difficultyNames: Record<Difficulty, string>;
}

const PL: UiStrings = {
  menu: {
    regionLabel: "Menu Iron Bastion",
    tagline:
      "Wojna 4 frakcji o miasto 16px z mgłą wojny i dynamiczną pogodą. Składaj czołg z części w bazie HQ i przejmuj punkty POI, aby odsłaniać wrogie twierdze.",
    start: "Rozpocznij grę",
    continueRun: "Kontynuuj · Dzielnica {0}",
    difficultyGroup: "Poziom trudności",
    difficultyStandard: "Standard",
    difficultyVeteran: "Weteran",
    difficultyElite: "Elita",
    difficultyHints: {
      standard: "Równa walka: czołgi AI grają na tych samych zasadach i z tą samą siłą co Ty.",
      veteran: "Przewaga AI: grubszy pancerz, szybsze przeładowanie, celniejszy ogień i start z technologią 1.",
      elite: "Duża przewaga AI: najtwardsze czołgi, ogień z wyprzedzeniem, technologia 2 od startu i więcej jednostek.",
    },
    best: "Rekord",
    controlsHint:
      "WASD Ruch · Mysz / Spacja Strzał · Shift Dopalacz · E Radar · B Dok HQ · T Taktyka AI",
    enterHint: "Enter lub Spacja aby zacząć",
    canvasLabel: "Pole bitwy Iron Bastion",
    classLabel: "Klasa",
    modes: {
      solo: {
        name: "Solo",
        desc: "Oryginalny run: jedna dzielnica, cztery frakcje, Twój czołg z dokiem części.",
      },
      coop: {
        name: "Co-op",
        desc: "2–4 ludzi w czołgach sojuszu contra frakcje AI. Gracie w rozmowie głosowej Stellarr.",
      },
      ffa: {
        name: "PvP FFA",
        desc: "Free-for-all do 4 frakcji na arenie 48×32. Gracie w rozmowie głosowej Stellarr.",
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
      startDisabled: "Start rusza przy 2 gotowych graczach, w tym Tobie.",
      startRefused: "Start nie przeszedł: ktoś wystartował pierwszy albo lobby się zmieniło.",
      lost: "Ten mecz nie ma już kto prowadzić. Wracasz do lobby.",
      factionPick: "Frakcja",
      empty: "Na razie tylko Ty. Inni z rozmowy wybierają ten sam tryb.",
      running: "W grze: {0}",
      runningNote: "Następny match ruszy, gdy ten się skończy.",
    },
    needsVoice: "Co-op i FFA działają tylko w rozmowie głosowej Stellarr.",
  },
  net: {
    syncing: "Doganiam świat meczu…",
    leaderless: "Prowadzący mecz się rozłączył. Za chwilę przejmie go inny gracz.",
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
    evolutionHq: "Dok HQ",
    dockHq: "Dok HQ",
    hangarOpenTitle: "Otwórz dok HQ: rama, części, magazyn [B]",
    hangarClosedTitle: "Wjedź w strefę bazy HQ, żeby zmieniać części [B]",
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
    tech: "Technologia",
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
  parts: {
    gun_57: "Obrażenia i przeładowanie klasy",
    gun_40: "Przeładowanie ×0,75, obrażenia bez premii",
    gun_60_rail: "Pocisk o 22% szybszy, zasięg +2 pola",
    gun_105: "Odłamki 14 px, zasięg +1 pole",
    gun_90: "+1 obrażeń, cegła jednym strzałem, przeładowanie ×1,3",
    gun_twin37: "Dwa pociski naraz",
    gun_mortar120: "Strzał łukiem nad ścianami w punkt celownika, odłamki 24 px, przeładowanie ×2",
    ammo_ap: "Bazowa",
    ammo_he: "Odłamki 10 px, cegła szybciej",
    ammo_tungsten: "Kruszy stalowe ściany",
    ammo_tracer: "Trafiony wróg świeci na radarze przez 8 s",
    ammo_thermite: "Podpala las: znika osłona, ogień rani",
    armor_factory: "Pancerz klasy",
    armor_mesh: "Odłamki (HE, moździerze) o połowę słabsze",
    armor_plates: "+2 pancerza",
    armor_era: "Odbijają pierwszy pocisk co 12 s",
    armor_composite: "+3 pancerza",
    drive_diesel: "Bazowy",
    drive_turbodiesel: "Więcej mocy, dopalacz co 15% krócej",
    drive_turbine: "Lżejsza o 1 t od turbodiesla, ale głośna: wieżyczki widzą cię z 1,5× dalej",
    elec_radar: "+1,4 pola wzroku, sonar co 15% krócej, POI 25% szybciej",
    elec_shield: "Jedna tarcza, odnawia się po 6 s",
    elec_injector: "Dopalacz co 16% krócej",
    elec_repair: "Sonar naprawia sojuszników w pobliżu",
    elec_jammer: "Wróg widzi cię z bliska, wieżyczki celują wolniej",
    elec_link: "Sojusznicze AI w promieniu 6 pól strzela 10% szybciej",
  },
  wreckOf: {
    scout: "Wrak zwiadu",
    bruiser: "Wrak taranu",
    mortar: "Wrak moździerza",
    vanguard: "Wrak awangardy",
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
  weather: {
    clear: { name: "Bezchmurnie", short: "Czysto" },
    light_rain: { name: "Lekki deszcz", short: "Deszcz" },
    dense_fog: { name: "Gęsta mgła", short: "Mgła" },
    storm: { name: "Burza", short: "Burza" },
  },
  districts: DISTRICT_NAMES.pl,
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
    regionLabel: "Dok HQ: rama, części i magazyn",
    title: "Dok HQ",
    subtitle: "Rama, części i magazyn. Zmiany tylko w bazie.",
    scrap: "Złom",
    close: "Wróć do bitwy",
    frameHeading: "Rama",
    slotsHeading: "Gniazda",
    storageHeading: "Magazyn",
    storageFree: "Wolne",
    slots: {
      gun: "Działo",
      ammo: "Amunicja",
      armor: "Pancerz",
      drive: "Napęd",
      elec: "Elektronika",
    },
    socketOf: "Elektronika, gniazdo {0} z {1}",
    slotNotes: {
      gun: "wieża na czołgu zmienia się z działem",
      ammo: "każda 0,5 t, widać ją w poświacie lufy",
      armor: "kadłub pokazuje dodatki",
      drive: "moc dzielona przez masę",
      elec: "liczba gniazd zależy od ramy",
    },
    emptySocket: "Puste gniazdo",
    emptySocketFx: "Bez elektroniki",
    tonnes: "{0} t",
    mounted: "Zamontowane",
    inStorage: "W magazynie",
    factoryFree: "Fabryczne, za darmo",
    priceScrap: "{0} złomu",
    removeCurrent: "Zdejmij obecną",
    actMountedNote: "{0}. Wybierz inną część z listy, żeby porównać.",
    actWreckOnly: "Tylko z wraku",
    actWreckNote: "{0}: co czwarty zniszczony wróg tego typu zostawia część na mapie. Podjedź i zabierz.",
    actTooHeavy: "Za ciężkie: brakuje {0} t nośności",
    actTooHeavyNote: "Zdejmij coś w innym gnieździe albo zbuduj ramę o większej nośności.",
    actStorageFull: "Magazyn pełny",
    actStorageFullNote: "Rozbierz coś w magazynie, żeby zrobić miejsce na {0}.",
    actDuplicate: "Już w innym gnieździe",
    actDuplicateNote: "Ta sama elektronika nie działa podwójnie.",
    actUnmount: "Zdejmij: {0}",
    actUnmountNote: "{0} trafi do magazynu, gniazdo zostanie puste.",
    actFromStorage: "Zamontuj z magazynu",
    actFree: "Zamontuj za darmo",
    actBuy: "Kup za {0} i zamontuj",
    actShortScrap: "Brakuje {0} złomu",
    actCatalogNote: "Katalog Sojuszu, {0} złomu. Raz kupiona część zostaje na cały run.",
    oldToStorage: "Zdjęte: {0}, trafi do magazynu.",
    oldFactory: "Zdjęte: {0}. Części fabryczne nie zajmują magazynu.",
    oldEmpty: "Gniazdo było puste.",
    scrapIt: "Rozbierz za {0} złomu",
    frameMounted: "Zamontowana",
    frameSwitchFree: "Przełącz za darmo",
    frameBuild: "Plan zdobyty. Zbuduj za {0}",
    frameBlueprintFrom: "Plan z bazy: {0}",
    frameNeedsPlans: "Plany: {0} i {1}",
    frameTooHeavy: "Części ważą {0} t, uniesie {1} t",
    frameInfo: "{0} t, nośność {1} t, gniazda: {2}",
    frameActSwitch: "Przełącz ramę",
    frameActBuild: "Zbuduj za {0} złomu",
    frameActLocked: "Brak planu",
    frameLockedMk2: "Zniszcz HQ frakcji {0}. Pierwsza baza w dzielnicy daje plan jej ramy.",
    frameLockedMk3: "Łączy plany ram {0} i {1}. Zdobądź oba.",
    frameTooHeavyNote: "Zdejmij cięższe części, zanim przełączysz.",
    frameSwitchNote: "Części przechodzą na nową ramę. Elektronika ponad liczbę gniazd trafia do magazynu.",
    frameExtraHp: "+{0} pancerza",
    frameExtraRepair: "wbudowana aura naprawy",
    frameExtraJammer: "wbudowany zagłuszacz",
    frameExtraRam: "dopalacz taranuje (−2 pancerza wroga)",
    partsMass: "Części {0} t",
    partsMassAfter: "Części po zmianie {0} t",
    capacity: "nośność {0} t",
    overBy: "o {0} t za dużo",
    massLine: "Rama {0} t i części {1} t, razem {2} t. {3} KM, czyli {4} KM/t.",
    statArmor: "Pancerz",
    statSpeed: "Prędkość",
    statReload: "Przeładowanie",
    statVision: "Wzrok",
    was: "było {0}",
    previewNow: "Zamontowane teraz",
    previewAfter: "Podgląd po zmianie",
    repairFull: "Pełna naprawa",
    repairDone: "Pancerz {0} z {1}",
    paintButton: "Malowanie i emblemat",
    partsButton: "Wróć do części",
    camoHeading: "Malowanie",
    emblemHeading: "Emblemat",
    camoNote: "Za darmo, w każdej chwili w bazie.",
    awayNote: "Wjedź w strefę HQ, żeby zmieniać części.",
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
  difficultyNames: { standard: "Standard", veteran: "Weteran", elite: "Elita" },
};

const EN: UiStrings = {
  menu: {
    regionLabel: "Iron Bastion menu",
    tagline:
      "A four-faction war for a 16px city with fog of war and living weather. Build your tank from parts at the HQ base and capture POI points to expose enemy fortresses.",
    start: "Start game",
    continueRun: "Continue · District {0}",
    difficultyGroup: "Difficulty",
    difficultyStandard: "Standard",
    difficultyVeteran: "Veteran",
    difficultyElite: "Elite",
    difficultyHints: {
      standard: "An even war: AI tanks play by the same rules and with the same strength as you.",
      veteran: "AI edge: thicker armour, faster reloads, sharper fire and a tech level 1 head start.",
      elite: "Heavy AI edge: the toughest tanks, leading fire, tech level 2 from the start and more of them.",
    },
    best: "Best",
    controlsHint:
      "WASD Move · Mouse / Space Fire · Shift Boost · E Radar · B HQ dock · T AI Tactic",
    enterHint: "Press Enter or Space to begin",
    canvasLabel: "Iron Bastion battlefield",
    classLabel: "Class",
    modes: {
      solo: {
        name: "Solo",
        desc: "The original run: one district, four factions, your tank with the parts dock.",
      },
      coop: {
        name: "Co-op",
        desc: "Two to four humans in alliance tanks against the AI factions. Played in a Stellarr voice call.",
      },
      ffa: {
        name: "PvP FFA",
        desc: "Free-for-all of up to four factions on the 48×32 arena. Played in a Stellarr voice call.",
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
      startDisabled: "Starts with two ready players, you included.",
      startRefused: "The start did not go through: someone started first or the lobby changed.",
      lost: "Nobody is left to run that match. You are back in the lobby.",
      factionPick: "Faction",
      empty: "Only you so far. Others in the call pick the same mode.",
      running: "Playing: {0}",
      runningNote: "The next match can start when this one ends.",
    },
    needsVoice: "Co-op and FFA work only in a Stellarr voice call.",
  },
  net: {
    syncing: "Catching up with the match…",
    leaderless: "The player running the match dropped out. Another player takes over in a moment.",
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
    evolutionHq: "HQ dock",
    dockHq: "HQ Dock",
    hangarOpenTitle: "Open the HQ dock: frame, parts, storage [B]",
    hangarClosedTitle: "Drive into the HQ base zone to change parts [B]",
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
    tech: "Tech",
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
  parts: {
    gun_57: "Class damage and reload",
    gun_40: "Reload ×0.75, no damage bonus",
    gun_60_rail: "Round 22% faster, range +2 tiles",
    gun_105: "14 px splash, range +1 tile",
    gun_90: "+1 damage, bricks in one shot, reload ×1.3",
    gun_twin37: "Two rounds at once",
    gun_mortar120: "Lobs over walls onto the crosshair, 24 px splash, reload ×2",
    ammo_ap: "Baseline",
    ammo_he: "10 px splash, faster on bricks",
    ammo_tungsten: "Crushes steel walls",
    ammo_tracer: "A hit enemy glows on radar for 8 s",
    ammo_thermite: "Sets forest alight: cover burns away, fire hurts",
    armor_factory: "Class armor",
    armor_mesh: "Splash (HE, mortars) hits half as hard",
    armor_plates: "+2 armor",
    armor_era: "Stops the first round every 12 s",
    armor_composite: "+3 armor",
    drive_diesel: "Baseline",
    drive_turbodiesel: "More power, boost 15% sooner",
    drive_turbine: "1 t lighter than the turbodiesel but loud: turrets spot you from 1.5× further",
    elec_radar: "+1.4 vision, sonar 15% sooner, POI 25% faster",
    elec_shield: "One shield point, rebuilds after 6 s",
    elec_injector: "Boost 16% sooner",
    elec_repair: "The sonar repairs allies nearby",
    elec_jammer: "Enemies spot you only up close, turrets aim slower",
    elec_link: "Allied AI within 6 tiles fires 10% faster",
  },
  wreckOf: {
    scout: "Scout wreck",
    bruiser: "Bruiser wreck",
    mortar: "Mortar wreck",
    vanguard: "Vanguard wreck",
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
  weather: {
    clear: { name: "Clear", short: "Clear" },
    light_rain: { name: "Light rain", short: "Rain" },
    dense_fog: { name: "Dense fog", short: "Fog" },
    storm: { name: "Storm", short: "Storm" },
  },
  districts: DISTRICT_NAMES.en,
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
    regionLabel: "HQ dock: frame, parts and storage",
    title: "HQ dock",
    subtitle: "Frame, parts and storage. Changes only at the base.",
    scrap: "Scrap",
    close: "Back to battle",
    frameHeading: "Frame",
    slotsHeading: "Slots",
    storageHeading: "Storage",
    storageFree: "Free",
    slots: {
      gun: "Gun",
      ammo: "Ammo",
      armor: "Armor",
      drive: "Drive",
      elec: "Electronics",
    },
    socketOf: "Electronics, socket {0} of {1}",
    slotNotes: {
      gun: "the turret on your tank changes with the gun",
      ammo: "0.5 t each, shows in the muzzle glow",
      armor: "the hull shows add-ons",
      drive: "power divided by mass",
      elec: "the frame sets the socket count",
    },
    emptySocket: "Empty socket",
    emptySocketFx: "No electronics",
    tonnes: "{0} t",
    mounted: "Mounted",
    inStorage: "In storage",
    factoryFree: "Factory, free",
    priceScrap: "{0} scrap",
    removeCurrent: "Take the current one off",
    actMountedNote: "{0}. Pick another part from the list to compare.",
    actWreckOnly: "Wreck drop only",
    actWreckNote: "{0}: one in four destroyed enemies of that type leaves it on the map. Drive over to pick it up.",
    actTooHeavy: "Too heavy: {0} t over capacity",
    actTooHeavyNote: "Take something off another slot or build a frame that carries more.",
    actStorageFull: "Storage full",
    actStorageFullNote: "Scrap something in storage to make room for {0}.",
    actDuplicate: "Already in another socket",
    actDuplicateNote: "The same electronics do not stack.",
    actUnmount: "Take off: {0}",
    actUnmountNote: "{0} goes to storage and the socket stays empty.",
    actFromStorage: "Mount from storage",
    actFree: "Mount for free",
    actBuy: "Buy for {0} and mount",
    actShortScrap: "{0} scrap short",
    actCatalogNote: "Alliance catalog, {0} scrap. A bought part stays for the whole run.",
    oldToStorage: "Taken off: {0}, goes to storage.",
    oldFactory: "Taken off: {0}. Factory parts take no storage.",
    oldEmpty: "The socket was empty.",
    scrapIt: "Scrap for {0}",
    frameMounted: "Mounted",
    frameSwitchFree: "Switch for free",
    frameBuild: "Blueprint taken. Build for {0}",
    frameBlueprintFrom: "Blueprint from the {0} base",
    frameNeedsPlans: "Blueprints: {0} and {1}",
    frameTooHeavy: "Parts weigh {0} t, it carries {1} t",
    frameInfo: "{0} t, carries {1} t, sockets: {2}",
    frameActSwitch: "Switch frame",
    frameActBuild: "Build for {0} scrap",
    frameActLocked: "No blueprint",
    frameLockedMk2: "Destroy the {0} HQ. The first base in a district hands over its frame blueprint.",
    frameLockedMk3: "Fuses the {0} and {1} blueprints. Take both.",
    frameTooHeavyNote: "Take heavier parts off before you switch.",
    frameSwitchNote: "Parts move to the new frame. Electronics past its socket count go to storage.",
    frameExtraHp: "+{0} armor",
    frameExtraRepair: "built-in repair aura",
    frameExtraJammer: "built-in jammer",
    frameExtraRam: "the boost rams (−2 enemy armor)",
    partsMass: "Parts {0} t",
    partsMassAfter: "Parts after the change {0} t",
    capacity: "capacity {0} t",
    overBy: "{0} t too much",
    massLine: "Frame {0} t and parts {1} t, {2} t in all. {3} hp, so {4} hp/t.",
    statArmor: "Armor",
    statSpeed: "Speed",
    statReload: "Reload",
    statVision: "Vision",
    was: "was {0}",
    previewNow: "Mounted now",
    previewAfter: "Preview after the change",
    repairFull: "Full repair",
    repairDone: "Armor {0} of {1}",
    paintButton: "Paint and emblem",
    partsButton: "Back to parts",
    camoHeading: "Paint",
    emblemHeading: "Emblem",
    camoNote: "Free, any time at the base.",
    awayNote: "Drive into the HQ zone to change parts.",
    previewHint: "Move the mouse to turn the turret",
    previewLabel: "16px preview of the {0} tank",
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
  difficultyNames: { standard: "Standard", veteran: "Veteran", elite: "Elite" },
};

const TABLES: Record<Lang, UiStrings> = { pl: PL, en: EN };

/** The string bundle for the active language. */
export function T(): UiStrings {
  return TABLES[current];
}

export type { BattleLocale };
