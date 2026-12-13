# Jak powstaje klatka Breakwater

[Gra i sterowanie](README.md) · [Kod renderera](src/render.js) · [Materiały WGSL](src/shaders.js)

Wybierz **Swobodna rozbiórka**. Obejrzyj kałuże pod wózkiem na lewo od startu, a potem zmień **Ustawienia → Oświetlenie i pogoda** z **Po deszczu** na **Zmierzch**. Na tym samym placu widać, jak zmieniają się kierunek cieni, kolor mgły i odbicia lamp. Oba ujęcia poniżej pochodzą z gry.

| Po deszczu | Zmierzch |
| --- | --- |
| ![Plac stoczni w dzień](../docs/breakwater/dzien.webp) | ![Światła hali o zmierzchu](../docs/breakwater/zmierzch.webp) |

## Od siatki wokseli do obrazu

[Analiza Juana Diego Montoyi](https://juandiegomontoya.github.io/teardown_breakdown.html) pokazuje, jak połączyć zmienną geometrię, widoczność, światło, odbicia i efekty kamery. W Breakwater te zadania są podzielone między symulację w JavaScripcie, materiały WGSL i potok graficzny [Zorza.js 0.7.1](https://github.com/Arkazzae/zorza.js). Obie lokalizacje, narzędzia, tekstury, shadery i animacje powstały na potrzeby tej gry.

| Etap | Rozwiązanie w Breakwater |
| --- | --- |
| Widoczność powierzchni | [Świat](src/world.js) przechowuje identyfikatory materiałów w siatce 384 × 160 × 384. [Generator siatki](src/mesh.js) odrzuca zakryte ściany. Łączy sąsiadujące prostokąty o zgodnym materiale, normalnych i oświetleniu. |
| Edycja w czasie gry | Każdy z 720 fragmentów ma bok 32 wokseli, czyli 4 m. Wycięcie otworu oznacza zmienione fragmenty oraz sąsiadów na granicach. Jedna transakcja Zorzy podmienia ich geometrię i odpowiadające im części tekstury odbić. Kolejne zmiany czekają w zbiorze do następnej transakcji. |
| Krawędzie i szkło | Normalne na wypukłych narożnikach lekko odchylają się ku sąsiedniej ścianie. Wklęsłe krawędzie zachowują ostry cień. Szyby mają oddzielny zakres indeksów z mieszaniem przezroczystości. Po ich wybiciu pozostają widoczne ściany wewnętrzne. |
| Światło rozproszone | Podczas budowania siatki cztery skośne promienie i pionowy test widoczności nieba dają przybliżony poziom światła. Przesłonięcie narożników jest liczone osobno. Shader pobiera osiem próbek otoczenia, żeby dodać kolor pobliskich ścian i przyciemnić miejsca styku. |
| Słońce i lampy | Trzy kaskady map cieni obejmują plac. Latarka ma własny stożek światła i cień. Oprawy powiązane z wokselami gasną po zniszczeniu ostatniego świecącego elementu. Dodatkowe światła obsługują rozgrzane miejsce i płomienie. |
| Materiały | [Paleta](src/materials.js) ustala kolor bazowy. Shader wylicza między innymi kierunek słojów, spoiny cegieł, ubytki farby i zabrudzenia u podstawy ściany. Chropowatość i metaliczność różnicują blachę, drewno i szkło. |
| Kamera i obraz końcowy | Pięć promieni wokół celownika wyznacza medianę odległości dla opcjonalnej głębi ostrości. Zorza obsługuje adaptację ekspozycji, mapowanie tonów ACES, poświatę, winietę, ziarno i TAA tam, gdzie jest dostępne. Interfejs HTML jest rysowany nad sceną. |

## Odbicia i pogoda

[Atlas](src/mesh.js) przechowuje kolor, zajętość i informację o emisji. Jedna jego próbka reprezentuje 2 × 2 × 2 woksele świata. Promienie z mokrego betonu, szyb i wybranych metali mogą dzięki temu trafić w budynek poza kadrem. Wózek ma osobne warstwy w pełnej rozdzielczości. Shader przelicza promień do układu kabiny, sprawdza przecięcie z obróconym obrysem pojazdu i porównuje odległość trafienia z odległością do zabudowy. Jazda nie wymaga przepisywania geometrii pojazdu do atlasu.

Na placu kałuże zmieniają barwę i chropowatość betonu. W deszczu zachodzące na siebie kręgi odkształcają odbicie. [Emitery opadów](src/weather.js) sprawdzają osłonę nad graczem i miejscem powstania kropli lub płatków. Na morzu dwie warstwy fal zmieniają normalne, a pozycja słońca wyznacza smugę światła. [Daleki brzeg](src/coast.js) ma własną, stałą geometrię.

| Odbicie wózka | Północne wejście do portu |
| --- | --- |
| ![Kabina wózka odbita na mokrej płycie](../docs/breakwater/wozek.webp) | ![Latarnia i światło zachodu na wodzie](../docs/breakwater/latarnia.webp) |

## Obraz w ruchu

[Analiza renderera](https://juandiegomontoya.github.io/teardown_breakdown.html) omawia przesunięcia próbek obrazu o ułamki piksela. Kołysanie widoku podczas chodzenia ma w Breakwater osobny [model ruchu](src/motion.js). Częstotliwość kroków wynika z przebytej drogi, a płynny szum lekko różnicuje każdy krok. Przy chodzie w bok kamera się przechyla, po lądowaniu wraca do równowagi jak tłumiona sprężyna. Uderzenia dużych fragmentów wywołują krótkie drgania zależne od odległości. Można je wyłączyć razem z kołysaniem w **Ustawienia → Ruch kamery**.

## Rozbiórka i animacja

[Pięć modeli](src/tools.js) składa się z prostych brył. Na młocie widać przetarte końce obucha, nasadę i usłojenie trzonka. Shader używa współrzędnych lokalnych narzędzia, więc wzór podąża za zamachem. [Sterownik gry](src/game.js) wyznacza moment kontaktu w 38% cyklu. Tarcza przecinarki obraca się niezależnie od korpusu, a dźwignia gaśnicy reaguje na wciśnięcie przycisku. Przy ustawianiu kadru, tempa ruchu i powrotu do spoczynku punktem odniesienia był [film z rozgrywki](https://www.youtube.com/watch?v=7mLZ4-p9igc&t=124s).

[Oderwane fragmenty](PHYSICS.md) spadają, obracają się i po osadzeniu wracają do edytowalnej siatki. [Przewody](src/cables.js) to łańcuchy punktów połączonych odcinkami o zadanej długości. Zniszczenie mocowania zwalnia odpowiedni koniec. Przewody nie podtrzymują konstrukcji.

![Otwór w ścianie hali i odłamki w chwili uderzenia](../docs/breakwater/rozbiorka.webp)

## Ogień i dym

[Symulacja spalania](src/fire.js) śledzi do 110 płonących komórek. Odsłonięte powierzchnie mogą się zająć od sąsiadów, zwęglić i wypalić. Gaśnica chłodzi komórki i na krótko ogranicza ponowny zapłon. [Punkt styku palnika](src/contact.js) ma lokalne światło, iskry i gasnący ślad na materiale.

[Efekty pożaru](src/combustion.js) rozdzielają płomienie, unoszące się iskry i sadzę między maksymalnie 16 grup emiterów oraz cztery migoczące światła. Pole gęstości 40 × 60 × 40 przenosi dym w górę i na boki. Zorza uwzględnia w nim cienie oraz światła lokalne. [Wypukłe obłoki](src/billows.js) mają zmienny obrys i normalne reagujące na światło. Po ugaszeniu dym rozwiewa się jeszcze przez kilka sekund. Przy dobieraniu kontrastu płomieni i dymu pomagało [nagranie pożaru w grze referencyjnej](https://www.youtube.com/watch?v=CsdIRHpfowk&t=48s).

| Płonące wrota | Wnętrze hali 07 |
| --- | --- |
| ![Ogień, iskry i dym na drewnianych wrotach](../docs/breakwater/pozar.webp) | ![Światła hali, łódź i dym widziany od środka](../docs/breakwater/hala.webp) |

## Granice uproszczeń

Główny obraz powstaje z trójkątów. Własne śledzenie promieni służy wybranym odbiciom i testom widoczności. Gra pomija pełne odroczone renderowanie wokseli oraz osobne filtry czasowo-przestrzenne dla każdego rodzaju oświetlenia opisane w analizie. Odbite światło jest lokalnym przybliżeniem. Cienkie elementy mogą zniknąć w odbiciu, a lecący gruz trafia do atlasu dopiero po osadzeniu. Jedno pole gęstości obejmuje rejon pierwszej aktywnej komórki pożaru. Bardziej odległe ogniska korzystają z cząstek i obłoków.
