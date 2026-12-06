/**
 * Polish technology, branch and epoch strings from the game definition.
 * Generated once; the English table is hand-written against it.
 */

export interface TechString { name: string; branch: string; description: string }
export interface BranchString { label: string; accent: string }
export interface EpochString { name: string; shortName: string; roman: string; accent: string; description: string }

export const TECH_PL: Readonly<Record<string, TechString>> = {
  "gathering": { name: "Zbieractwo i Ognisko", branch: "economy", description: "" },
  "agriculture": { name: "Rolnictwo", branch: "economy", description: "" },
  "masonry": { name: "Kamieniarstwo", branch: "architecture", description: "" },
  "bronze_working": { name: "Obróbka Brązu", branch: "warfare", description: "" },
  "husbandry": { name: "Hodowla Zwierząt", branch: "economy", description: "" },
  "trade_guilds": { name: "Gildie Kupieckie", branch: "economy", description: "" },
  "navigation": { name: "Żegluga i Stocznie", branch: "architecture", description: "" },
  "fortification": { name: "Fortyfikacje", branch: "architecture", description: "" },
  "iron_smithing": { name: "Kowalstwo Żelaza", branch: "warfare", description: "" },
  "naval_warfare": { name: "Flota Desantowa", branch: "warfare", description: "" },
  "grand_granaries": { name: "Królewskie Spichlerze", branch: "economy", description: "" },
  "grand_architecture": { name: "Wielka Architektura", branch: "architecture", description: "" },
  "mithril_forging": { name: "Kowalstwo Mithrilowe", branch: "warfare", description: "" },
};

export const BRANCHES_PL: Readonly<Record<string, BranchString>> = {
  "economy": { label: "Gospodarka", accent: "#4ade80" },
  "architecture": { label: "Budownictwo", accent: "#60a5fa" },
  "warfare": { label: "Wojna i Kowalstwo", accent: "#f87171" },
};

export const EPOCHS_PL: Readonly<Record<number, EpochString>> = {
  1: { name: "Epoka Kamienia", shortName: "Kamień", roman: "I", accent: "#d6b48c", description: "Drewniane szałasy, ogniska i proste narzędzia z drewna oraz kamienia." },
  2: { name: "Epoka Brązu", shortName: "Brąz", roman: "II", accent: "#f59e0b", description: "Uprawy zbóż, zagrody hodowlane, kamieniarstwo i pierwsze brązowe ostrza." },
  3: { name: "Epoka Żelaza", shortName: "Żelazo", roman: "III", accent: "#cbd5e1", description: "Murowane grody, kuźnie zbrojmistrzów, wieże strażnicze i okręty desantowe." },
  4: { name: "Epoka Złota", shortName: "Złoto", roman: "IV", accent: "#fde047", description: "Marmurowe akademie, potężne cytadele imperialne oraz oręż z mithrilu." },
};
