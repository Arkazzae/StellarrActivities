/**
 * English technology, branch and epoch strings, written against the Polish
 * table extracted from the game definition.
 */

import type { BranchString, EpochString, TechString } from "./tech-pl.ts";

export const TECH_EN: Readonly<Record<string, TechString>> = {
  gathering: { name: "Gathering & Hearth", branch: "economy", description: "Berry patches, stone tools and the first campfire." },
  agriculture: { name: "Agriculture", branch: "economy", description: "Tilled fields turn wild grass into reliable harvests." },
  masonry: { name: "Masonry", branch: "architecture", description: "Cut stone replaces timber for walls and workshops." },
  bronze_working: { name: "Bronze Working", branch: "warfare", description: "Smelted bronze sharpens tools, weapons and hulls." },
  husbandry: { name: "Animal Husbandry", branch: "economy", description: "Pens turn wild herds into wool, milk and meat." },
  trade_guilds: { name: "Trade Guilds", branch: "economy", description: "Organized caravans multiply the kingdom's wealth." },
  navigation: { name: "Sailing & Shipyards", branch: "architecture", description: "Harbours and hulls open the sea lanes." },
  fortification: { name: "Fortifications", branch: "warfare", description: "Ramps and towers make a city hard to take." },
  iron_smithing: { name: "Iron Smithing", branch: "warfare", description: "Iron arms and tools raise every craft a tier." },
  naval_warfare: { name: "Naval Warfare", branch: "warfare", description: "War galleys project power across the water." },
  grand_granaries: { name: "Royal Granaries", branch: "economy", description: "State stores feed the realm through famine." },
  grand_architecture: { name: "Grand Architecture", branch: "architecture", description: "Monumental halls define a golden age." },
  mithril_forging: { name: "Mithril Smithing", branch: "warfare", description: "Legendary metal grants radiant arms and armor." },
};

export const BRANCHES_EN: Readonly<Record<string, BranchString>> = {
  economy: { label: "Economy", accent: "#4ade80" },
  architecture: { label: "Construction", accent: "#60a5fa" },
  warfare: { label: "War & Smithing", accent: "#f87171" },
};

export const EPOCHS_EN: Readonly<Record<number, EpochString>> = {
  1: { name: "Stone Age", shortName: "Stone", roman: "I", accent: "#d6b48c", description: "Wooden shelters, hearths and simple wood and stone tools." },
  2: { name: "Bronze Age", shortName: "Bronze", roman: "II", accent: "#e8a33d", description: "Bronze tools, early towns and the first workshops." },
  3: { name: "Iron Age", shortName: "Iron", roman: "III", accent: "#b8c4d0", description: "Iron arms, stone keeps and organized armies." },
  4: { name: "Golden Age", shortName: "Gold", roman: "IV", accent: "#fde047", description: "Grand halls, radiant gear and imperial ambition." },
};