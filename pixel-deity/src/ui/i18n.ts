/**
 * Bilingual interface strings.
 *
 * Polish power/tab text comes from the extracted definition table; the
 * English table is hand-written against it. Chrome strings live inline below.
 * The language follows the browser on boot and can be switched from the pause
 * menu; every subscriber (HUD, toolbar, modals) re-renders on change.
 */

import type { WorldEventLog } from "../game/types.ts";
import { EVENTS_EN, EVENTS_PL, tellEvent } from "./strings/events.ts";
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
    "creator.wildlife.desc": "Stada, wilki i niedźwiedzie; wracają same",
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
    "hud.buildings": "BUDOWLE",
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
    "app.newWorld": "Nowy świat",
    "app.confirmNew": "Na pewno? Nowy świat zastąpi zapis",
    "app.hints": "LPM: moc · WASD/strzałki: kamera · Q/E, +/− lub kółko: zoom · 0: cały świat · Spacja: stop · 1–6: zakładki · T: rozwój · B: granice · M: dźwięk · Esc: menu",
    "pause.toTitle": "Ekran tytułowy",
    "pause.stats": "Rok {year} · ludność {population} · wybuchy {blasts}",
    "diplo.kingdom": "Królestwo",
    "diplo.relations": "Relacje",
    "diplo.subject": "ludność {population} · wojsko {army} · miasta {cities}",
    "diplo.inAlliance": "Sojusz: {name}",
    "diplo.noKingdoms": "Nie ma jeszcze królestw. Zasiej cywilizację mocą z zakładki Cywilizacje.",
    "diplo.noRelations": "Brak innych królestw.",
    "diplo.status.war": "Wojna",
    "diplo.status.hostile": "Wrogi",
    "diplo.status.neutral": "Neutralny",
    "diplo.status.friendly": "Przyjazny",
    "diplo.status.allied": "Sojusznik",
    "diplo.status.truce": "Rozejm do roku {year}",
    "diplo.factor.kin": "Pokrewieństwo",
    "diplo.factor.border": "Spór o granicę",
    "diplo.factor.trade": "Handel",
    "diplo.factor.league": "Wspólny sojusz",
    "diplo.factor.common_foe": "Wspólny wróg",
    "diplo.factor.at_war": "Stan wojny",
    "diplo.factor.temper": "Charakter dworu",
    "diplo.factor.hegemon": "Strach przed potęgą",
    "diplo.factor.omen": "Znak na niebie",
    "diplo.factor.memory": "Dawne sprawy",
    "diplo.warKind.conquest": "Podbój",
    "diplo.warKind.raid": "Wyprawa po łupy",
    "diplo.warKind.revenge": "Wojna odwetowa",
    "diplo.warKind.independence": "Wojna o niepodległość",
    "diplo.warKind.civil_war": "Wojna domowa",
    "diplo.warKind.coalition": "Wojna koalicyjna",
    "omen.comet": "Kometa",
    "omen.comet.desc": "Królestwa łatwiej sięgają po broń.",
    "omen.long_winter": "Długa zima",
    "omen.long_winter.desc": "Pola dają mniej niż połowę plonów.",
    "omen.golden_harvest": "Złote żniwa",
    "omen.golden_harvest.desc": "Plony są znacznie większe.",
    "omen.black_sun": "Czarne słońce",
    "omen.black_sun.desc": "Polegli wstają z grobów.",
    "omen.aurora": "Zorza",
    "omen.aurora.desc": "Badania przyspieszają, a dwory są łagodniejsze.",
    "omen.red_moon": "Czerwony księżyc",
    "omen.red_moon.desc": "Bestie wpadają w szał.",
    "omen.great_drought": "Wielka susza",
    "omen.great_drought.desc": "Deszcz nie pada, lasy łatwo się zapalają.",
    "omen.starfall": "Deszcz gwiazd",
    "omen.starfall.desc": "Meteoryty niszczą i zostawiają rudę.",
    "task.idle": "Odpoczywa chwilę",
    "task.walk": "Idzie przed siebie",
    "task.chop": "Rąbie drewno",
    "task.mine": "Wydobywa kruszec",
    "task.farm": "Uprawia pole",
    "task.forage": "Zbiera owoce",
    "task.build": "Buduje",
    "task.haul": "Niesie zapasy",
    "task.rest": "Śpi",
    "task.chat": "Rozmawia",
    "task.patrol": "Pilnuje miasta",
    "task.march": "Maszeruje",
    "task.fight": "Walczy",
    "task.flee": "Ucieka",
    "task.firefight": "Gasi pożar",
    "task.settle": "Szuka nowego domu",
    "task.graze": "Pasie się",
    "task.hunt": "Poluje",
    "task.sail": "Płynie",
    "inspector.sick": "Choroba",
    "inspector.house": "Ród",
    "inspector.hero": "Żywa legenda",
    "inspector.building.progress": "Budowa",
    "inspector.ruler": "Rządzi",
    "inspector.soldiers": "Wojsko",
    "inspector.founded": "Rok założenia",
    "hud.showEvent": "Pokaż na mapie",
    "diplo.versus": "{attackers} przeciw {defenders}",
    "diplo.losses": "Straty {attackers} : {defenders}",
    "diplo.loyalty": "lojalność {value}%",
    "diplo.capital": "stolica",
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
    "hud.speedGroup": "Tempo czasu",
    "speed.pauseKey": "Pauza (Spacja)",
    "hud.techKey": "Rozwój (T)",
    "hud.menuKey": "Menu (Esc)",
    "toggle.bordersKey": "Granice królestw (B)",
    "hud.weatherDetail": "Pogoda: {state} · plony {crop}% · morze {sea}% (G)",
    "hud.zoom": "Przybliżenie mapy",
    "hud.zoomIn": "Przybliż (E)",
    "hud.zoomOut": "Oddal (Q)",
    "inspector.closeKey": "Zamknij (Esc)",
    "app.continueSummary": "Rok {year} · ludność {population} · królestwa {kingdoms}",
    "diplo.heading": "Dyplomacja i polityka świata",
    "diplo.meta": "królestwa: {kingdoms} · sojusze: {alliances} · wojny: {wars}",
    "diplo.view.kingdoms": "Królestwa i relacje",
    "diplo.view.pacts": "Sojusze i wojny",
    "diplo.view.chronicle": "Kronika",
    "diplo.trait.peaceful": "pokojowe",
    "diplo.trait.expansionist": "ekspansywne",
    "diplo.trait.militarist": "wojownicze",
    "diplo.trait.mercantile": "kupieckie",
    "diplo.trait.diplomatic": "dyplomatyczne",
    "diplo.subjectLine": "Ludność: {population} · Armia: {army} · Wyczerpanie wojną: {exhaustion}%",
    "diplo.foundCity": "+ Załóż nowe miasto",
    "diplo.foundCityHint": "Wybiera moc Miasto. Kliknij na mapie, gdzie ma stanąć.",
    "diplo.citiesHead": "Miasta i lojalność ({count})",
    "diplo.rebelHint": "poniżej 32% grozi bunt",
    "diplo.relationsHead": "Relacje dyplomatyczne ({count})",
    "diplo.opinionHint": "opinia od −100 do +100",
    "diplo.residents": "mieszkańcy: {value}",
    "diplo.show": "Pokaż",
    "diplo.noEvents": "Kronika jest jeszcze pusta.",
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
    "creator.wildlife.desc": "Herds, wolves and bears; they come back on their own",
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
    "app.newWorld": "New world",
    "app.confirmNew": "Sure? A new world replaces the save",
    "app.hints": "Left click: power · WASD/arrows: camera · Q/E, +/− or wheel: zoom · 0: whole world · Space: stop · 1–6: tabs · T: progress · B: borders · M: sound · Esc: menu",
    "pause.toTitle": "Title screen",
    "pause.stats": "Year {year} · population {population} · blasts {blasts}",
    "diplo.kingdom": "Kingdom",
    "diplo.relations": "Relations",
    "diplo.subject": "population {population} · army {army} · cities {cities}",
    "diplo.inAlliance": "Alliance: {name}",
    "diplo.noKingdoms": "No kingdoms yet. Seed a civilization with a power from the Civilizations tab.",
    "diplo.noRelations": "No other kingdoms.",
    "diplo.status.war": "War",
    "diplo.status.hostile": "Hostile",
    "diplo.status.neutral": "Neutral",
    "diplo.status.friendly": "Friendly",
    "diplo.status.allied": "Ally",
    "diplo.status.truce": "Truce until year {year}",
    "diplo.factor.kin": "Kinship",
    "diplo.factor.border": "Border dispute",
    "diplo.factor.trade": "Trade",
    "diplo.factor.league": "Shared alliance",
    "diplo.factor.common_foe": "Common enemy",
    "diplo.factor.at_war": "At war",
    "diplo.factor.temper": "Temper of the court",
    "diplo.factor.hegemon": "Fear of their might",
    "diplo.factor.omen": "Sign in the sky",
    "diplo.factor.memory": "Old deeds",
    "diplo.warKind.conquest": "Conquest",
    "diplo.warKind.raid": "Raid for plunder",
    "diplo.warKind.revenge": "War of revenge",
    "diplo.warKind.independence": "War of independence",
    "diplo.warKind.civil_war": "Civil war",
    "diplo.warKind.coalition": "Coalition war",
    "omen.comet": "Comet",
    "omen.comet.desc": "Kingdoms reach for their swords more easily.",
    "omen.long_winter": "Long winter",
    "omen.long_winter.desc": "Fields yield less than half their crops.",
    "omen.golden_harvest": "Golden harvest",
    "omen.golden_harvest.desc": "Crops are far richer.",
    "omen.black_sun": "Black sun",
    "omen.black_sun.desc": "The fallen rise from their graves.",
    "omen.aurora": "Aurora",
    "omen.aurora.desc": "Research speeds up and courts grow milder.",
    "omen.red_moon": "Red moon",
    "omen.red_moon.desc": "Beasts fall into a frenzy.",
    "omen.great_drought": "Great drought",
    "omen.great_drought.desc": "No rain falls and woods catch fire easily.",
    "omen.starfall": "Starfall",
    "omen.starfall.desc": "Meteors destroy, and leave ore behind.",
    "task.idle": "Taking a breather",
    "task.walk": "Walking about",
    "task.chop": "Chopping wood",
    "task.mine": "Mining",
    "task.farm": "Tending a field",
    "task.forage": "Picking berries",
    "task.build": "Building",
    "task.haul": "Carrying supplies",
    "task.rest": "Sleeping",
    "task.chat": "Chatting",
    "task.patrol": "Guarding the town",
    "task.march": "Marching",
    "task.fight": "Fighting",
    "task.flee": "Fleeing",
    "task.firefight": "Putting out a fire",
    "task.settle": "Looking for a new home",
    "task.graze": "Grazing",
    "task.hunt": "Hunting",
    "task.sail": "At sea",
    "inspector.sick": "Illness",
    "inspector.house": "House",
    "inspector.hero": "Living legend",
    "inspector.building.progress": "Construction",
    "inspector.ruler": "Ruler",
    "inspector.soldiers": "Army",
    "inspector.founded": "Founded in year",
    "hud.showEvent": "Show on the map",
    "diplo.versus": "{attackers} against {defenders}",
    "diplo.losses": "Losses {attackers} : {defenders}",
    "diplo.loyalty": "loyalty {value}%",
    "diplo.capital": "capital",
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
    "hud.speedGroup": "Time speed",
    "speed.pauseKey": "Pause (Space)",
    "hud.techKey": "Technology (T)",
    "hud.menuKey": "Menu (Esc)",
    "toggle.bordersKey": "Kingdom borders (B)",
    "hud.weatherDetail": "Weather: {state} · crops {crop}% · sea {sea}% (G)",
    "hud.zoom": "Map zoom",
    "hud.zoomIn": "Zoom in (E)",
    "hud.zoomOut": "Zoom out (Q)",
    "inspector.closeKey": "Close (Esc)",
    "app.continueSummary": "Year {year} · population {population} · kingdoms {kingdoms}",
    "diplo.heading": "Diplomacy and world politics",
    "diplo.meta": "kingdoms: {kingdoms} · alliances: {alliances} · wars: {wars}",
    "diplo.view.kingdoms": "Kingdoms and relations",
    "diplo.view.pacts": "Alliances and wars",
    "diplo.view.chronicle": "Chronicle",
    "diplo.trait.peaceful": "peaceful",
    "diplo.trait.expansionist": "expansionist",
    "diplo.trait.militarist": "warlike",
    "diplo.trait.mercantile": "mercantile",
    "diplo.trait.diplomatic": "diplomatic",
    "diplo.subjectLine": "Population: {population} · Army: {army} · War weariness: {exhaustion}%",
    "diplo.foundCity": "+ Found a new city",
    "diplo.foundCityHint": "Picks the City power. Click the map where it should stand.",
    "diplo.citiesHead": "Cities and loyalty ({count})",
    "diplo.rebelHint": "revolt looms below 32%",
    "diplo.relationsHead": "Diplomatic relations ({count})",
    "diplo.opinionHint": "opinion from −100 to +100",
    "diplo.residents": "residents: {value}",
    "diplo.show": "Show",
    "diplo.noEvents": "The chronicle is still empty.",
  },
};

