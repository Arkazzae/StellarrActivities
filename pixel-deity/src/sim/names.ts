/**
 * Names, made from syllables. Every name is a plain proper noun, so the same
 * world reads the same in every interface language and no sentence has to
 * inflect it.
 */

import type { RaceType, UnitSex } from '../game/types.ts';
import { pick, type Sim } from './sim.ts';

interface Tongue {
  realm: [readonly string[], readonly string[]];
  town: [readonly string[], readonly string[]];
  his: readonly string[];
  hers: readonly string[];
  house: [readonly string[], readonly string[]];
}

const TONGUES: Readonly<Record<RaceType, Tongue>> = {
  humans: {
    realm: [['Aur', 'Val', 'Mar', 'Cast', 'Bel', 'Ros', 'Lor', 'Ever', 'Hal', 'Tor'], ['elia', 'oria', 'mark', 'ovia', 'enna', 'avar', 'wick', 'andia', 'mere', 'onne']],
    town: [['Ash', 'Brook', 'Stone', 'Oak', 'Wester', 'Mill', 'Raven', 'Kings', 'Fair', 'Long', 'Thorn', 'White'], ['ford', 'bury', 'ham', 'ton', 'field', 'haven', 'wall', 'gate', 'stead', 'bridge']],
    his: ['Aldric', 'Marek', 'Borys', 'Roland', 'Henryk', 'Tomas', 'Edwin', 'Leon', 'Oskar', 'Radan', 'Viktor', 'Konrad', 'Milo', 'Jarek'],
    hers: ['Elara', 'Klara', 'Zofia', 'Matylda', 'Helena', 'Irena', 'Rosa', 'Livia', 'Marta', 'Hanna', 'Celia', 'Wanda', 'Ada', 'Nela'],
    house: [['Hart', 'Falk', 'Berg', 'Sten', 'Rod', 'Win', 'Grif', 'Hol', 'Mar', 'Dal'], ['wen', 'mont', 'ric', 'ova', 'ard', 'lund', 'er', 'stein', 'ley', 'ski']],
  },
  elves: {
    realm: [['Syl', 'Ael', 'Lin', 'Ith', 'Cael', 'Nim', 'Sera', 'Thal', 'Eri', 'Fae'], ['vanel', 'oriel', 'ithas', 'anor', 'uviel', 'ameth', 'yra', 'enion', 'essa', 'ovar']],
    town: [['Lira', 'Sela', 'Vael', 'Ona', 'Mith', 'Ily', 'Ara', 'Neth', 'Eola', 'Tiri'], ['nel', 'dris', 'wen', 'lorn', 'thas', 'mir', 'rion', 'veth', 'sil', 'na']],
    his: ['Theron', 'Faelar', 'Caelum', 'Oryn', 'Ilvar', 'Sorel', 'Taren', 'Vaelin', 'Erion', 'Naivar', 'Lethan', 'Imras'],
    hers: ['Lirael', 'Sylwia', 'Aerin', 'Nadiel', 'Ilse', 'Maevra', 'Yselle', 'Tiriel', 'Ollana', 'Senna', 'Eliane', 'Arwel'],
    house: [['Silver', 'Star', 'Dew', 'Moon', 'Leaf', 'Dawn', 'Mist', 'Song'], ['bough', 'fall', 'thorn', 'mere', 'wind', 'glade', 'light', 'veil']],
  },
  dwarves: {
    realm: [['Khar', 'Dur', 'Grom', 'Bar', 'Thol', 'Az', 'Brun', 'Kaz', 'Stor', 'Ulf'], ['grim', 'dak', 'heim', 'ankar', 'mund', 'garth', 'rund', 'olin', 'delve', 'hald']],
    town: [['Iron', 'Deep', 'Grim', 'Copper', 'Anvil', 'Bolder', 'Coal', 'Ember', 'Gran', 'Kel'], ['hold', 'forge', 'delve', 'gate', 'helm', 'mine', 'rock', 'hall', 'barrow', 'dun']],
    his: ['Borin', 'Krag', 'Orin', 'Dolgar', 'Hargun', 'Bram', 'Tordin', 'Skorri', 'Ulfgar', 'Magni', 'Rurik', 'Balgrun'],
    hers: ['Dagna', 'Helga', 'Brunna', 'Sigrun', 'Torva', 'Hilda', 'Runa', 'Ketra', 'Gerda', 'Astrid', 'Mora', 'Inga'],
    house: [['Stone', 'Iron', 'Hammer', 'Gold', 'Oaken', 'Black', 'Rune', 'Ale'], ['beard', 'fist', 'shield', 'vein', 'brow', 'hand', 'heart', 'back']],
  },
  orcs: {
    realm: [['Gor', 'Zug', 'Mok', 'Krag', 'Ur', 'Dra', 'Vor', 'Ghar', 'Skul', 'Bol'], ['gath', 'mok', 'narr', 'thar', 'dush', 'karn', 'rok', 'zhul', 'gash', 'ruk']],
    town: [['Skar', 'Mug', 'Blo', 'Gash', 'Tark', 'Rag', 'Ulg', 'Zor', 'Drok', 'Hur'], ['nak', 'gul', 'dar', 'bur', 'mar', 'zog', 'thul', 'rak', 'gor', 'vash']],
    his: ['Grom', 'Korg', 'Morg', 'Zug', 'Rokhar', 'Thrag', 'Vorgul', 'Skarr', 'Druz', 'Hakka', 'Molog', 'Gashur'],
    hers: ['Shara', 'Draka', 'Urzha', 'Gorza', 'Mokka', 'Zelga', 'Ruka', 'Vashna', 'Orgha', 'Yazga', 'Tarka', 'Kezra'],
    house: [['Skull', 'Blood', 'Bone', 'Ash', 'Thunder', 'Red', 'Wolf', 'Rot'], ['maw', 'claw', 'tusk', 'hide', 'eye', 'jaw', 'horn', 'gut']],
  },
};

function join(sim: Sim, parts: readonly [readonly string[], readonly string[]]): string {
  return pick(sim, parts[0]) + pick(sim, parts[1]);
}

/** A name nobody in `taken` bears yet, as long as the syllables last. */
function unused(make: () => string, taken: (name: string) => boolean): string {
  let name = make();
  for (let i = 0; i < 12 && taken(name); i++) name = make();
  return name;
}

export function realmName(sim: Sim, race: RaceType): string {
  return unused(() => join(sim, TONGUES[race].realm), (name) => sim.world.kingdoms.some((k) => k.name === name));
}

export function townName(sim: Sim, race: RaceType): string {
  return unused(() => join(sim, TONGUES[race].town), (name) => sim.world.cities.some((c) => c.name === name));
}

export function personName(sim: Sim, race: RaceType, sex: UnitSex): string {
  return pick(sim, sex === 'M' ? TONGUES[race].his : TONGUES[race].hers);
}

export function houseName(sim: Sim, race: RaceType): string {
  return join(sim, TONGUES[race].house);
}

const LEAGUES = [
  'Pax Aurea', 'Concordia', 'Foedus Ferreum', 'Unio Magna', 'Liga Borealis', 'Corona Stellarum',
  'Vinculum', 'Amicitia', 'Pactum Maris', 'Fidelitas', 'Liga Rosae', 'Scutum Orbis',
];

export function leagueName(sim: Sim): string {
  return unused(() => pick(sim, LEAGUES), (name) => sim.world.alliances.some((a) => a.name === name));
}
