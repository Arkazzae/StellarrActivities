/**
 * Bilingual interface strings.
 *
 * Polish power/tab text comes from the extracted definition table; the
 * English table is hand-written against it. Chrome strings live inline below.
 * The language follows the browser on boot and can be switched from the pause
 * menu; every subscriber (HUD, toolbar, modals) re-renders on change.
 */

import { POWERS_EN, TABS_EN } from "./strings/powers-en.ts";
import { POWERS_PL, TABS_PL } from "./strings/powers-pl.ts";
import { BRANCHES_EN, EPOCHS_EN, TECH_EN } from "./strings/tech-en.ts";
import { BRANCHES_PL, EPOCHS_PL, TECH_PL } from "./strings/tech-pl.ts";

export type Lang = "en" | "pl";

interface PowerString {
  label: string;
  description: string;
  tab: string;
}

interface TabString {
  label: string;
  hotkey: string;
  accent: string;
}

interface TechString {
  name: string;
  branch: string;
  description: string;
}

interface BranchString {
  label: string;
  accent: string;
}

interface EpochString {
  name: string;
  shortName: string;
  roman: string;
  accent: string;
  description: string;
}

const POWERS: Record<Lang, Readonly<Record<string, PowerString>>> = { pl: POWERS_PL, en: POWERS_EN };
const TABS: Record<Lang, Readonly<Record<string, TabString>>> = { pl: TABS_PL, en: TABS_EN };
const TECHS: Record<Lang, Readonly<Record<string, TechString>>> = { pl: TECH_PL, en: TECH_EN };
const BRANCHES: Record<Lang, Readonly<Record<string, BranchString>>> = { pl: BRANCHES_PL, en: BRANCHES_EN };
const EPOCHS: Record<Lang, Readonly<Record<number, EpochString>>> = { pl: EPOCHS_PL, en: EPOCHS_EN };

