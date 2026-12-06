/**
 * Polish power and tab strings extracted from the game definition table.
 * Generated once; edit the English table by hand instead.
 */

export interface PowerString {
  label: string;
  description: string;
  tab: string;
}

export const POWERS_PL: Readonly<Record<string, PowerString>> = {
  "inspect": {
    label: "Inspekcja",
    description: "Kliknij istotę, aby zobaczyć statystyki, cechy i królestwo",
    tab: "main",
  },
  "move_camera": {
    label: "Ręka Boga",
    description: "Przesuwaj kamerę po mapie przeciągając lewym przyciskiem",
    tab: "main",
  },
  "deep_ocean": {
    label: "Ocean",
    description: "Wykop głęboki ocean z warstwami płytkiej wody",
    tab: "world",
  },
  "shallow_water": {
    label: "Rzeka",
    description: "Płytka turkusowa woda i kanały dla statków",
    tab: "world",
  },
  "sand": {
    label: "Piasek",
    description: "Złociste plaże i piaszczyste wydmy",
    tab: "world",
  },
  "grassland": {
    label: "Łąka i Las",
    description: "Żyzna zielona ziemia z bujną trawą",
    tab: "world",
  },
  "savanna": {
    label: "Sawanna",
    description: "Słoneczna złota równina z akacjami",
    tab: "world",
  },
  "jungle": {
    label: "Dżungla",
    description: "Gęsta tropikalna zieleń i palmy",
    tab: "world",
  },
  "snow": {
    label: "Tundra",
    description: "Mroźne śnieżne równiny i ośnieżone sosny",
    tab: "world",
  },
  "corrupted": {
    label: "Skażenie",
    description: "Mroczna fioletowa ziemia umarłych",
    tab: "world",
  },
  "infernal": {
    label: "Piekło",
    description: "Spalona karmazynowa gleba pełna żaru",
    tab: "world",
  },
  "hills": {
    label: "Wzgórza",
    description: "Skaliste wyżyny bogate w kamień",
    tab: "world",
  },
  "mountain": {
    label: "Góry",
    description: "Nieprzebyte szczyty pokryte śniegiem",
    tab: "world",
  },
  "trees": {
    label: "Nasiona",
    description: "Zasadź drzewa dopasowane do biomu",
    tab: "world",
  },
  "ore": {
    label: "Złoto i Ruda",
    description: "Rozrzuć złoża kamienia i złota dla osad",
    tab: "world",
  },
  "road": {
    label: "Droga",
    description: "Wytycz brukowane trakty przyspieszające ruch mieszkańców",
    tab: "world",
  },
  "spawn_humans": {
    label: "Ludzie",
    description: "Wszechstronni budowniczowie zamków i statków",
    tab: "civilizations",
  },
  "spawn_elves": {
    label: "Elfy",
    description: "Zwinni łucznicy żyjący w harmonii z lasem",
    tab: "civilizations",
  },
  "spawn_dwarves": {
    label: "Krasnoludy",
    description: "Wytrzymali górnicy i mistrzowie twierdz",
    tab: "civilizations",
  },
  "spawn_orcs": {
    label: "Orki",
    description: "Silni wojownicy budujący obozy wojenne",
    tab: "civilizations",
  },
  "blessing": {
    label: "Błogosław",
    description: "Ulecza istoty i trwale wzmacnia ich moc",
    tab: "civilizations",
  },
  "enlighten": {
    label: "Oświecenie",
    description: "Zsyła natchnienie przyspieszając badania technologii i rozwój epoki",
    tab: "civilizations",
  },
  "feast": {
    label: "Uczta",
    description: "Karmi mieszkańców, regeneruje energię i wywołuje radosne święto",
    tab: "civilizations",
  },
  "prosperity": {
    label: "Dostatek",
    description: "Zapełnia spichlerze i skarbce królestwa surowcami",
    tab: "civilizations",
  },
  "spite": {
    label: "Wojna",
    description: "Wywołuje konflikt zbrojny i wciąga sojuszników do wspólnej wojny",
    tab: "civilizations",
  },
  "peace": {
    label: "Pokój",
    description: "Kończy wojny, podpisuje rozejm i przywraca pokój w regionie",
    tab: "civilizations",
  },
  "alliance": {
    label: "Sojusz",
    description: "Łączy wybrane królestwo w sojusz obronno-wojenny z przyjaznym sąsiadem",
    tab: "civilizations",
  },
  "rebellion": {
    label: "Bunt",
    description: "Wznieca bunt miasta i wywołuje wojnę domową w królestwie",
    tab: "civilizations",
  },
  "found_city": {
    label: "Miasto",
    description: "Zakłada nowe miasto kolonijne najbliższego królestwa z drogą i osadnikami",
    tab: "civilizations",
  },
  "madness": {
    label: "Szaleństwo",
    description: "Zmusza istoty do atakowania każdego w pobliżu",
    tab: "civilizations",
  },
  "spawn_sheep": {
    label: "Owca",
    description: "Spokojne stado pasące się na łąkach i w zagrodach",
    tab: "creatures",
  },
  "spawn_cow": {
    label: "Krowa",
    description: "Bydło hodowlane dające dużo żywności i mleka w zagrodach",
    tab: "creatures",
  },
  "spawn_pig": {
    label: "Świnia",
    description: "Zwinne zwierzę gospodarskie szybko rozmnażające się w zagrodach",
    tab: "creatures",
  },
  "spawn_wolf": {
    label: "Wilk",
    description: "Szybki drapieżnik polujący w lasach",
    tab: "creatures",
  },
  "spawn_bear": {
    label: "Niedźwiedź",
    description: "Potężna dzika bestia leśna",
    tab: "creatures",
  },
  "spawn_dragon": {
    label: "Smok",
    description: "Latający kolos ziejący niszczycielskim ogniem",
    tab: "creatures",
  },
  "spawn_demon": {
    label: "Demon",
    description: "Ognisty potwór podpalający wszystko wokół",
    tab: "creatures",
  },
  "spawn_skeleton": {
    label: "Szkielet",
    description: "Nieumarły łucznik polujący na żywych",
    tab: "creatures",
  },
  "spawn_zombie": {
    label: "Zombie",
    description: "Zaraża pokonanych mieszkańców plagą nieumarłych",
    tab: "creatures",
  },
  "rain": {
    label: "Deszcz",
    description: "Gasi pożary, nawadnia glebę i przyspiesza wzrost lasu",
    tab: "nature",
  },
  "rain_cloud": {
    label: "Chmura Deszczu",
    description: "Przywołuje dryfującą chmurę burzową",
    tab: "nature",
  },
  "snow_cloud": {
    label: "Śnieżyca",
    description: "Chmura zamrażająca ląd i zamieniająca go w tundrę",
    tab: "nature",
  },
  "acid_cloud": {
    label: "Kwaśna Chmura",
    description: "Rozpuszcza roślinność i rani istoty poniżej",
    tab: "nature",
  },
  "lava": {
    label: "Lawa",
    description: "Rozgrzana magma; w kontakcie z wodą zastyga w kamień",
    tab: "nature",
  },
  "volcano": {
    label: "Wulkan",
    description: "Czynny stożek wulkaniczny cyklicznie wyrzucający lawę",
    tab: "nature",
  },
  "lightning": {
    label: "Piorun",
    description: "Potężne wyładowanie podpalające cel i tworzące krater",
    tab: "nature",
  },
  "tornado": {
    label: "Tornado",
    description: "Niszczycielski wir rozrywający ziemię i porywający jednostki",
    tab: "nature",
  },
  "earthquake": {
    label: "Trzęsienie",
    description: "Rozrywa kontynent wypiętrzając skaliste szczeliny",
    tab: "nature",
  },
  "fire": {
    label: "Ogień",
    description: "Podpala lasy, domy oraz ładunki TNT",
    tab: "destruction",
  },
  "tnt": {
    label: "TNT",
    description: "Ładunek wybuchowy reagujący łańcuchowo na ogień",
    tab: "destruction",
  },
  "grenade": {
    label: "Granat",
    description: "Precyzyjny wybuch niszczący budynki i zieleń",
    tab: "destruction",
  },
  "meteor": {
    label: "Meteoryt",
    description: "Płonący głaz z nieba wybijający głęboki krater",
    tab: "destruction",
  },
  "nuke": {
    label: "Bomba Atomowa",
    description: "Grzyb atomowy, fala uderzeniowa i wypalony krater",
    tab: "destruction",
  },
  "tsar": {
    label: "Car Bomba",
    description: "Kataklizmiczna eksplozja zmieniająca linię brzegową",
    tab: "destruction",
  },
  "life_eraser": {
    label: "Gumka Życia",
    description: "Natychmiast usuwa istoty w obszarze pędzla",
    tab: "destruction",
  },
};

export interface TabString {
  label: string;
  hotkey: string;
  accent: string;
}

export const TABS_PL: Readonly<Record<string, TabString>> = {
  "main": { label: "Główna", hotkey: "1", accent: "#f7c948" },
  "world": { label: "Świat", hotkey: "2", accent: "#68c149" },
  "civilizations": { label: "Cywilizacje", hotkey: "3", accent: "#4ba3ff" },
  "creatures": { label: "Stworzenia", hotkey: "4", accent: "#f4a261" },
  "nature": { label: "Natura", hotkey: "5", accent: "#38bdf8" },
  "destruction": { label: "Zniszczenie", hotkey: "6", accent: "#ef4444" },
};
