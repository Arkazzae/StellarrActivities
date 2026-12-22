/**
 * The chronicle in words. The simulation records facts (sim/chronicle.ts); each
 * one has a sentence here per language. Invented names never change their form,
 * so Polish sentences lean on a common noun ("królestwo X", "miasto X") and on
 * the present tense, which fits every name and everyone who bears it.
 */

import type { EventArgs } from "../../game/types.ts";

type Args = Record<string, string>;
type Sentence = (a: Args) => string;
/** Vocabulary kept elsewhere: buildings, peoples, technologies and eras. */
export interface EventWords {
  building(id: string): string;
  people(id: string): string;
  tech(id: string): string;
  era(level: number): string;
}

/** Polish plural: 1 wojownik, 3 wojowników (accusative and genitive agree here), 0 or 5 wojowników. */
function count(n: string, one: string, few: string, many: string): string {
  const value = Number(n);
  const tens = value % 100;
  const units = value % 10;
  if (value === 1) return `${n} ${one}`;
  if (units >= 2 && units <= 4 && (tens < 12 || tens > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}

const fighters = (n: string): string => count(n, "wojownik", "wojowników", "wojowników");
const towns = (n: string): string => count(n, "miasto", "miasta", "miast");
const years = (n: string): string => count(n, "roku", "latach", "latach");
const plural = (n: string, one: string, many: string): string => `${n} ${Number(n) === 1 ? one : many}`;

export const EVENTS_PL: Readonly<Record<string, Sentence>> = {
  // Realms and towns
  realm_founded: (a) => `Powstaje królestwo ${a.realm}. Stolica: ${a.city}, korona: ${a.name}`,
  city_founded: (a) => `Królestwo ${a.realm} zakłada miasto ${a.city}`,
  settlers_leave: (a) => `Z miasta ${a.city} rusza karawana osadników (${a.realm})`,
  capital_moved: (a) => `Królestwo ${a.realm} przenosi stolicę do miasta ${a.city}`,
  city_abandoned: (a) => `Miasto ${a.city} pustoszeje (${a.realm})`,
  city_destroyed: (a) => `Z miasta ${a.city} zostają tylko zgliszcza`,
  landmark: (a) => `${a.building} gotowa! Świętuje miasto ${a.city} (${a.realm})`,
  new_era: (a) => `Królestwo ${a.realm} wkracza w nową erę: ${a.era}`,
  discovery: (a) => `Odkrycie w królestwie ${a.realm}: ${a.tech}`,
  sage: (a) => `Wędrowni mędrcy przyspieszają badania w królestwie ${a.realm}`,
  festival: (a) => `Wielkie święto w mieście ${a.city}`,
  gold_rush: (a) => `Gorączka złota! Żyła kruszcu obok miasta ${a.city}`,
  herds: (a) => `Dzikie stada pasą się koło miasta ${a.city}`,
  wanderers: (a) => `Wędrowcy szukają miejsca do życia: ${a.race}`,
  prosperity: (a) => `Boski dar napełnia spichlerze królestwa ${a.realm}`,
  feast: (a) => `Boska uczta w królestwie ${a.realm}`,
  // Crowns and heroes
  king_crowned: (a) => `Nowe rządy w królestwie ${a.realm}: ${a.name}, ród ${a.house}`,
  new_dynasty: (a) => `Koniec rodu ${a.old}. Królestwem ${a.realm} rządzi teraz ród ${a.house}`,
  royal_wedding: (a) => `Królewskie wesele: rody ${a.house} i ${a.other} łączą królestwa ${a.realm} i ${a.ally}`,
  assassination: (a) => `Skrytobójstwo! Ginie ${a.name}, głowa królestwa ${a.realm}. Podejrzenia padają na królestwo ${a.enemy}`,
  hero_rises: (a) => `Rodzi się legenda: ${a.name}, ród ${a.house}${a.realm ? ` (${a.realm})` : ""}`,
  hero_died: (a) => `Odchodzi legenda: ${a.name}${a.realm ? ` (${a.realm})` : ""}`,
  relic: (a) => `${a.name}, ród ${a.house}, odnajduje pradawny relikt${a.realm ? ` (${a.realm})` : ""}`,
  dragon_slain: (a) => `Smok pokonany! Ostatni cios zadaje ${a.name}${a.realm ? ` (${a.realm})` : ""}`,
  dragon_died: () => "Smok pada martwy",
  // Trouble at home
  famine: (a) => `Głód w królestwie ${a.realm}`,
  unrest: (a) => `Zamieszki w mieście ${a.city} (${a.realm})`,
  cult: (a) => `Mroczny kult opanowuje miasto ${a.city}`,
  city_defects: (a) => `Miasto ${a.city} porzuca królestwo ${a.old}. Nowa korona: ${a.realm}`,
  independence: (a) => `${a.city} ogłasza niepodległość. Królestwo ${a.old} traci ${towns(a.count)}, powstaje ${a.realm}`,
  civil_war: (a) => `Wojna domowa! Od królestwa ${a.old} odrywa się ${a.realm} (${towns(a.count)})`,
  realm_fell: (a) => `Upada królestwo ${a.realm}. Ród ${a.house} żegna koronę po ${years(a.years)}`,
  // War
  war_conquest: (a) => `Wojna! Królestwo ${a.realm} rusza na królestwo ${a.enemy}${a.city ? `. Cel: miasto ${a.city}` : ""}`,
  war_raid: (a) => `Wyprawa po łupy: królestwo ${a.realm} napada królestwo ${a.enemy}`,
  war_revenge: (a) => `Zemsta! Królestwo ${a.realm} chce odebrać ${a.city ? `miasto ${a.city}` : "utracone ziemie"} królestwu ${a.enemy}`,
  war_coalition: (a) => `Koalicja przeciw potędze: ${count(a.count, "królestwo", "królestwa", "królestw")} rusza na królestwo ${a.enemy}, prowadzi ${a.realm}`,
  joins_war: (a) => `Królestwo ${a.realm} staje do wojny u boku królestwa ${a.ally}`,
  betrayal: (a) => `Zdrada! Królestwo ${a.realm} zrywa pakt z królestwem ${a.enemy}`,
  army_marches: (a) => `Armia królestwa ${a.realm} (${fighters(a.size)}) maszeruje na miasto ${a.city}, dowodzi ${a.captain}`,
  army_lands: (a) => `Desant przy mieście ${a.city}: ${fighters(a.size)} (${a.realm})`,
  ship_lost: (a) => `Okręt idzie na dno, zaginionych: ${a.count}${a.realm ? ` (${a.realm})` : ""}`,
  battle: (a) => `Bitwa pod miastem ${a.city}, poległych: ${a.dead}${sides(a, " – ")}`,
  siege: (a) => `Oblężenie! Pod murami miasta ${a.city} stoi armia królestwa ${a.realm}, dowodzi ${a.captain}`,
  siege_bandits: (a) => `Bandyci oblegają miasto ${a.city}, herszt: ${a.captain}`,
  siege_undead: (a) => `Umarli stoją pod murami miasta ${a.city}`,
  siege_demons: (a) => `Demony szturmują miasto ${a.city}`,
  siege_horde: (a) => `Horda oblega miasto ${a.city}, wódz: ${a.captain}`,
  siege_broken: (a) => `Miasto ${a.city} odpiera oblężenie (${a.realm})`,
  city_captured: (a) => `Miasto ${a.city} zdobyte! Zwycięża królestwo ${a.realm}, traci ${a.enemy}`,
  city_raided: (a) => `Królestwo ${a.realm} łupi miasto ${a.city} (${a.enemy})`,
  city_raided_bandits: (a) => `Bandyci łupią miasto ${a.city}`,
  peace_white: (a) => `Pokój bez zwycięzcy: ${a.realm} i ${a.enemy}`,
  peace_victory: (a) => `Koniec wojny. Wygrywa królestwo ${a.realm}, a ${a.enemy} płaci ${a.gold} złota`,
  // Leagues
  league_founded: (a) => `Królestwa ${a.realm} i ${a.ally} zawierają sojusz ${a.league}`,
  league_joined: (a) => `Królestwo ${a.realm} dołącza do sojuszu ${a.league}`,
  league_left: (a) => `Królestwo ${a.realm} opuszcza sojusz ${a.league}`,
  // Threats and disasters
  horde_sighted: (a) => `Horda na horyzoncie: ${fighters(a.size)}, wódz ${a.captain}. Kierunek: ${a.city}`,
  horde_lands: (a) => `Horda ląduje przy mieście ${a.city}: ${fighters(a.size)}`,
  horde_settles: (a) => `Horda zajmuje miasto ${a.city} i zakłada królestwo ${a.realm}`,
  bandits: (a) => `Bandyci ruszają na miasto ${a.city}: ${count(a.size, "zbój", "zbójów", "zbójów")}, herszt ${a.captain}`,
  undead_rise: (a) => `Zmarli wstają z grobów koło miasta ${a.city}`,
  wolf_pack: (a) => `Wataha wilków krąży wokół miasta ${a.city}`,
  infernal_rift: (a) => `Piekielna szczelina otwiera się koło miasta ${a.city}`,
  dragon_wakes: () => "Budzi się smok!",
  dragon_raid: (a) => `Smok atakuje miasto ${a.city}`,
  plague: (a) => `Zaraza w mieście ${a.city}`,
  wildfire: (a) => `Pożar lasu koło miasta ${a.city}`,
  eruption: () => "Wulkan wybucha!",
  earthquake: () => "Ziemia drży i pęka",
  tornado: () => "Trąba powietrzna sieje spustoszenie",
  meteor: () => "Z nieba spada meteoryt",
  nuke: () => "Grzyb atomowy przesłania niebo",
  tsar: () => "Car bomba! Świat na chwilę zamiera",
  // Signs in the sky
  omen_comet: () => "Kometa na niebie. Królowie czytają w niej wojnę",
  omen_long_winter: () => "Nadchodzi długa zima. Pola zamierają",
  omen_golden_harvest: () => "Złote żniwa! Zboże ugina się od ziarna",
  omen_black_sun: () => "Czarne słońce. Umarli nie śpią spokojnie",
  omen_aurora: () => "Zorza nad światem. Umysły się rozjaśniają",
  omen_red_moon: () => "Czerwony księżyc budzi bestie",
  omen_great_drought: () => "Wielka susza. Las czeka na iskrę",
  omen_starfall: () => "Deszcz gwiazd! Spadają meteoryty pełne rudy",
};

export const EVENTS_EN: Readonly<Record<string, Sentence>> = {
  // Realms and towns
  realm_founded: (a) => `${a.realm} is founded at ${a.city}, ruled by ${a.name}`,
  city_founded: (a) => `${a.realm} founds the town of ${a.city}`,
  settlers_leave: (a) => `Settlers set out from ${a.city} (${a.realm})`,
  capital_moved: (a) => `${a.realm} moves its capital to ${a.city}`,
  city_abandoned: (a) => `${a.city} stands empty (${a.realm})`,
  city_destroyed: (a) => `Only ashes remain of ${a.city}`,
  landmark: (a) => `${a.building} completed! ${a.city} celebrates (${a.realm})`,
  new_era: (a) => `${a.realm} enters a new era: ${a.era}`,
  discovery: (a) => `${a.realm} discovers ${a.tech}`,
  sage: (a) => `Wandering sages speed up research in ${a.realm}`,
  festival: (a) => `A great festival in ${a.city}`,
  gold_rush: (a) => `Gold rush! A rich vein near ${a.city}`,
  herds: (a) => `Wild herds graze near ${a.city}`,
  wanderers: (a) => `Wanderers look for a home: ${a.race}`,
  prosperity: (a) => `A divine gift fills the granaries of ${a.realm}`,
  feast: (a) => `A divine feast in ${a.realm}`,
  // Crowns and heroes
  king_crowned: (a) => `${a.realm} crowns ${a.name} of House ${a.house}`,
  new_dynasty: (a) => `House ${a.old} is no more. House ${a.house} now rules ${a.realm}`,
  royal_wedding: (a) => `A royal wedding: Houses ${a.house} and ${a.other} bind ${a.realm} and ${a.ally}`,
  assassination: (a) => `Assassination! ${a.name}, ruler of ${a.realm}, is dead. ${a.enemy} is suspected`,
  hero_rises: (a) => `A legend is born: ${a.name} of House ${a.house}${a.realm ? ` (${a.realm})` : ""}`,
  hero_died: (a) => `A legend passes: ${a.name}${a.realm ? ` (${a.realm})` : ""}`,
  relic: (a) => `${a.name} of House ${a.house} finds an ancient relic${a.realm ? ` (${a.realm})` : ""}`,
  dragon_slain: (a) => `The dragon is slain! ${a.name} strikes the last blow${a.realm ? ` (${a.realm})` : ""}`,
  dragon_died: () => "The dragon falls dead",
  // Trouble at home
  famine: (a) => `Famine in ${a.realm}`,
  unrest: (a) => `Riots in ${a.city} (${a.realm})`,
  cult: (a) => `A dark cult takes hold of ${a.city}`,
  city_defects: (a) => `${a.city} abandons ${a.old} for ${a.realm}`,
  independence: (a) => `${a.city} declares independence. ${a.old} loses ${plural(a.count, "town", "towns")}, ${a.realm} is born`,
  civil_war: (a) => `Civil war! ${a.realm} breaks away from ${a.old} with ${plural(a.count, "town", "towns")}`,
  realm_fell: (a) => `${a.realm} has fallen. House ${a.house} loses the crown after ${plural(a.years, "year", "years")}`,
  // War
  war_conquest: (a) => `War! ${a.realm} marches on ${a.enemy}${a.city ? `, reaching for ${a.city}` : ""}`,
  war_raid: (a) => `${a.realm} goes raiding in ${a.enemy}`,
  war_revenge: (a) => `Revenge! ${a.realm} wants ${a.city || "its lost land"} back from ${a.enemy}`,
  war_coalition: (a) => `A coalition of ${plural(a.count, "realm", "realms")} led by ${a.realm} rises against mighty ${a.enemy}`,
  joins_war: (a) => `${a.realm} joins the war on the side of ${a.ally}`,
  betrayal: (a) => `Betrayal! ${a.realm} breaks its pact with ${a.enemy}`,
  army_marches: (a) => `An army of ${a.realm} (${a.size}) marches on ${a.city} under ${a.captain}`,
  army_lands: (a) => `${plural(a.size, "warrior", "warriors")} of ${a.realm} land near ${a.city}`,
  ship_lost: (a) => `A ship goes down with ${a.count} aboard${a.realm ? ` (${a.realm})` : ""}`,
  battle: (a) => `Battle near ${a.city}, ${a.dead} dead${sides(a, " against ")}`,
  siege: (a) => `Siege! The army of ${a.realm} stands at the walls of ${a.city} under ${a.captain}`,
  siege_bandits: (a) => `Bandits besiege ${a.city}, led by ${a.captain}`,
  siege_undead: (a) => `The dead stand at the walls of ${a.city}`,
  siege_demons: (a) => `Demons storm ${a.city}`,
  siege_horde: (a) => `A horde besieges ${a.city}, led by ${a.captain}`,
  siege_broken: (a) => `${a.city} breaks the siege (${a.realm})`,
  city_captured: (a) => `${a.realm} captures ${a.city} from ${a.enemy}`,
  city_raided: (a) => `${a.realm} plunders ${a.city} (${a.enemy})`,
  city_raided_bandits: (a) => `Bandits plunder ${a.city}`,
  peace_white: (a) => `${a.realm} and ${a.enemy} make peace with no victor`,
  peace_victory: (a) => `The war is over: ${a.realm} wins and ${a.enemy} pays ${a.gold} gold`,
  // Leagues
  league_founded: (a) => `${a.realm} and ${a.ally} form the league of ${a.league}`,
  league_joined: (a) => `${a.realm} joins the league of ${a.league}`,
  league_left: (a) => `${a.realm} leaves the league of ${a.league}`,
  // Threats and disasters
  horde_sighted: (a) => `A horde on the horizon: ${plural(a.size, "warrior", "warriors")} under ${a.captain}, heading for ${a.city}`,
  horde_lands: (a) => `A horde of ${a.size} lands near ${a.city}`,
  horde_settles: (a) => `The horde seizes ${a.city} and founds ${a.realm}`,
  bandits: (a) => `Bandits head for ${a.city}: ${a.size} strong, led by ${a.captain}`,
  undead_rise: (a) => `The dead rise from their graves near ${a.city}`,
  wolf_pack: (a) => `A wolf pack circles ${a.city}`,
  infernal_rift: (a) => `An infernal rift opens near ${a.city}`,
  dragon_wakes: () => "A dragon wakes!",
  dragon_raid: (a) => `The dragon attacks ${a.city}`,
  plague: (a) => `Plague in ${a.city}`,
  wildfire: (a) => `Wildfire near ${a.city}`,
  eruption: () => "A volcano erupts!",
  earthquake: () => "The ground shakes and splits",
  tornado: () => "A tornado tears across the land",
  meteor: () => "A meteor falls from the sky",
  nuke: () => "A mushroom cloud blots out the sky",
  tsar: () => "The tsar bomb! The world holds its breath",
  // Signs in the sky
  omen_comet: () => "A comet in the sky. Kings read war in it",
  omen_long_winter: () => "The long winter comes. Fields fall silent",
  omen_golden_harvest: () => "Golden harvest! The fields bend under the grain",
  omen_black_sun: () => "A black sun. The dead rest uneasily",
  omen_aurora: () => "An aurora over the world. Minds grow clear",
  omen_red_moon: () => "The red moon stirs the beasts",
  omen_great_drought: () => "The great drought. The woods wait for a spark",
  omen_starfall: () => "Stars are falling! Meteors rich in ore come down",
};

/** The two sides of a battle, as far as they had names. */
function sides(a: Args, between: string): string {
  const named = [a.realm, a.enemy].filter((name) => name);
  return named.length > 0 ? ` (${named.join(between)})` : "";
}

/** Tell an event in the given language; null when it has no sentence. */
export function tellEvent(table: Readonly<Record<string, Sentence>>, key: string, args: EventArgs, words: EventWords): string | null {
  const sentence = table[key];
  if (!sentence) return null;
  const spoken: Args = {};
  for (const [name, value] of Object.entries(args)) spoken[name] = String(value);
  if (spoken.building) spoken.building = words.building(spoken.building);
  if (spoken.race) spoken.race = words.people(spoken.race);
  if (spoken.tech) spoken.tech = words.tech(spoken.tech);
  if (spoken.era) spoken.era = words.era(Number(spoken.era));
  return sentence(spoken);
}