const CHROME: Record<Lang, Record<string, string>> = {
  pl: {
    "app.title": "Pixel Deity",
    "app.subtitle": "Pikselowy symulator boga",
    "app.start": "Stwórz świat",
    "preset.random": "Losowy świat",
    "preset.archipelago": "Archipelag",
    "preset.continent": "Kontynent",
    "preset.ring": "Wulkaniczny pierścień",
    "app.continue": "Kontynuuj świat",
    "app.continueMeta": "Rok {year} · królestwa: {kingdoms}",
    "app.quick": "Szybki start",
    "preset.blank": "Otwarty ocean",
    "creator.title": "Kreator świata",
    "creator.template": "Szablon",
    "creator.custom": "Własne ustawienia, żaden szablon nie pasuje",
    "template.classic": "Klasyczny",
    "template.classic.desc": "Losowy świat średniej wielkości, cztery rasy i dzika przyroda",
    "template.islands": "Wyspiarskie królestwa",
    "template.islands.desc": "Duży, ciepły archipelag; floty i handel morski",
    "template.wilderness": "Dziewicza ziemia",
    "template.wilderness.desc": "Duży, gęsto zalesiony kontynent bez żadnych ludzi",
    "template.canvas": "Puste płótno",
    "template.canvas.desc": "Sam ocean: wznieś ląd i zasiedl go własnymi mocami",
    "template.frontier": "Mroźna północ",
    "template.frontier.desc": "Zimny świat ludzi i krasnoludów",
    "template.drylands": "Suche stepy",
    "template.drylands.desc": "Gorący ląd z rzadkimi lasami, ludzie i orki",
    "creator.shape": "Kształt lądu",
    "creator.size": "Rozmiar mapy",
    "size.small": "Mała",
    "size.medium": "Średnia",
    "size.large": "Duża",
    "size.huge": "Ogromna",
    "creator.terrain": "Teren",
    "creator.sea": "Poziom morza",
    "sea.low": "Niski",
    "sea.normal": "Zwykły",
    "sea.high": "Wysoki",
    "creator.climate": "Klimat",
    "climate.cold": "Mroźny",
    "climate.temperate": "Umiarkowany",
    "climate.warm": "Gorący",
    "creator.forests": "Lasy",
    "forests.sparse": "Rzadkie",
    "forests.normal": "Zwykłe",
    "forests.lush": "Gęste",
    "creator.life": "Życie",
    "creator.inhabited": "Zamieszkany",
    "creator.empty": "Pusty",
    "creator.wildlife": "Dzikie zwierzęta",
    "creator.wildlife.desc": "Owce na start; stada i wilki pojawiają się same",
    "creator.preview": "Podgląd",
    "creator.seed": "Ziarno",
    "creator.reroll": "Losuj",
    "creator.create": "Stwórz świat",
    "creator.back": "Wróć",
    "creator.stats": "{w}×{h} · ląd {land}%",
    "creator.kingdoms": "królestwa: {n}",
    "creator.uninhabited": "niezamieszkany",
    "hud.eventYear": "Rok",
    "weather.crop": "Plony",
    "weather.sea": "Morze",
    "inspector.satiety": "Sytość",
    "inspector.energy": "Energia",
    "inspector.mood": "Nastrój",
    "inspector.social": "Towarzystwo",
    "inspector.kills": "Zabójstwa",
    "inspector.carry": "Niesie",
    "inspector.follow": "Śledź istotę",
    "inspector.unfollow": "Nie śledź",
    "tech.requires": "Wymaga",
    "diplo.cities": "Miasta",
    "hud.year": "ROK",
    "hud.month": "MIESIĄC",
    "hud.population": "MIESZKAŃCY",
    "hud.creatures": "STWORZENIA",
    "hud.kingdoms": "KRÓLESTWA",
    "hud.buildings": "BUDOWKI",
    "hud.deaths": "ŚMIERCI",
    "hud.explosions": "WYBUCHY",
    "hud.weather": "Pogoda",
    "hud.diplomacy": "Dyplomacja",
    "hud.tech": "Rozwój",
    "hud.newWorld": "Nowy świat",
    "hud.menu": "Menu",
    "speed.pause": "Pauza",
    "speed.value": "Prędkość {value}×",
    "toggle.borders": "Granice królestw",
    "toggle.clouds": "Chmury",
    "toggle.emotes": "Emocje istot",
    "toggle.mute": "Wycisz dźwięk",
    "toggle.unmute": "Włącz dźwięk",
    "toolbar.brush": "Rozmiar pędzla",
    "pause.title": "Pauza",
    "pause.resume": "Wróć do gry",
    "pause.newWorld": "Nowy świat",
    "pause.lang": "Język gry",
    "inspector.title": "Inspekcja",
    "inspector.close": "Zamknij",
    "inspector.hp": "Zdrowie",
    "inspector.age": "Wiek",
    "inspector.kingdom": "Królestwo",
    "inspector.traits": "Cechy",
    "inspector.role": "Rola",
    "inspector.name": "Imię",
    "inspector.building": "Budynek",
    "inspector.type": "Typ",
    "inspector.population": "Populacja",
    "inspector.level": "Poziom",
    "tech.title": "Rozwój królestw",
    "tech.researching": "Badane",
    "tech.researched": "Zbadane",
    "tech.cost": "Koszt",
    "tech.progress": "Postęp",
    "tech.era": "Epoka",
    "tech.kingdom": "Królestwo",
    "tech.close": "Zamknij",
    "diplo.title": "Dyplomacja",
    "diplo.war": "Wojna",
    "diplo.peace": "Pokój",
    "diplo.alliance": "Sojusz",
    "diplo.leave": "Opuść sojusz",
    "diplo.wars": "Wojny",
    "diplo.allies": "Sojusznicy",
    "diplo.race": "Rasa",
    "diplo.declareWar": "Wypowiedz wojnę",
    "diplo.makePeace": "Zawrzyj pokój",
    "diplo.formAlliance": "Zawrzyj sojusz",
    "diplo.rebel": "Podpal bunt",
    "diplo.close": "Zamknij",
    "misc.follow": "Śledź istotę",
    "misc.unfollow": "Przestań śledzić",
    "misc.none": "brak",
    "misc.wild": "Dzika",
    "res.wood": "Drewno",
    "res.stone": "Kamień",
    "res.food": "Żywność",
    "res.gold": "Złoto",
    "weather.clear": "Pogodnie",
    "weather.rainy": "Deszcz",
    "weather.stormy": "Burza",
    "weather.clear.desc": "Spokojne niebo sprzyja żniwom i podróżom.",
    "weather.rainy.desc": "Deszcz gasi pożary i nawadnia glebę.",
    "weather.stormy.desc": "Sztormy rwą drzewa i topią żeglarzy.",
  },
  en: {
    "app.title": "Pixel Deity",
    "app.subtitle": "A pixel-art god sandbox",
    "app.start": "Create world",
    "preset.random": "Random world",
    "preset.archipelago": "Archipelago",
    "preset.continent": "Continent",
    "preset.ring": "Volcanic ring",
    "app.continue": "Continue world",
    "app.continueMeta": "Year {year} · kingdoms: {kingdoms}",
    "app.quick": "Quick start",
    "preset.blank": "Open sea",
    "creator.title": "World creator",
    "creator.template": "Template",
    "creator.custom": "Custom settings, no template matches",
    "template.classic": "Classic",
    "template.classic.desc": "A medium random world, four races and wildlife",
    "template.islands": "Island kingdoms",
    "template.islands.desc": "A large warm archipelago of fleets and sea trade",
    "template.wilderness": "Untouched land",
    "template.wilderness.desc": "A large, densely wooded continent with no people at all",
    "template.canvas": "Blank canvas",
    "template.canvas.desc": "Open sea only: raise land and settle it with your powers",
    "template.frontier": "Frozen north",
    "template.frontier.desc": "A cold world of humans and dwarves",
    "template.drylands": "Dry steppes",
    "template.drylands.desc": "A hot, thinly wooded land of humans and orcs",
    "creator.shape": "Land shape",
    "creator.size": "Map size",
    "size.small": "Small",
    "size.medium": "Medium",
    "size.large": "Large",
    "size.huge": "Huge",
    "creator.terrain": "Terrain",
    "creator.sea": "Sea level",
    "sea.low": "Low",
    "sea.normal": "Normal",
    "sea.high": "High",
    "creator.climate": "Climate",
    "climate.cold": "Cold",
    "climate.temperate": "Temperate",
    "climate.warm": "Warm",
    "creator.forests": "Forests",
    "forests.sparse": "Sparse",
    "forests.normal": "Normal",
    "forests.lush": "Dense",
    "creator.life": "Life",
    "creator.inhabited": "Inhabited",
    "creator.empty": "Empty",
    "creator.wildlife": "Wildlife",
    "creator.wildlife.desc": "Sheep at the start; flocks and wolves appear on their own",
    "creator.preview": "Preview",
    "creator.seed": "Seed",
    "creator.reroll": "Reroll",
    "creator.create": "Create world",
    "creator.back": "Back",
    "creator.stats": "{w}×{h} · {land}% land",
    "creator.kingdoms": "kingdoms: {n}",
    "creator.uninhabited": "uninhabited",
    "hud.eventYear": "Year",
    "weather.crop": "Crops",
    "weather.sea": "Sea",
    "inspector.satiety": "Satiety",
    "inspector.energy": "Energy",
    "inspector.mood": "Mood",
    "inspector.social": "Company",
    "inspector.kills": "Kills",
    "inspector.carry": "Carrying",
    "inspector.follow": "Follow creature",
    "inspector.unfollow": "Stop following",
    "tech.requires": "Requires",
    "diplo.cities": "Cities",
    "hud.year": "YEAR",
    "hud.month": "MONTH",
    "hud.population": "PEOPLE",
    "hud.creatures": "CREATURES",
    "hud.kingdoms": "KINGDOMS",
    "hud.buildings": "BUILDINGS",
    "hud.deaths": "DEATHS",
    "hud.explosions": "BLASTS",
    "hud.weather": "Weather",
    "hud.diplomacy": "Diplomacy",
    "hud.tech": "Technology",
    "hud.newWorld": "New world",
    "hud.menu": "Menu",
    "speed.pause": "Pause",
    "speed.value": "Speed {value}×",
    "toggle.borders": "Kingdom borders",
    "toggle.clouds": "Clouds",
    "toggle.emotes": "Creature emotes",
    "toggle.mute": "Mute sound",
    "toggle.unmute": "Enable sound",
    "toolbar.brush": "Brush size",
    "pause.title": "Paused",
    "pause.resume": "Resume",
    "pause.newWorld": "New world",
    "pause.lang": "Game language",
    "inspector.title": "Inspect",
    "inspector.close": "Close",
    "inspector.hp": "Health",
    "inspector.age": "Age",
    "inspector.kingdom": "Kingdom",
    "inspector.traits": "Traits",
    "inspector.role": "Role",
    "inspector.name": "Name",
    "inspector.building": "Building",
    "inspector.type": "Type",
    "inspector.population": "Population",
    "inspector.level": "Level",
    "tech.title": "Kingdom technology",
    "tech.researching": "Researching",
    "tech.researched": "Researched",
    "tech.cost": "Cost",
    "tech.progress": "Progress",
    "tech.era": "Epoch",
    "tech.kingdom": "Kingdom",
    "tech.close": "Close",
    "diplo.title": "Diplomacy",
    "diplo.war": "War",
    "diplo.peace": "Peace",
    "diplo.alliance": "Alliance",
    "diplo.leave": "Leave alliance",
    "diplo.wars": "Wars",
    "diplo.allies": "Allies",
    "diplo.race": "Race",
    "diplo.declareWar": "Declare war",
    "diplo.makePeace": "Make peace",
    "diplo.formAlliance": "Form alliance",
    "diplo.rebel": "Stir rebellion",
    "diplo.close": "Close",
    "misc.follow": "Follow creature",
    "misc.unfollow": "Stop following",
    "misc.none": "none",
    "misc.wild": "Wild",
    "res.wood": "Wood",
    "res.stone": "Stone",
    "res.food": "Food",
    "res.gold": "Gold",
    "weather.clear": "Clear",
    "weather.rainy": "Rain",
    "weather.stormy": "Storm",
    "weather.clear.desc": "Calm skies favour harvests and travel.",
    "weather.rainy.desc": "Rain quenches fires and waters the soil.",
    "weather.stormy.desc": "Storms uproot trees and drown sailors.",
  },
};

