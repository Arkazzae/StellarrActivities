import { M, materials, paletteGroups, type Material, type Phase } from './materials.ts';
import { EN } from './materials-en.ts';
import { conducts, melting } from './properties.ts';
import { formatTemperature } from './temperature.ts';
import { lang } from './lang.ts';
import { s } from './i18n.ts';

// Palette logic without the DOM: search, families, swatches and the facts on
// the material card. The panel and the phone sheet both read from here.

// Case- and accent-insensitive key, so "zwir" finds "Żwir" and "lod" finds "Lód".
export function plain(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
}

export interface Family { readonly name: string; index: number; items: Material[] }

// The Polish catalog spells the family keys; paletteGroups carries those names.
const GROUP_KEYS: Record<string, string> = {
  'Sypkie': 'sypkie', 'Ciecze': 'ciecze', 'Stałe': 'stale', 'Gazy i ogień': 'gazy',
  'Elektryczność': 'elektrycznosc', 'Glina i minerały': 'glina', 'Woda i sorbenty': 'woda',
  'Przemiany fazowe': 'przemiany', 'Rośliny': 'rosliny', 'Metale i optyka': 'metale',
  'Hutnictwo': 'hutnictwo', 'Komponenty i pola': 'komponenty', 'Wybuchy': 'wybuchy',
  'Promienie': 'promienie', 'Jądro': 'jadro',
};

export const families: Family[] = paletteGroups.map(([name, items], index) => ({
  index, items: [...items],
  get name() { return (s.families as Record<string, string>)[GROUP_KEYS[name]]; },
}));

// Browsing "Sypkie" shows every powder of the palette, wherever its own
// family is; the assignment (one family per material) stays as it is, so
// search still lists each material once.
const POWDERS = families.flatMap(f => f.items).filter(m => materials[m].phase === 'powder');
export function browse(f: Family): Material[] {
  return families.indexOf(f) === 0 ? POWDERS : f.items;
}

export function familyOf(m: Material): Family {
  return families.find(f => f.items.includes(m)) ?? families[0];
}

// The catalog: every material's engine key and the other words people
// search with (formulas, English, everyday names), compared without accents.
const KEYS = Object.entries(M).sort((a, b) => a[1] - b[1]).map(([key]) => key);
export const keyOf = (m: Material) => KEYS[m];
const ALIASES: Partial<Record<keyof typeof M, string>> = {
  sand: 'sand krzemionka', gravel: 'gravel kamyki', salt: 'nacl salt', water: 'h2o water',
  oil: 'oil ropa', lava: 'magma lava', rock: 'kamien stone', wood: 'wood deska', ice: 'ice h2o',
  steam: 'para wodna steam h2o', smoke: 'smoke', fire: 'fire plomien', brine: 'slona woda nacl',
  glass: 'glass', shards: 'odlamki glass', metal: 'stal steel', battery: 'akumulator zasilanie zrodlo pradu',
  heater: 'heater', insulator: 'izolacja', clay: 'clay', paste: 'clay', pressedPaste: 'clay',
  brick: 'brick', ceramic: 'ceramic porcelana', wax: 'wax swieca', meltedWax: 'wax', sawdust: 'drewno',
  sponge: 'sponge', gel: 'gel', co2: 'dwutlenek wegla carbon dioxide', dryIce: 'co2 dry ice',
  soda: 'gazowana co2 soda', snow: 'snow', rime: 'frost szron', fog: 'fog para', iron: 'fe iron',
  rust: 'rdza rust fe', filings: 'opilki zelaza fe', gold: 'au gold', quartz: 'sio2 krysztal',
  quartzDust: 'sio2', seed: 'seed', plant: 'plant', oxygen: 'o2 oxygen', liquidNitrogen: 'ln2 n2',
  solidNitrogen: 'n2', nitrogen: 'n2 nitrogen', distilled: 'h2o czysta woda', liquidOxygen: 'lox o2',
  ntc: 'termistor czujnik', ptc: 'termistor czujnik', lamp: 'swiatlo zarowka light', filter: 'swiatlo kolor',
  plasma: 'plasma', tungsten: 'w wolfram tungsten', tungstenGrit: 'w', silicon: 'si polprzewodnik',
  nSilicon: 'si polprzewodnik', pSilicon: 'si polprzewodnik', platinum: 'pt elektroda katalizator',
  nobleGas: 'neon argon', coal: 'wegiel c', crushedCoal: 'wegiel c', hydrogen: 'h2 hydrogen',
  gunpowder: 'proch wybuch', thermite: 'termit', switch: 'wylacznik', wire: 'kabel drut',
  photocell: 'czujnik swiatla', wall: 'sciana', grate: 'sito siatka filtr', gravWall: 'oslona ekran',
  gravPump: 'grawitacja', pump: 'kompresor sprezarka', forceEmitter: 'popychacz', tempSensor: 'termometr',
  pressureSensor: 'manometr', cloner: 'zrodlo emiter klonownik', drain: 'odplyw sciek czarna dziura',
  piston: 'tlok', frame: 'rama belka', soil: 'gleba ziemia soil kompost', vine: 'pnacz bluszcz ivy roslina', oilVapour: 'opary oleju gaz gas vapour vapor',
};
// Both languages are always searchable: the polished name, the English one
// and the everyday words people type, compared without accents.
const haystack = (m: Material) => plain([
  materials[m].name, EN[m]?.[0] ?? '', keyOf(m), ALIASES[keyOf(m) as keyof typeof M] ?? '',
].join(' '));
const HAYSTACKS = materials.map((_, m) => haystack(m as Material));
export const matches = (m: Material, query: string) => {
  const q = plain(query.trim());
  return !q || HAYSTACKS[m].includes(q);
};

