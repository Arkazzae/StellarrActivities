/** What the interface reads: a light summary for the top bar, fuller views for open dialogs. */

import type { DiplomacySnapshot, HudSnapshot, KingdomTechView, WorldState } from '../game/types.ts';
import { citiesOf } from './realms.ts';
import { simOf } from './sim.ts';
import { cropFactor, seaFactor } from './sky.ts';
import { TECH_MAP } from './tech.ts';
import { judgeAll } from './wars.ts';

export function createHudSnapshot(world: WorldState): HudSnapshot {
  const sim = simOf(world);
  return {
    year: world.year,
    month: world.month,
    population: sim.people,
    creatureCount: sim.beasts,
    kingdomCount: world.kingdoms.length,
    buildingCount: world.buildings.length,
    totalDeaths: world.totalDeaths,
    totalExplosions: world.totalExplosions,
    weather: world.weather.state,
    omen: world.omen.id,
    crops: Math.round(cropFactor(sim) * 100),
    sea: Math.round(seaFactor(sim) * 100),
    latestEvent: world.events[0] ?? null,
  };
}

export function techView(world: WorldState): KingdomTechView[] {
  return world.kingdoms.map((k) => ({
    id: k.id,
    name: k.name,
    race: k.race,
    color: k.borderColor,
    era: k.era,
    population: k.population,
    wood: Math.floor(k.wood),
    stone: Math.floor(k.stone),
    food: Math.floor(k.food),
    gold: Math.floor(k.gold),
    researchedTechs: k.researchedTechs,
    activeTech: k.activeTech,
    researchProgress: k.researchProgress,
    researchCost: k.activeTech ? TECH_MAP[k.activeTech].cost : 0,
    researchRate: k.researchRate,
    priorityTech: k.priorityTech,
  }));
}

export function diplomacySnapshot(world: WorldState): DiplomacySnapshot {
  const sim = simOf(world);
  judgeAll(sim);
  return {
    kingdoms: world.kingdoms.map((k) => {
      const league = world.alliances.find((a) => a.id === k.allianceId) ?? null;
      return {
        id: k.id,
        name: k.name,
        race: k.race,
        color: k.borderColor,
        era: k.era,
        population: k.population,
        armyCount: k.soldiers,
        diplomacyTrait: k.diplomacyTrait,
        allianceId: k.allianceId,
        allianceName: league?.name ?? null,
        allianceColor: league?.color ?? null,
        wars: k.wars,
        warExhaustion: Math.round(k.warExhaustion),
        cities: citiesOf(sim, k).map((c) => ({
          id: c.id, name: c.name, isCapital: c.isCapital, loyalty: Math.round(c.loyalty), population: c.population, tx: c.tx, ty: c.ty,
        })),
        relations: world.kingdoms
          .filter((o) => o.id !== k.id)
          .map((o) => {
            const relation = k.relations[o.id];
            return {
              otherId: o.id,
              otherName: o.name,
              otherColor: o.borderColor,
              otherRace: o.race,
              opinion: relation.opinion,
              status: relation.status,
              truceUntilYear: relation.truceUntilYear,
              tradeCount: relation.tradeCount,
              factors: relation.factors.map((f) => ({ label: f.label, delta: Math.round(f.delta) })),
            };
          }),
      };
    }),
    alliances: world.alliances,
    activeWars: world.activeWars,
    recentEvents: world.events.slice(0, 24),
  };
}
