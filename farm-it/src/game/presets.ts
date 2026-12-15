import type { ScriptPreset } from './types.ts';

export const CAMPAIGN_STARTER: ScriptPreset = {
  id: 'starter_supplies',
  title: 'Pierwsze siano i drewno',
  summary: 'Zbiera dojrzałe rośliny i zakłada jeden rząd krzewów na drewno.',
  code: `while True:
    if can_harvest():
        harvest()

    if get_pos_x() == 1:
        plant(Entities.Bush)
    elif get_ground_type() == Grounds.Soil and get_entity_type() in [None, Entities.Wilted_Pumpkin]:
        till()

    move(North)
    if get_pos_y() == 0:
        move(East)`,
};

export const SINGLE_PUMPKIN_TRIAL: ScriptPreset = {
  id: 'single_pumpkin',
  title: 'Pojedyncza dynia',
  summary: 'Uprawia jedną dynię w rogu pola i zbiera ją po dojrzeniu.',
  code: `while get_pos_x() != 0:
    move(West)
while get_pos_y() != 0:
    move(South)

while True:
    if can_harvest():
        harvest()
    if get_ground_type() != Grounds.Soil:
        till()
    if num_items(Items.Carrot) >= 2 or get_entity_type() == Entities.Pumpkin:
        if get_water() < 0.30:
            use_item(Items.Water)
        if get_water() >= 0.16 and get_entity_type() != Entities.Pumpkin:
            plant(Entities.Pumpkin)`,
};