// Every family with at least one material matching the query.
export function search(query: string): Family[] {
  if (!query.trim()) return families;
  return families
    .map(f => ({ ...f, items: f.items.filter(m => matches(m, query)) }))
    .filter(f => f.items.length);
}

/** The facts on the material card. */
export function describe(m: Material) {
  const def = materials[m];
  const melt = melting[m];
  const electric = m === M.ntc ? s.card.above100 : m === M.ptc ? s.card.below100 : conducts(m, 20) ? s.card.conducts : s.card.insulates;
  return {
    phase: phaseName[def.phase],
    density: decimal(def.density),
    conduct: decimal(def.conduct),
    start: formatTemperature(def.temperature),
    melts: melt ? formatTemperature(Math.round(melt.at)) : null,
    electric,
  };
}

/** Favourites keep the order people starred them in. */
export function toggleFavorite(list: readonly Material[], m: Material): Material[] {
  return list.includes(m) ? list.filter(x => x !== m) : [...list, m];
}

export const paletteSize = families.reduce((n, f) => n + f.items.length, 0);

// A 2×2 pixel swatch from the material's four tones, as one CSS background.
export function swatch(m: Material) {
  const c = materials[m].colors;
  const at = (n: number) => c[Math.min(n, c.length - 1)];
  return `conic-gradient(${at(2)} 0 25%, ${at(1)} 0 50%, ${at(3)} 0 75%, ${at(0)} 0)`;
}

// The family tile: one tone from each of its first four materials.
export function mosaic(f: Family) {
  const c = (n: number) => materials[f.items[Math.min(n, f.items.length - 1)]].colors[2];
  return `conic-gradient(${c(0)} 0 25%, ${c(1)} 0 50%, ${c(2)} 0 75%, ${c(3)} 0)`;
}

// Start temperature, only when it differs from the 20 °C room default.
export function startTemperature(m: Material): string | null {
  const t = materials[m].temperature;
  return t === 20 ? null : formatTemperature(t);
}

export const phaseName: Record<Phase, string> = {
  get empty() { return s.phases.empty; },
  get powder() { return s.phases.powder; },
  get liquid() { return s.phases.liquid; },
  get solid() { return s.phases.solid; },
  get gas() { return s.phases.gas; },
};

// Polish writes decimals with a comma, English with a dot.
export const decimal = (v: number) => String(v).replace('.', lang.get() === 'pl' ? ',' : '.');

// Most recent first, no duplicates, at most `limit` entries.
export function pushRecent(list: readonly Material[], m: Material, limit = 6): Material[] {
  return [m, ...list.filter(x => x !== m)].slice(0, limit);
}

export function materialsCount(n: number) {
  return s.counts.material(n);
}