const CREATURES: Record<Lang, Record<string, string>> = {
  pl: {
    humans: "Ludzie", elves: "Elfy", dwarves: "Krasnoludy", orcs: "Orki",
    sheep: "Owca", cow: "Krowa", pig: "Świnia", wolf: "Wilk", bear: "Niedźwiedź",
    dragon: "Smok Ognisty", demon: "Demon Otchłani", skeleton: "Szkielet", zombie: "Zombie",
    villager: "Osadnik", soldier: "Żołnierz", archer: "Łucznik", king: "Król",
    swift: "Szybki", giant: "Olbrzymi", blessed: "Błogosławiony", immortal: "Nieśmiertelny", mad: "Szalony",
  },
  en: {
    humans: "Humans", elves: "Elves", dwarves: "Dwarves", orcs: "Orcs",
    sheep: "Sheep", cow: "Cattle", pig: "Pigs", wolf: "Wolf", bear: "Bear",
    dragon: "Fire Dragon", demon: "Abyss Demon", skeleton: "Skeleton", zombie: "Zombie",
    villager: "Villager", soldier: "Soldier", archer: "Archer", king: "King",
    swift: "Swift", giant: "Giant", blessed: "Blessed", immortal: "Immortal", mad: "Mad",
  },
};

const BUILDINGS: Record<Lang, Record<string, string>> = {
  pl: {
    campfire: "Ognisko", tent: "Namiot", house: "Dom", hall: "Hala", tower: "Wieża",
    windmill: "Młyn", mine: "Kopalnia", armory: "Zbrojownia", market: "Targ",
    pasture: "Zagroda", academy: "Akademia", citadel: "Cytadela", port: "Port",
  },
  en: {
    campfire: "Campfire", tent: "Tent", house: "House", hall: "Hall", tower: "Tower",
    windmill: "Windmill", mine: "Mine", armory: "Armory", market: "Market",
    pasture: "Pasture", academy: "Academy", citadel: "Citadel", port: "Port",
  },
};