export const SCRIPT_PRESETS: ScriptPreset[] = [
  CAMPAIGN_STARTER,
  {
    id: 'starter_mix',
    title: 'Siano, drewno i marchew',
    summary: 'Po odblokowaniu marchwi dzieli pole między trzy uprawy i podlewa marchew, gdy jest woda.',
    code: `# Powtarzające się kolumny: siano, drewno, marchew.
change_hat(Hats.Straw_Hat)

while True:
    if can_harvest():
        harvest()

    x = get_pos_x() % 3

    if x == 0 and get_ground_type() == Grounds.Soil and get_entity_type() in [None, Entities.Wilted_Pumpkin]:
        till()
    elif x == 1:
        plant(Entities.Bush)
    elif x == 2:
        if get_ground_type() != Grounds.Soil:
            till()
        plant(Entities.Carrot)
        if get_entity_type() == Entities.Carrot and get_water() < 0.35 and num_items(Items.Water) > 0:
            use_item(Items.Water)

    move(North)
    if get_pos_y() == 0:
        move(East)`,
  },
  {
    id: 'hay_loop',
    title: 'Szybkie Zbiory Siana',
    summary: 'Prosta pętla do szybkiego zbierania Siana na start.',
    code: `# Najprostszy automat do zbioru Siana
while True:
    if can_harvest():
        harvest()
    if get_ground_type() == Grounds.Soil and get_entity_type() in [None, Entities.Wilted_Pumpkin]:
        till()
    move(North)
    if get_pos_y() == 0:
        move(East)`,
  },
  {
    id: 'checkerboard_trees',
    title: 'Szachownica Drzew i Marchewek',
    summary: 'Drzewa w szachownicy (bez sąsiadów!) + marchewki na polach pomiędzy.',
    code: `# Drzewa rosną szybciej, gdy nie stykają się bokami!
# Wymaga odblokowania: Entities.Tree
def tend_tile():
    if can_harvest():
        harvest()
    x = get_pos_x()
    y = get_pos_y()
    if (x + y) % 2 == 0:
        plant(Entities.Tree)
    else:
        if get_ground_type() != Grounds.Soil:
            till()
        plant(Entities.Carrot)
    if get_water() < 0.4 and num_items(Items.Water) > 0:
        use_item(Items.Water)

while True:
    for i in range(get_world_size()):
        tend_tile()
        move(North)
    move(East)`,
  },
  {
    id: 'mega_pumpkins',
    title: 'Pierwsza grządka dyń',
    summary: 'Podlewa i dosiewa zwiędłe dynie, a gotową grządkę 2×2 zbiera jednym ruchem.',
    code: `# Cztery pola 2×2 w rogu. Zacznij z co najmniej 8 marchewkami.
while get_pos_x() != 0:
    move(West)
while get_pos_y() != 0:
    move(South)

while True:
    if get_pumpkin_area() >= 4:
        harvest()

    for step in range(4):
        if get_entity_type() != Entities.Pumpkin:
            if can_harvest():
                harvest()
            if get_ground_type() != Grounds.Soil:
                till()
            if num_items(Items.Carrot) >= 2:
                if get_water() < 0.30:
                    use_item(Items.Water)
                if get_water() >= 0.16:
                    plant(Entities.Pumpkin)
        elif not can_harvest() and get_water() < 0.30:
            use_item(Items.Water)

        if step == 0:
            move(North)
        elif step == 1:
            move(East)
        elif step == 2:
            move(South)
        else:
            move(West)`,
  },
  {
    id: 'cactus_sort',
    title: 'Sortowanie Kaktusów (Bubble Sort)',
    summary: 'Sadzi kaktusy i sortuje je rosnąco za pomocą swap() po bonus.',
    code: `# Każdy kaktus kosztuje 1 dynię. Pracuj po jednym wierszu.
while True:
    while get_pos_x() != 0:
        move(West)
    size = get_world_size()
    for col in range(size):
        if get_entity_type() != Entities.Cactus and num_items(Items.Pumpkin) > 0:
            if can_harvest():
                harvest()
            if get_ground_type() != Grounds.Soil:
                till()
            plant(Entities.Cactus)
        move(East)

    swapped = True
    while swapped:
        swapped = False
        for col in range(size - 1):
            cactus = get_entity_type() == Entities.Cactus
            a = measure()
            move(East)
            if cactus and get_entity_type() == Entities.Cactus and a > measure():
                swap(West)
                swapped = True
        move(East)

    for col in range(size):
        if get_entity_type() == Entities.Cactus and can_harvest():
            harvest()
        move(East)
    move(North)`,
  },
  {
    id: 'botanical_garden',
    title: 'Ogród Wszystkich Upraw',
    summary: 'Sadzi w pasach wszystkie 7 gatunków roślin na dowolnym rozmiarze pola.',
    code: `# Pasami sadzi wszystkie 7 gatunków roślin!
# Włącz Tryb Piaskownicy dla pełnej kolekcji
crops = [
    Entities.Grass,
    Entities.Bush,
    Entities.Tree,
    Entities.Carrot,
    Entities.Pumpkin,
    Entities.Sunflower,
    Entities.Cactus
]

while True:
    if can_harvest():
        harvest()
    x = get_pos_x()
    y = get_pos_y()
    target = crops[x % len(crops)]
    if target == Entities.Tree and (x + y) % 2 == 1:
        target = Entities.Carrot
    if target in [Entities.Carrot, Entities.Pumpkin, Entities.Sunflower, Entities.Cactus]:
        if get_ground_type() != Grounds.Soil:
            till()
    else:
        if get_ground_type() == Grounds.Soil:
            till()
    plant(target)
    move(North)
    if get_pos_y() == 0:
        move(East)`,
  },
  {
    id: 'megafarm_swarm',
    title: 'Rój Dronów — Megafarma (spawn_drone)',
    summary: 'Wypuszcza rój równoległych dronów, z których każdy obsługuje własną kolumnę!',
    code: `# Megafarma: wiele dronów pracuje jednocześnie!
# Każdy dron pilnuje swojej kolumny, zbiera i sadzi.
crops = [
    Entities.Grass,
    Entities.Bush,
    Entities.Tree,
    Entities.Carrot,
    Entities.Pumpkin,
    Entities.Sunflower,
    Entities.Cactus
]
hats = [Hats.Straw_Hat, Hats.Wizard_Hat, Hats.Crown, Hats.Traffic_Cone]

def column_worker():
    col = get_pos_x()
    change_hat(hats[col % len(hats)])
    while True:
        if can_harvest():
            harvest()
        y = get_pos_y()
        target = crops[col % len(crops)]
        if target == Entities.Tree and (col + y) % 2 == 1:
            target = Entities.Carrot
        if target in [Entities.Carrot, Entities.Pumpkin, Entities.Sunflower, Entities.Cactus]:
            if get_ground_type() != Grounds.Soil:
                till()
        else:
            if get_ground_type() == Grounds.Soil:
                till()
        plant(target)
        if get_water() < 0.45 and num_items(Items.Water) > 0:
            use_item(Items.Water)
        move(North)

size = get_world_size()
target_drones = min(size, max_drones())
for i in range(target_drones - 1):
    spawn_drone(column_worker)
    move(East)

# Główny dron obsługuje ostatnią kolumnę!
column_worker()`,
  },
];

