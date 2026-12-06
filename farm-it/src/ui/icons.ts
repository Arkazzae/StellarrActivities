import type { ItemType } from '../game/types.ts';

/** Nazwy 33 ikon webp w src/assets/branding/icons/ (port FarmIcons.tsx). */
export type FarmIconName =
  | 'sprout' | 'island' | 'play' | 'book' | 'gear' | 'compass' | 'code' | 'speaker' | 'close'
  | 'hay' | 'wood' | 'carrot' | 'pumpkin' | 'power' | 'cactus' | 'water' | 'shovel' | 'shears'
  | 'watering' | 'pause' | 'stop' | 'reset' | 'arrow' | 'step' | 'tech' | 'lock' | 'check'
  | 'swarm' | 'compost' | 'muted' | 'bush' | 'tree' | 'sunflower';

const ICON_URLS: Record<string, string> = import.meta.glob<string>('../assets/branding/icons/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

const ICON_PREFIX = '../assets/branding/icons/';

function iconUrl(name: FarmIconName): string {
  const url = ICON_URLS[`${ICON_PREFIX}${name}.webp`];
  if (!url) throw new Error(`Brak ikony: ${name}`);
  return url;
}

/** Logo ekranu tytułowego (port TitleOverlay.tsx line 100). */
export const FARM_IT_LOGO_URL: string = new URL('../assets/branding/farm-it-logo.webp', import.meta.url).href;

export const ITEM_LABELS_PL: Record<ItemType, string> = {
  Hay: 'Siano',
  Wood: 'Drewno',
  Carrot: 'Marchew',
  Pumpkin: 'Dynie',
  Power: 'Moc',
  Cactus: 'Kaktus',
  Water: 'Woda',
};

export const RESOURCE_ICONS: Record<ItemType, FarmIconName> = {
  Hay: 'hay',
  Wood: 'wood',
  Carrot: 'carrot',
  Pumpkin: 'pumpkin',
  Power: 'power',
  Cactus: 'cactus',
  Water: 'water',
};

/** Buduje <img> ikony — 1:1 z FarmIcon: alt="", aria-hidden, draggable=false. */
export function farmIcon(name: FarmIconName, size = 16, className?: string): HTMLImageElement {
  const img = document.createElement('img');
  img.src = iconUrl(name);
  img.width = size;
  img.height = size;
  if (className) img.className = className;
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.draggable = false;
  return img;
}