let lang: Lang = detectLang();
const listeners = new Set<() => void>();

function detectLang(): Lang {
  return navigator.language.toLowerCase().startsWith("pl") ? "pl" : "en";
}

export function getLang(): Lang {
  return lang;
}

export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  for (const listener of listeners) listener();
}

export function onLangChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Translate a chrome key, `power.<id>`, `tab.<id>` or `creature.<id>`. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let text: string;
  if (key.startsWith("power.desc.")) {
    text = POWERS[lang][key.slice(11)]?.description ?? "";
  } else if (key.startsWith("power.tab.")) {
    text = POWERS[lang][key.slice(11)]?.tab ?? "";
  } else if (key.startsWith("power.")) {
    text = POWERS[lang][key.slice(6)]?.label ?? key;
  } else if (key.startsWith("tab.")) {
    text = TABS[lang][key.slice(4)]?.label ?? key;
  } else if (key.startsWith("creature.")) {
    text = CREATURES[lang][key.slice(9)] ?? key;
  } else if (key.startsWith("building.")) {
    text = BUILDINGS[lang][key.slice(9)] ?? key;
  } else {
    text = CHROME[lang][key] ?? CHROME.en[key] ?? key;
  }
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

/** Accent colour of a toolbar tab (language-neutral). */
export function tabAccent(tab: string): string {
  return TABS.pl[tab]?.accent ?? "#f7c948";
}

/** Hotkey digit shown on a toolbar tab. */
export function tabHotkey(tab: string): string {
  return TABS.pl[tab]?.hotkey ?? "";
}

/** Localized technology name and branch. */
export function techString(id: string): { name: string; branch: string; description: string } {
  return TECHS[lang][id] ?? TECH_PL[id] ?? { name: id, branch: "", description: "" };
}

export function branchLabel(id: string): string {
  return BRANCHES[lang][id]?.label ?? BRANCHES_PL[id]?.label ?? id;
}

export function branchAccent(id: string): string {
  return BRANCHES_PL[id]?.accent ?? "#94a3b8";
}

/** Localized epoch definition. */
export function epochString(level: number): EpochString {
  return EPOCHS[lang][level] ?? EPOCHS_PL[level] ?? EPOCHS_PL[1];
}