export interface ApiDocEntry {
  sig: string;
  desc: string;
  group: 'Ruch i Akcje' | 'Czujniki' | 'Stałe';
}

export const API_DOCS: ApiDocEntry[] = [
  { sig: 'move(North | South | East | West)', desc: 'Przesuwa drona o 1 pole (zawija się na krawędziach).', group: 'Ruch i Akcje' },
  { sig: 'harvest()', desc: 'Zbiera dojrzałą roślinę na bieżącym polu i dodaje plony do zapasów.', group: 'Ruch i Akcje' },
  { sig: 'plant(Entities.X)', desc: 'Sadzi roślinę (Grass, Bush, Tree, Carrot, Pumpkin, Sunflower, Cactus).', group: 'Ruch i Akcje' },
  { sig: 'till()', desc: 'Po odblokowaniu marchwi przełącza trawę (Grassland) i zaoraną ziemię (Soil).', group: 'Ruch i Akcje' },
  { sig: 'use_item(Items.Water)', desc: 'Po odblokowaniu kondensatora zużywa 1 wodę i dodaje 35 punktów procentowych wilgotności. Użyj get_water() < 0.35, aby podlewać suche pola.', group: 'Ruch i Akcje' },
  { sig: 'spawn_drone(funkcja)', desc: 'Wypuszcza dodatkowego drona wykonującego podaną funkcję równolegle!', group: 'Ruch i Akcje' },
  { sig: 'has_finished(dron) / wait_for(dron)', desc: 'Sprawdza lub czeka, aż wypuszczony dron zakończy swoje zadanie.', group: 'Ruch i Akcje' },
  { sig: 'swap(kierunek)', desc: 'Po odblokowaniu kaktusów zamienia rośliny na bieżącym i sąsiednim polu.', group: 'Ruch i Akcje' },
  { sig: 'change_hat(Hats.X)', desc: 'Zakłada dronowi czapkę 3D (Straw_Hat, Wizard_Hat, Traffic_Cone, Crown).', group: 'Ruch i Akcje' },
  { sig: 'do_a_flip()', desc: 'Wykonuje jedną beczkę drona na polecenie skryptu.', group: 'Ruch i Akcje' },
  { sig: 'clear()', desc: 'Przywraca trawę na całej farmie i ustawia głównego drona na (0, 0).', group: 'Ruch i Akcje' },
  { sig: 'can_harvest()', desc: 'Zwraca True, jeśli roślina pod dronem jest gotowa do zbioru.', group: 'Czujniki' },
  { sig: 'get_pos_x() / get_pos_y()', desc: 'Zwraca bieżącą współrzędną X lub Y aktywnego drona.', group: 'Czujniki' },
  { sig: 'get_pumpkin_area()', desc: 'Zwraca 0 bez dojrzałej dyni, 1 dla pojedynczej i liczbę pól dla połączonej. Grządka 2×2 zwraca 4.', group: 'Czujniki' },
  { sig: 'get_pumpkin_time()', desc: 'Zwraca sekundy do zwiędnięcia lub None, gdy odliczanie jeszcze się nie zaczęło. Cała połączona dynia ma jeden zegar.', group: 'Czujniki' },
  { sig: 'num_drones() / max_drones()', desc: 'Zwraca aktualną oraz maksymalną liczbę dronów na farmie.', group: 'Czujniki' },
  { sig: 'get_world_size()', desc: 'Zwraca szerokość boku farmy (od 3 aż do 30).', group: 'Czujniki' },
  { sig: 'get_ground_type()', desc: 'Zwraca Grounds.Grassland lub Grounds.Soil.', group: 'Czujniki' },
  { sig: 'get_entity_type()', desc: 'Zwraca typ rośliny na polu lub None.', group: 'Czujniki' },
  { sig: 'get_water()', desc: 'Zwraca poziom nawodnienia pola od 0.0 do 1.0.', group: 'Czujniki' },
  { sig: 'measure()', desc: 'Zwraca liczbę płatków słonecznika (7–15) lub wysokość kaktusa (0–9).', group: 'Czujniki' },
  { sig: 'num_items(Items.X)', desc: 'Zwraca liczbę sztuk danego surowca w magazynie.', group: 'Czujniki' },
  { sig: 'Entities / Grounds / Items / Hats', desc: 'Stałe: Entities.Carrot, Grounds.Soil, Items.Water, Hats.Straw_Hat.', group: 'Stałe' },
];
