/**
 * Polish technology, branch and epoch strings, taken from the game
 * definition (names and summaries); the English table is hand-written
 * against it.
 */

export interface TechString { name: string; branch: string; description: string }
export interface BranchString { label: string; accent: string }
export interface EpochString { name: string; shortName: string; roman: string; accent: string; description: string }

export const TECH_PL: Readonly<Record<string, TechString>> = {
  "gathering": { name: "Zbieractwo i Ognisko", branch: "economy", description: "Podstawy przetrwania: ogniska, szałasy i zbieranie jagód oraz drewna." },
  "agriculture": { name: "Rolnictwo", branch: "economy", description: "Odblokowuje pola zbóż oraz wiatraki zwiększające plony osady." },
  "masonry": { name: "Kamieniarstwo", branch: "architecture", description: "Odblokowuje solidne domy, ratusze, kopalnie oraz brukowane drogi." },
  "bronze_working": { name: "Obróbka Brązu", branch: "warfare", description: "Wyposaża wojowników w brązowe miecze i tarcze (+siła i wytrzymałość)." },
  "husbandry": { name: "Hodowla Zwierząt", branch: "economy", description: "Odblokowuje ogrodzone zagrody z owcami, krowami i świniami." },
  "trade_guilds": { name: "Gildie Kupieckie", branch: "economy", description: "Odblokowuje targowiska, statki handlowe i większe spichlerze." },
  "navigation": { name: "Żegluga i Stocznie", branch: "architecture", description: "Odblokowuje stocznie, kutry rybackie oraz transport morski." },
  "fortification": { name: "Fortyfikacje", branch: "architecture", description: "Odblokowuje kamienne wieże strażnicze i wzmacnia mury budynków." },
  "iron_smithing": { name: "Kowalstwo Żelaza", branch: "warfare", description: "Odblokowuje Zbrojownie oraz żelazne i stalowe uzbrojenie wojsk." },
  "naval_warfare": { name: "Flota Desantowa", branch: "warfare", description: "Wzmocnione okręty wojenne i szybsze morskie desanty na wyspy wroga." },
  "grand_granaries": { name: "Królewskie Spichlerze", branch: "economy", description: "+40% plonów z pól i zagród oraz znacznie szybszy przyrost ludności." },
  "grand_architecture": { name: "Wielka Architektura", branch: "architecture", description: "Odblokowuje Marmurowe Akademie i imperialne Cytadele ze złotymi dachami." },
  "mithril_forging": { name: "Kowalstwo Mithrilowe", branch: "warfare", description: "Odblokowuje legendarny oręż z mithrilu i złocone zbroje płytowe." },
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