const CREATURES: Record<Lang, Record<string, string>> = {
  pl: {
    humans: "Ludzie", elves: "Elfy", dwarves: "Krasnoludy", orcs: "Orki",
    sheep: "Owca", cow: "Krowa", pig: "Świnia", wolf: "Wilk", bear: "Niedźwiedź",
    dragon: "Smok Ognisty", demon: "Demon Otchłani", skeleton: "Szkielet", zombie: "Zombie",
    villager: "Osadnik", soldier: "Żołnierz", archer: "Łucznik", king: "Król",
    swift: "Szybki", giant: "Olbrzymi", blessed: "Błogosławiony", immortal: "Nieśmiertelny", mad: "Szalony",
    strong: "Silny", wise: "Mądry", fireproof: "Ognioodporny", wild: "Dzikie zwierzę", monster: "Potwór",
  },
  en: {
    humans: "Humans", elves: "Elves", dwarves: "Dwarves", orcs: "Orcs",
    sheep: "Sheep", cow: "Cattle", pig: "Pigs", wolf: "Wolf", bear: "Bear",
    dragon: "Fire Dragon", demon: "Abyss Demon", skeleton: "Skeleton", zombie: "Zombie",
    villager: "Villager", soldier: "Soldier", archer: "Archer", king: "King",
    swift: "Swift", giant: "Giant", blessed: "Blessed", immortal: "Immortal", mad: "Mad",
    strong: "Strong", wise: "Wise", fireproof: "Fireproof", wild: "Wild animal", monster: "Monster",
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

/** A whole number in the current language's digit grouping. */
export function formatNumber(value: number): string {
  return new Intl.NumberFormat(lang === "pl" ? "pl-PL" : "en-US", { maximumFractionDigits: 0 }).format(value);
}

/** Translate a chrome key, `power.<id>`, `tab.<id>`, `creature.<id>` or `building.<id>`. */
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

/** What a kingdom's opinion of another is made of. */
export function factorLabel(label: string): string {
  return t(`diplo.factor.${label}`);
}

/** A line of the chronicle in the current language. Lines of old saves come as finished text. */
export function eventText(event: WorldEventLog): string {
  const told = tellEvent(lang === "pl" ? EVENTS_PL : EVENTS_EN, event.key, event.args, {
    building: (id) => t(`building.${id}`),
    people: (id) => t(`creature.${id}`),
    tech: (id) => techString(id).name,
    era: (level) => epochString(level).name,
  });
  return told ?? event.text ?? event.key;
}
