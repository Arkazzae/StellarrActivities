# Jak powstaje klatka Breakwater

[Gra i sterowanie](README.md) · [Kod renderera](src/render.js) · [Materiały WGSL](src/shaders.js)

Wybierz **Free demolition** i pojedź z **Hotel Square** na wschód, za **Fish Market**. Za bramą PORT obejrzyj kałuże pod wózkiem widłowym. W **Settings → Lighting and weather** zmień **After rain** na **Dusk**. Na placu stoczni zobaczysz, jak zmieniają się kierunek cieni, kolor mgły i odbicia lamp. Oba ujęcia poniżej pochodzą z gry.

| After rain | Dusk |
| --- | --- |
| ![Plac stoczni w dzień](../docs/breakwater/dzien.webp) | ![Światła hali o zmierzchu](../docs/breakwater/zmierzch.webp) |

## Od siatki wokseli do obrazu

[Analiza Juana Diego Montoyi](https://juandiegomontoya.github.io/teardown_breakdown.html) pokazuje, jak połączyć zmienną geometrię, widoczność, światło, odbicia i efekty kamery. W Breakwater te zadania są podzielone między symulację w JavaScripcie, materiały WGSL i potok graficzny [Zorza.js 0.7.1](https://github.com/Arkazzae/zorza.js). Mapa, narzędzia, tekstury, shadery i animacje powstały na potrzeby tej gry.

| Etap | Rozwiązanie w Breakwater |
| --- | --- |
| Widoczność powierzchni | [Świat](src/world.js) przechowuje identyfikatory materiałów nad ziemią w siatce **1920 × 1152 × 160 wokseli** (X × Z × Y). Obejmuje ona 240 × 144 m terenu i morza oraz 20 m wysokości. [Generator siatki](src/mesh.js) odrzuca zakryte ściany i łączy sąsiadujące prostokąty o zgodnym materiale, normalnych i oświetleniu. |
| Edycja w czasie gry | Fragment ma bok 32 wokseli, czyli 4 m. Siatka dzieli się na **10 800 fragmentów** (60 × 36 × 5). Przy pierwszej zmianie fragmentu gra zachowuje jego pierwotne komórki na potrzeby restartu. Po wycięciu otworu gra oznacza zmienione fragmenty i sąsiadów na granicach. Jedna transakcja Zorzy podmienia ich geometrię i odpowiadające im części tekstury odbić. Kolejne zmiany czekają w zbiorze do następnej transakcji. |
| Krawędzie i szkło | Normalne na wypukłych narożnikach lekko odchylają się ku sąsiedniej ścianie. Wklęsłe krawędzie zachowują ostry cień. Szyby mają oddzielny zakres indeksów z mieszaniem przezroczystości. Po ich wybiciu pozostają widoczne ściany wewnętrzne. |
| Światło rozproszone | Podczas budowania siatki cztery skośne promienie i pionowy test widoczności nieba dają przybliżony poziom światła. Przesłonięcie narożników jest liczone osobno. Shader pobiera osiem próbek otoczenia, żeby dodać kolor pobliskich ścian i przyciemnić miejsca styku. |
| Słońce i lampy | Trzy kaskady map cieni obejmują plac. Latarka ma własny stożek światła i cień. Oprawy powiązane z wokselami gasną po zniszczeniu ostatniego świecącego elementu. Dodatkowe światła obsługują rozgrzane miejsce i płomienie. |
| Materiały | [Paleta](src/materials.js) ustala kolor bazowy. Shader wylicza między innymi kierunek słojów, spoiny cegieł, ubytki farby i zabrudzenia u podstawy ściany. Chropowatość i metaliczność różnicują blachę, drewno i szkło. |
| Roślinność | [Drzewa](src/trees.js), [ogrody](src/garden.js) i [rośliny nabrzeża](src/dunes.js) powstają z wokseli. Światło rozjaśnia liście od tyłu, zależnie od kierunku słońca i widoczności nieba. Plamki światła przesuwają się po koronie bez zmiany położenia gałęzi. Kora brzozy ma poziome pręgi, a pozostałych drzew pionowe bruzdy. |
| Kamera i obraz końcowy | Pięć promieni wokół celownika wyznacza medianę odległości dla opcjonalnej głębi ostrości. Zorza obsługuje adaptację ekspozycji, mapowanie tonów ACES, AgX lub Neutral, poświatę, winietę, ziarno i TAA tam, gdzie jest dostępne. Interfejs HTML jest rysowany nad sceną. |

### Zmiana jakości w trakcie gry

[Panel ustawień](src/settings.js) przekazuje preferencje do [renderera](src/render.js). [Konfiguracja kamery i efektów](src/graphics.js) uwzględnia możliwości aktywnego urządzenia. Przy zmianie jakości cieni gra wybiera światła rzucające cień. Rozdzielczość map cieni pozostaje stała. Szczegóły ognia, odbić i wody zmieniają się bez przebudowy miasta. Przy mniejszej liczbie cząstek gra ogranicza widoczne odłamki, kurz i opady, zachowując ten sam krok fizyki.

Kiedy bryła się rozpada, jej poprzednia siatka pozostaje widoczna do chwili, gdy silnik opublikuje siatki obu części lub nowy kształt gruzu. Dzięki temu klatka pośrednia podczas przesyłania geometrii do GPU nie pokazuje pustego miejsca.

## Widoczność za ścianą

Zorza sprawdza, czy bryła ograniczająca siatkę przecina pole widzenia kamery. Każdy [fragment mapy](src/mesh.js) ma teraz własny środek. Dzięki temu rozmiar bryły zależy od geometrii fragmentu i pozostaje mały także w odległym rogu miasta.

[Test zasłonięcia](src/occlusion.js) działa na CPU. Dla każdego fragmentu o boku 4 m gra szuka między kamerą a fragmentem przekroju w całości wypełnionego nieprzezroczystymi wokselami. Sprawdza prostokąt obejmujący promienie z całej komórki kamery do wszystkich narożników fragmentu. Dziura o szerokości jednego woksela albo szkło wyklucza dany przekrój. Wynik można zachować przy obrocie kamery w miejscu.

Gra szuka przesłon w zasięgu 32 m i rzadziej próbkuje dalsze warstwy. Może przez to wysłać do rysowania więcej geometrii, ale zasięg widoku pozostaje taki sam. Przy zmianie terenu gra pomija jako przesłony fragmenty czekające na przesłanie do GPU, a po zatwierdzeniu zmian ponownie sprawdza widoczność. Pojazdy, odłamane bryły i gracze pozostają poza tym testem.

[Lokalna poprawka Zorzy 0.7.1](patches/zorzajs@0.7.1.patch) dodaje `scene.setCameraVisible` do wspólnego kodu WebGPU i WebGL 2. Zasłonięty fragment nadal rzuca cienie, uczestniczy w odbiciach i zderzeniach. pnpm nakłada poprawkę podczas instalacji. Porównaj [widok z testem zasłonięcia](http://localhost:5189/) i [widok bez testu](http://localhost:5189/?occlusion=0). W obu wariantach działa odrzucanie poza kadrem.

| Hall 07 przed uderzeniem | Widok przez wyłom |
| --- | --- |
| ![Ściana między oknami hali](../docs/breakwater/sciana.webp) | ![Przez otwór widać kadłub łodzi, lampy i więźbę dachu](../docs/breakwater/wylom.webp) |

## Odbicia i pogoda

[Atlas odbić](src/mesh.js) ma **3072 × 3636 pikseli**. Każdy fragment świata zajmuje kafel **32 × 32 teksele**. W rzędzie mieści się 96 kafli, więc wszystkie fragmenty zajmują 113 rzędów. Pozostałe 20 wierszy tekstury przeznaczono na paletę i pojazd.

Gra wybiera jeden materiał na każde 2 × 2 × 2 woksele. Z fragmentu powstaje więc 16 × 16 × 16 próbek. Cztery kanały RGBA każdego teksela mieszczą cztery indeksy materiałów z kolejnych warstw wysokości. Indeks zero oznacza powietrze.

[Shader](src/shaders.js) wybiera kanał na podstawie wysokości i pobiera kolor oraz informację o emisji z osobnego wiersza palety. Promienie z mokrego betonu, szyb i wybranych metali mogą trafić w budynek poza kadrem. Po rozbiórce gra przesyła do atlasu tylko zmienione kafle.

Osobny pas atlasu mieści **jeden pojazd** w pełnej rozdzielczości. [Renderer](src/render.js) wybiera pojazd prowadzony przez gracza. Kiedy gracz idzie pieszo, do atlasu trafia pojazd najbliższy kamerze w płaszczyźnie XZ. Pozostałe auta są widoczne w scenie, ale brakuje ich w odbiciach. Shader przelicza promień do układu lokalnego pojazdu i porównuje odległość trafienia z odległością do zabudowy. Ruch wymaga jedynie zmiany pozycji i kąta. Zmiana pojazdu albo uszkodzenie jego karoserii wymaga aktualizacji pasa atlasu.

Na placu kałuże zmieniają barwę i chropowatość betonu. W deszczu zachodzące na siebie kręgi odkształcają odbicie. [Emitery opadów](src/weather.js) sprawdzają osłonę nad graczem i miejscem powstania kropli lub płatków. Na morzu dwie warstwy fal zmieniają normalne, a pozycja słońca wyznacza smugę światła.

![Kabina wózka odbita na mokrej płycie](../docs/breakwater/wozek.webp)

## Linia brzegowa i odległe wybrzeże

Zachodni brzeg parku ma jeden wspólny obrys. Funkcja [`shore(z)`](src/geography.js) wyznacza współrzędną X co 25 cm wzdłuż osi Z i zaokrągla ją do szerokości woksela, czyli 12,5 cm. Korzystają z niej mapa, testy granic lądu i [generator plaży](src/coast.js). Górna krawędź plaży leży na poziomie drogi. Poniżej pięć stopni o szerokości 25 cm i wysokości 16 cm schodzi do morza. Dzięki temu widoczna krawędź terenu pokrywa się z granicą ruchu.

Na wschodzie południowa część [nabrzeża](src/waterfront.js) kończy się 205 m od początku siatki. Północne 48 m zajmuje stocznia sięgająca 240 m w głąb zatoki. [Geometria drogi](src/geography.js) wyznacza łuk od bramy, zwężenie przy magazynie i dwa łuki o promieniu 7,75 m za kliniką. [Shader nawierzchni](src/shaders.js) odtwarza je z tych samych wymiarów i dodaje ślady kół, linie ustąpienia pierwszeństwa oraz żółte oznaczenia stref przeładunku.

[Generator otoczenia](src/extension.js) przedłuża teren o **20 m**. Na [północy](src/north-extension.js) stoją sklepy, zajezdnia, wiadukt i młyn. Na [południu](src/south-extension.js) ulice biegną między warsztatami i zabudową mieszkalną. Na [zachodzie](src/west-extension.js) szlak prowadzi do lasu, a na wyspie stoi latarnia. Na [wschodzie](src/east-extension.js) widać terminal kontenerowy, prom i kutry.

Przy ładowaniu gry generator zapisuje komórki o boku 12,5 cm w tymczasowych blokach. Zakładka o szerokości jednej komórki pozwala usunąć wewnętrzne ściany i obliczyć zacienienie narożników na łączeniach. Gra scala płaskie powierzchnie o tym samym materiale i oświetleniu, a następnie zwalnia tymczasowe dane. Każdy sektor o podstawie **16 × 16 m** ma jedną siatkę niezależnie od odległości kamery. Używa tych samych materiałów ścian, szyb i nawierzchni co miasto i rzuca cienie. Nie trafia do siatki kolizji, symulacji ognia ani atlasu odbić.

## Warstwy pod nawierzchnią

[Ziemia](src/earth.js) korzysta z osobnych fragmentów o wymiarach 32 × 32 × 64 wokseli. Gra tworzy je dopiero przy drążeniu [jaskiń](src/caves.js), [kanałów](src/sewers.js) lub własnego wykopu. W pozostałych miejscach materiał wynika z głębokości i położenia. [Generator ścian](src/subsoil-mesh.js) scala sąsiednie powierzchnie o zgodnym materiale i zacienieniu narożników. Przy edycji na granicy komórek sąsiednie fragmenty również otrzymują nową siatkę.

[Generator nawierzchni](src/undercroft.js) łączy pasy gruntu i pomija otwory. Nowa geometria ulicy i ściany wykopu trafiają do tej samej aktualizacji sceny. Siatka morza kończy się przy brzegu. Dzięki temu woda nie przecina schodów ani korytarzy pod poziomem morza.

## Plan miasta i postacie

[Plan pod klawiszem Tab](src/map.js) ma 1500 × 900 pikseli. W tej samej skali pokazuje zachodnie pagórki, miasto i stocznię **North Shipyard**. [Kształt lądu](src/geography.js) wyznacza nieregularny brzeg na zachodzie i wysunięte na wschód nabrzeże stoczni.

Plan pokazuje materiał i wysokość najwyższej ocalałej komórki w każdej kolumnie. Pierwsze otwarcie wymaga odczytania całej siatki. Po zmianach gra ponownie skanuje obszary edytowanych fragmentów, wyznacza cienie wzdłuż przekątnych i zachowuje obraz terenu do kolejnej aktualizacji. W pustych kolumnach plan odtwarza przebieg ulic i torowiska, które w widoku gracza rysuje shader nawierzchni.

Pojazdy, miejsca, przełączniki i gracze są osobną warstwą nad planem. Współrzędne punktów z mapy są podane w wokselach, a pozycje graczy i aut w metrach. Kolory strzałek pozostałych graczy odpowiadają ich [kamizelkom](src/crew.js). Gra wygładza ruch i kierunek patrzenia zdalnych postaci między kolejnymi komunikatami. Stan zniszczeń wynika z kolejności zdarzeń ustalonej przez gospodarza.

Po zejściu poniżej −1 m [mapa](src/map.js) wyświetla przestrzeń podziemną. Odczytuje prześwity i głębokości z bieżących fragmentów ziemi. Zapis ostatniej rewizji pozwala odświeżać zmienione miejsca niezależnie od kolejności przesyłania siatek do karty graficznej.

## Obraz w ruchu

[Analiza renderera](https://juandiegomontoya.github.io/teardown_breakdown.html) omawia przesunięcia próbek obrazu o ułamki piksela. Kołysanie widoku podczas chodzenia ma w Breakwater osobny [model ruchu](src/motion.js). Częstotliwość kroków wynika z przebytej drogi, a płynny szum lekko różnicuje każdy krok. Przy chodzie w bok kamera się przechyla, po lądowaniu wraca do równowagi jak tłumiona sprężyna. Uderzenia dużych fragmentów wywołują krótkie drgania zależne od odległości. Można je wyłączyć razem z kołysaniem w **Settings → Camera motion**.

## Rozbiórka i animacja

[Dziesięć modeli](src/tools.js) składa się z prostych brył. Na młocie widać przetarte końce obucha, nasadę i usłojenie trzonka. Shader używa współrzędnych lokalnych narzędzia, więc wzór podąża za zamachem. Tarcza przecinarki obraca się niezależnie od korpusu. Palnik i gaśnica mają ruchome dźwignie. Kruszarka zaciska szczęki, a głowica wiertnicy obraca się wokół osi wiercenia. [Efekty narzędzi](src/field-visuals.js) łączą wyloty chwytaka i lasera z celem. U innych graczy położenie wylotu pochodzi z animacji postaci.

W [nagraniu z Teardown](https://www.youtube.com/watch?v=guIN0bSt0uo&t=812s) widać pozycję obucha w spoczynku i ruch ku środkowi kadru. W Breakwater autorska animacja młota trwa 600 ms. [Sterownik gry](src/game.js) sprawdza trafienie po 38% cyklu, czyli po 228 ms z dokładnością do kroku symulacji. W tym samym momencie obuch przecina linię celowania. Po chybieniu zachowuje prędkość, a po trafieniu odbija się mocniej od betonu niż od szkła. Materiał wpływa też na [dźwięk uderzenia](src/sound.js) i siłę drgnięcia kamery. W trybie sieciowym gracz widzi odbicie od razu. O zmianach w ścianie decyduje gospodarz.

[Oderwane fragmenty](PHYSICS.md) spadają, obracają się i po osadzeniu wracają do edytowalnej siatki. [Przewody](src/cables.js) to łańcuchy punktów połączonych odcinkami o zadanej długości. Zniszczenie mocowania zwalnia odpowiedni koniec. Przewody nie podtrzymują konstrukcji.

![Otwór w ścianie hali i odłamki w chwili uderzenia](../docs/breakwater/rozbiorka.webp)

## Ogień i dym

![Kilkaset fragmentów miasta objętych pożarem w próbie obciążenia](../docs/breakwater/pozar-miasta.webp)

Przy dużej liczbie uszkodzeń gra łączy kolejne zmiany w tym samym bloku. Priorytet mają otoczenie kamery i najdłużej oczekujące fragmenty. [Wątek roboczy](src/mesh-worker.js) przebudowuje dalsze ulice na podstawie [kopii otoczenia](src/mesh-dispatch.js). W przeglądarce bez obsługi wątków pracę przejmuje główny wątek. Podczas rozległych zniszczeń widok odległych budynków może aktualizować się z opóźnieniem.

[Analiza Juana Diego Montoyi](https://juandiegomontoya.github.io/teardown_breakdown.html) pokazuje geometrię i cieniowanie dymu oraz lokalne oświetlenie pożaru. Nie zawiera pełnego shadera płomienia ani algorytmu rozchodzenia się ognia.

[Symulacja spalania](src/fire.js) śledzi do **24 576** płonących komórek, maksymalnie 256 w jednym bloku o boku 4 m. Każdy blok aktualizuje się co ćwierć sekundy. Podział na 20 grup rozkłada obciążenie w czasie. Wycięcie ściany od razu unieważnia źródła ognia w zmienionym bloku i przy jego krawędziach. Odsłonięte powierzchnie mogą się zająć od sąsiadów, zwęglić i wypalić. Gaśnica chłodzi komórki i na krótko ogranicza ponowny zapłon.

Niebieska struga zaczyna się na końcu ruchomej dyszy i skraca się przy przeszkodzie. [Punkt styku palnika](src/contact.js) ma lokalne światło, iskry i gasnący ślad na materiale. Struga i płomienie korzystają z dwóch skrzyżowanych prostokątów. Własny shader WGSL rozjaśnia rdzeń strugi, a na płonącym materiale wygina i rozdziela języki ognia. Każdy z nich ma fazę zależną od położenia komórki. Podstawa trzyma się odsłoniętej strony woksela. Blask na spodzie obłoków słabnie wraz z wysokością nad źródłem.

[Efekty pożaru](src/combustion.js) rozdzielają płomienie, unoszące się iskry i sadzę między maksymalnie 16 grup emiterów oraz cztery migoczące światła. Opcja **Fire & smoke** ustawia limit 6, 11 lub 16 grup. Na średnim i wysokim poziomie pole gęstości 40 × 60 × 40 przenosi dym w górę i na boki. Zorza uwzględnia w nim cienie oraz światła lokalne. [Wypukłe obłoki](src/billows.js) mają zmienny obrys i normalne reagujące na światło. Po ugaszeniu dym rozwiewa się jeszcze przez kilka sekund. Przy dobieraniu kontrastu płomieni i dymu pomagało [nagranie pożaru w grze referencyjnej](https://www.youtube.com/watch?v=CsdIRHpfowk&t=48s).

| Płonące wrota | Wnętrze Hall 07 |
| --- | --- |
| ![Ogień, iskry i dym na drewnianych wrotach](../docs/breakwater/pozar.webp) | ![Światła hali, łódź i dym widziany od środka](../docs/breakwater/hala.webp) |

## Granice uproszczeń

Główny obraz powstaje z trójkątów. Własne śledzenie promieni służy wybranym odbiciom i testom widoczności. Gra pomija pełne odroczone renderowanie wokseli oraz osobne filtry czasowo-przestrzenne dla każdego rodzaju oświetlenia opisane w analizie. Odbite światło jest lokalnym przybliżeniem. Cienkie elementy mogą zniknąć w odbiciu, a lecący gruz trafia do atlasu dopiero po osadzeniu. Jedno pole gęstości obejmuje rejon pobliskiego pożaru. [Odległe ogniska](src/fire-view.js) korzystają z uproszczonych płomieni i unoszących się obłoków.
