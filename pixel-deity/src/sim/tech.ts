/** The tree of discoveries, the four epochs, and what a realm needs to move along them. */

import type { BuildingKind, EpochLevel, Kingdom, ResourceType, TechBranch, TechId } from '../game/types.ts';

export interface TechDefinition {
  id: TechId;
  branch: TechBranch;
  era: EpochLevel;
  /** Research points; a village makes about a third of a point a second, a great realm two. */
  cost: number;
  prereqs: TechId[];
  /** Paid once, when the work begins. */
  requiredResources?: Partial<Record<ResourceType, number>>;
  /** Useless without a quay, so landlocked realms skip it. */
  coastal?: boolean;
}

export const TECH_TREE: readonly TechDefinition[] = [
  { id: 'gathering', branch: 'economy', era: 1, cost: 0, prereqs: [] },

  { id: 'agriculture', branch: 'economy', era: 2, cost: 16, prereqs: ['gathering'], requiredResources: { wood: 8, food: 8 } },
  { id: 'masonry', branch: 'architecture', era: 2, cost: 30, prereqs: ['gathering'], requiredResources: { wood: 10, stone: 8 } },
  { id: 'bronze_working', branch: 'warfare', era: 2, cost: 36, prereqs: ['gathering'], requiredResources: { wood: 8, stone: 8 } },
  { id: 'husbandry', branch: 'economy', era: 2, cost: 44, prereqs: ['agriculture'], requiredResources: { wood: 14, food: 12 } },

  { id: 'navigation', branch: 'architecture', era: 3, cost: 70, prereqs: ['masonry'], requiredResources: { wood: 26 }, coastal: true },
  { id: 'trade_guilds', branch: 'economy', era: 3, cost: 96, prereqs: ['agriculture', 'masonry'], requiredResources: { wood: 20, gold: 10 } },
  { id: 'fortification', branch: 'architecture', era: 3, cost: 110, prereqs: ['masonry'], requiredResources: { stone: 24, gold: 8 } },
  { id: 'iron_smithing', branch: 'warfare', era: 3, cost: 120, prereqs: ['bronze_working', 'masonry'], requiredResources: { stone: 24, gold: 12 } },
  { id: 'naval_warfare', branch: 'warfare', era: 3, cost: 130, prereqs: ['navigation', 'iron_smithing'], requiredResources: { wood: 30, gold: 14 }, coastal: true },

  { id: 'grand_granaries', branch: 'economy', era: 4, cost: 210, prereqs: ['trade_guilds', 'husbandry'], requiredResources: { food: 40, gold: 24 } },
  { id: 'grand_architecture', branch: 'architecture', era: 4, cost: 260, prereqs: ['fortification', 'trade_guilds'], requiredResources: { stone: 40, gold: 30 } },
  { id: 'mithril_forging', branch: 'warfare', era: 4, cost: 320, prereqs: ['iron_smithing', 'grand_architecture'], requiredResources: { stone: 40, gold: 40 } },
];

export const TECH_MAP = Object.fromEntries(TECH_TREE.map((tech) => [tech.id, tech])) as Record<TechId, TechDefinition>;

/** The discovery a building waits for; the rest can always be raised. */
export const BUILDING_TECH: Partial<Record<BuildingKind, TechId>> = {
  windmill: 'agriculture',
  pasture: 'husbandry',
  house: 'masonry',
  hall: 'masonry',
  mine: 'masonry',
  market: 'trade_guilds',
  port: 'navigation',
  tower: 'fortification',
  armory: 'iron_smithing',
  academy: 'grand_architecture',
  citadel: 'grand_architecture',
};

export function knows(kingdom: Kingdom, tech: TechId): boolean {
  return kingdom.researchedTechs.includes(tech);
}

export function canRaise(kingdom: Kingdom, kind: BuildingKind): boolean {
  const tech = BUILDING_TECH[kind];
  return !tech || knows(kingdom, tech);
}

/** Two discoveries of an age open it; the golden age needs a single great one. */
export function eraOf(techs: readonly TechId[]): EpochLevel {
  const count = [0, 0, 0, 0, 0];
  for (const id of techs) count[TECH_MAP[id]?.era ?? 0]++;
  if (count[4] >= 1) return 4;
  if (count[3] >= 2) return 3;
  if (count[2] >= 2) return 2;
  return 1;
}

export function gearTier(kingdom: Kingdom): number {
  if (knows(kingdom, 'mithril_forging')) return 3;
  if (knows(kingdom, 'iron_smithing')) return 2;
  if (knows(kingdom, 'bronze_working')) return 1;
  return 0;
}

/** Discoveries within reach, their price aside. */
export function openTechs(kingdom: Kingdom, coastal: boolean): TechDefinition[] {
  return TECH_TREE.filter(
    (tech) =>
      !knows(kingdom, tech.id) && (coastal || !tech.coastal) && tech.prereqs.every((id) => knows(kingdom, id)),
  );
}

export function canAfford(kingdom: Kingdom, price: Partial<Record<ResourceType, number>> | undefined): boolean {
  if (!price) return true;
  return (
    kingdom.wood >= (price.wood ?? 0) &&
    kingdom.stone >= (price.stone ?? 0) &&
    kingdom.food >= (price.food ?? 0) &&
    kingdom.gold >= (price.gold ?? 0)
  );
}

export function pay(kingdom: Kingdom, price: Partial<Record<ResourceType, number>> | undefined): void {
  if (!price) return;
  kingdom.wood -= price.wood ?? 0;
  kingdom.stone -= price.stone ?? 0;
  kingdom.food -= price.food ?? 0;
  kingdom.gold -= price.gold ?? 0;
}
