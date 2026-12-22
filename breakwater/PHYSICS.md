# Jak zawala się budynek w Breakwater

[Gra i sterowanie](README.md) · [Renderowanie](RENDERING.md) · [Testy konstrukcji](tests/structure.test.js) · [Testy zderzeń](tests/rigid.test.js)

W [grze uruchomionej lokalnie](http://localhost:5189/) wybierz **Free demolition**. Na **Hotel Square** podejdź do żółtego pulpitu i naciśnij **E**, gdy zobaczysz **Retract winter garden supports**. W oknach ogrodu zimowego dobrze widać, jak kolejne piętra tracą podparcie. Drugi pulpit, przy wieży ciśnień, pozwala zobaczyć spadanie dużej bryły z większej wysokości. **Tab** pokazuje oba miejsca.

![Odłamany fragment ogrodu zimowego nad placem](../docs/breakwater/zawalenie.webp)

## Od uszkodzenia do gruzu

Żółty pulpit [uruchamia mechanizm](src/fixtures.js), który po kolei usuwa krótki odcinek każdej z czterech podpór. O tym, kiedy pęknie strop i co spadnie najpierw, decyduje aktualny stan budynku. Wcześniejsze uszkodzenia mogą zmienić przebieg rozbiórki.

### Co jeszcze utrzymuje strop

[Symulacja](src/world.js) sprawdza sąsiadów usuniętych komórek. Szuka drogi do podłoża przez wspólne ściany wokseli. Styk narożnikami nie wystarcza. Duże przeszukiwania rozkłada na kolejne kroki. Ten sam test działa po cięciu narzędziem, wypaleniu deski, podkopaniu filaru, kolizji z autem i uderzeniu gruzu.

Strop może pęknąć, gdy wciąż łączy się z resztą budynku. [Model nośności](src/structure.js) zapamiętuje początkową odległość do pionowych podpór na każdej z wyznaczonych kondygnacji. Dzięki temu szeroki wjazd do hali sam w sobie nie powoduje zawalenia. Szkło, lampy i listowie nie liczą się jako podpory.

Gdy ubywa podpór, gra ocenia fragmenty stropu o wymiarach **2 × 2 m**. Sprawdza przyrost rozpiętości, skupienie uszkodzeń, materiał stropu i pozostałych podpór. Sumuje też [względne masy](src/materials.js) wokseli od poziomu stropu po dach, z niewielkim marginesem po bokach. Dlatego zdjęcie ciężkiego ładunku przed podcięciem ściany może uratować ten sam drewniany strop. Wśród fragmentów na tym samym etapie załamania pierwszeństwo mają najbardziej przeciążone. Pęknięcie może postępować w górę przez kilka pięter i ominąć sąsiednią część budynku.

### Jak odłączają się bryły

Po utracie ostatniego połączenia z podłożem fragment budynku może spaść w całości. Przy większych zawaleniach [algorytm podziału](src/fracture.js) dobiera liczbę fragmentów do objętości i kształtu odłączonej części. W wysokiej ścianie zwykle pozostawia większe bryły niż w cienkiej płycie o tej samej liczbie wokseli.

Gra wybiera oddalone od siebie punkty wewnątrz materiału. Z każdego rozrasta się obszar połączonych wokseli, aż zetknie się z sąsiednimi obszarami. Wzdłuż stalowego żebra rozrost przebiega szybko, na granicy materiałów zwalnia, a otwór w ścianie wymusza drogę dookoła. W cienkiej płycie szczeliny przebiegają przez całą grubość. Drobny detal może pozostać przy fragmencie, z którym dzieli najwięcej ścianek. Nierówności krawędzi wynikają ze współrzędnych komórek, więc powtórzenie podziału tej samej płyty daje te same szczeliny bez zmiany stanu generatora losowego gry.

Jednocześnie mogą się poruszać **64 bryły**. Pozostałe części czekają w widocznej, edytowalnej siatce. Gra zwykle uwalnia najpierw dolne fragmenty danego podziału. Jeśli spadająca płyta dotknie części czekającej w kolejce, gra próbuje zwolnić ją od razu. Gdy w symulacji jest miejsce, obie mogą spadać razem.

### Ruch i zderzenia

[Zegar gry](src/game.js) pracuje z częstotliwością **90 Hz**, a fizyka brył z częstotliwością **180 Hz**. Niewykorzystany ułamek czasu przechodzi do następnej aktualizacji. W swobodnym spadku drewno, beton i stal przyspieszają tak samo. Rozkład masy wpływa na zderzenia i obrót. Belka z cięższym końcem wysuniętym poza podporę zaczyna przechylać się w jego stronę.

| Rodzaj kontaktu | Jak gra go rozstrzyga |
| --- | --- |
| Dwie ruchome bryły | [Zorza Physics](src/rigid.js) oblicza ich ruch, obrót, tarcie i przekazywanie pędu. Gra grupuje woksele każdej bryły w pełne prostopadłościany i do wykrywania zderzeń wybiera najcięższe z nich. Inny odłamek może przelecieć przez otwór w spadającej ramie. |
| Bryła i budynek, grunt lub osiadły gruz | [Breakwater](src/world.js) sprawdza proponowane położenie bezpośrednio w aktualnej siatce. Dla małych brył bada każdą komórkę. Dla dużych wybiera najniższy woksel każdej kolumny oraz próbki z pozostałej części bryły. Jeśli ściana blokuje jedynie ruch w bok, belka może ześlizgnąć się w dół. |
| Uderzenie krawędzią | Gra wyznacza środek i zasięg obszaru styku. Przy odbiciu Zorza Physics przykłada impuls w punkcie kontaktu. Jeśli środek masy wystaje poza obszar podparcia, ciężar bryły może nadal obracać ją wokół krawędzi, nawet gdy prędkość opadania jest już niewielka. |

### Kiedy pęka spadający fragment

![Ogród zimowy po 2,8 s od uruchomienia pulpitu w wersjach 0.1.0 i 0.1.1](../docs/breakwater/porownanie-0.1.1.webp)

Na obu zdjęciach widać to samo ujęcie po 2,8 s od naciśnięcia **E**. W wersji 0.1.1 odłamana część z literami **TEL** nadal się obraca. Pod nią widać fragment ramy z markizą, który osiada na placu.

Ciężka płyta może przebić niższe piętro. Gra odejmuje od energii spadania koszt rozbicia poszczególnych komórek, zależny od ich materiału. Po wybiciu otworu ponownie sprawdza podparcie stropu. Jeśli płyta zachowa dość prędkości, może przebić kolejne piętro.

Sama płyta może [pęknąć przy uderzeniu](src/impact.js) albo później, pod ciężarem końca wystającego poza podporę. Gra przelicza miejsce kontaktu na współrzędne obracającej się bryły. Na podstawie odległości od środka masy i długości bryły wybiera kierunek, w którym szuka słabego przekroju. Liczy się tu wytrzymałość materiału na zginanie. Ściana może pęknąć wzdłuż rzędu okien, a belka w poprzek wysuniętego ramienia.

Po pęknięciu obie części pozostają w ruchu. Każda dostaje własny środek masy i prędkość uwzględniającą dotychczasowy obrót. Część przy przeszkodzie może się odbić, a swobodny koniec obrócić i spaść dalej. Gra daje nowym bryłom czas na rozdzielenie się przed kolejnym pęknięciem.

### Co zostaje po upadku

Po łagodnym lądowaniu gra próbuje osadzić cały element zgodnie z osiami siatki. Sprawdza orientację bryły, wolne miejsce i położenie środka masy względem podpór. Półka albo rama okienna może w ten sposób zachować wszystkie połączenia.

Gdy duża bryła zatrzyma się pod kątem lub mocno uderzy, [algorytm osiadania](src/rubble.js) przenosi jej woksele do siatki w miejscu zatrzymania. Jeśli po obrocie dwa woksele trafią do tej samej komórki, gra szuka wolnego miejsca obok. Następnie od punktów podparcia przechodzi przez wspólne ścianki i osadza połączony materiał. Dzięki temu środek belki opartej na dwóch końcach może pozostać nad pustą przestrzenią.

Większe części, które podczas osiadania straciły połączenie z podporą, mogą znów ruszyć jako osobne bryły. Najłatwiej wykruszają się szyby i materiał przy dolnej krawędzi uderzenia. Luźny gruz rozprasza się i zsuwa z krawędzi. Lampy i szyldy gasną. Zarówno całe elementy, jak i osiadły gruz można ponownie rozbić narzędziem.

### Kurz, dźwięk i kamera

[Gra](src/game.js) osobno sygnalizuje pęknięcie przy kontakcie i ostateczne osiadanie odłamków. Siła efektów zależy od liczby komórek, materiału i kwadratu prędkości uderzenia. [Kurz](src/dust.js) z cegły ma rdzawy odcień, beton daje jasny pył, a szkło i metal wzbijają go mniej. Część emiterów pozostaje dostępna na moment lądowania. Ściany ograniczają boczny ruch obłoków również w podziemiach.

[Dźwięk pęknięcia i huk lądowania](src/sound.js) mają osobne limity. Kierunek źródła wpływa na położenie dźwięku w stereo, a odległość na opóźnienie, głośność i wyrazistość wysokich tonów. [Drgania kamery](src/motion.js) słabną wraz z odległością. Gdy wiele fragmentów spada jednocześnie, kolejne uderzenie wzmacnia drgania tylko wtedy, gdy jest silniejsze od trwającego wstrząsu. Możesz je wyłączyć w **Settings → Camera motion**.

![Zbiornik wieży ciśnień po utracie podparcia](../docs/breakwater/wieza.webp)

## Drzwi i bramy

Gra zapisuje rozpiętość stropów przed montażem [ruchomych drzwi](src/doors.js). Dzięki temu otwarcie bramy nie usuwa podpory stropu. Skrzydło zajmuje komórki w tej samej siatce co ściany. Podczas ruchu zmienia się zarówno kształt przejścia, jak i miejsce, w które trafia narzędzie. Uszkodzenia są przypisane do desek, szyb i segmentów bramy. W ciasnych przejściach skrzydło wsuwa się w ścianę.

W trybie solo skrzydło cofa się, jeśli blokuje je gracz. W sesji Stellarr każdy komputer odtwarza ruch w tym samym kroku symulacji i odsuwa własną postać na wolne miejsce. Pojazdy i gruz mogą zatrzymać bramę w obu trybach. [Testy drzwi](tests/doors.test.js) sprawdzają każde przejście z obu stron, a [test synchronizacji](tests/coop.test.js) odtwarza wybicie szyby i ruch drzwi po dołączeniu kolejnej osoby.

## Wykopy i podparcie

Wysokość ulicy to 0 m. [Podłoże](src/earth.js) ma 64 warstwy o grubości 12,5 cm. Najniższa warstwa i zewnętrzna krawędź przy wodzie pozostają stałe. Ten sam promień narzędzia osiąga ścianę na powierzchni, grunt i wnętrze tunelu. Dopiero usunięcie warstwy stykającej się z podstawą filaru odbiera mu podparcie. Gra uwzględnia to zarówno w teście połączeń, jak i w ocenie nośności stropu. Gruz może osiąść na dnie wykopu.

Położenie kół wyznacza, czy [pojazd](src/lift.js) może kontynuować jazdę. Koło może przejechać nad szczeliną, jeśli część bieżnika nadal ma podparcie. Głęboki ubytek na całej szerokości styku zatrzymuje pojazd. Samochody pozostają na poziomie ulicy. Gra nie symuluje ich spadania w przepaść, zalewania szybów ani osuwania mas ziemi. Wykute w gruncie sklepienia zachowują kształt, dopóki gracz ich nie usunie.

[Test wykopów](tests/excavation.test.js) sprawdza przebicie ulicy, warstwę skały, utratę podparcia filaru, ruch gruzu, odtworzenie terenu i piesze przejście przez podziemia.

## Drzewa

[Drzewa](src/trees.js) na zachodnich wzgórzach, w mieście i w stoczni podlegają tym samym zasadom. Po przecięciu pnia gra sprawdza, czy odłączony fragment zawiera drewno i koronę. Jeśli tak, zachowuje go jako jedną bryłę nawet na granicy kilku fragmentów mapy. Pojedyncze gałązki i kwiaty odpadają jak inne drobne elementy.

[Obrót drzewa](src/topple.js) zaczyna się przy dolnej krawędzi przeciętego drewna. Pień obracający się wokół miejsca cięcia ma własny model ruchu i nie uczestniczy w zderzeniach między swobodnie spadającymi bryłami. Kierunek zależy od położenia środka masy i strony uderzenia. Grawitacja przyspiesza obrót, a moment bezwładności zależy od rozkładu drewna i znacznie lżejszego listowia. W modelu zderzeń końcówki gałęzi ustępują pod ciężarem pnia. Upadek zatrzymuje kontakt drewna lub środkowej części korony z przeszkodą. Gra osadza wtedy materiał w siatce, gdzie można go ponownie zniszczyć.

| Świerk po uderzeniu młotem | Po upadku |
| --- | --- |
| ![Pień obraca się wokół miejsca cięcia](../docs/breakwater/sciecie.webp) | ![Świerk leży wzdłuż nabrzeża](../docs/breakwater/po.webp) |

[Testy drzew](tests/trees.test.js) obejmują wszystkie sześć gatunków. Sprawdzają też kąt upadku świerka na otwartej przestrzeni po nierównym cięciu powyżej najniższych igieł.

## Galerie, stropy i podwieszone ładunki

[Power Plant, Cinema i Market Hall](src/east.js) mają różne układy podpór. W elektrowni galerie otaczają otwartą przestrzeń nad turbinami. W kinie balkon zajmuje tylko część sali, a w hali targowej antresola biegnie wzdłuż trzech ścian. Każdy budynek ma własne granice i listę poziomów, na których gra sprawdza zmianę rozpiętości stropów.

W [starej części miasta](src/oldtown.js) dzwonnica i nawa kościoła mają osobne podpory. W wiatraku sprawdzane są dwa drewniane stropy i podstawa dachu. Klatki schodowe, piszczałki organów i łopaty wiatraka należą do tej samej siatki co ściany.

W stoczni [North Shipyard](src/harbour.js) gra śledzi podparcie dachów trzech budynków (**Hall 07**, **Warehouse**, **Dock Office**) oraz pomostu żurawia. Początek lokalnego układu współrzędnych stoczni leży 192 m na wschód od zachodniej krawędzi siatki. Do sprawdzania uszkodzeń gra używa tego samego układu współrzędnych co w mieście.

Klawiszem **E** można zwolnić trzy rodzaje mocowań. Każdy z tych pulpitów działa raz na rozgrywkę. Po usunięciu połączeń gra sprawdza, czy pozostała inna droga podparcia. Swobodny ciężar spada na tych samych zasadach co oderwany fragment budynku.

| Miejsce | Co zwalnia przycisk |
| --- | --- |
| [Auto Shop](src/south.js) | Ogniwo wciągnika nad silnikiem |
| [Crane](src/shipyard.js) | Odcinek liny nad trawersą z kontenerem |
| [Arena 94](src/campus.js) | Fragmenty obu słupów pod tablicą wyników |

## Uszkodzenia pojazdów

Każdy z [13 pojazdów](src/vehicles.js), w tym oba wózki widłowe, ma własną siatkę obracaną razem z nadwoziem. Gra przelicza kierunek użycia narzędzia do lokalnych współrzędnych pojazdu. Po uszkodzeniu przeszukuje pozostałe komórki po wspólnych ścianach. Największa spójna część zostaje przy pojeździe, mniejsze zamieniają się w odłamki. Gra aktualizuje obrys do zderzeń i sprawdza stan kół, napędu oraz konstrukcji.

| Zdarzenie | Skutek w symulacji |
| --- | --- |
| Uderzenie w zabudowę | Przy małej prędkości pojazd staje. Mocniejsze uderzenie może wybić otwór w ścianie i uszkodzić pojazd. |
| Zderzenie pojazdów | Oba zatrzymują się. Gra wykorzystuje prędkości obu maszyn do wyznaczenia uszkodzeń w miejscu zetknięcia. |
| Spadający gruz | Gra sprawdza kontakt większych fragmentów z wokselami auta. Masa i prędkość wpływają na rozmiar uszkodzeń. Trafienie wyhamowuje gruz. |
| Nierówno uszkodzone koła | Pojazd może ściągać na bok. Poważne uszkodzenia kół zmniejszają dostępną moc i mogą uniemożliwić jazdę. |
| Zniszczenie napędu lub konstrukcji | Pojazd traci napęd, gdy stan modelu, silnika lub ramy staje się krytyczny. Gra sprawdza, jaki odsetek komórek zachował się w każdej z tych części. |

[Model jazdy](src/lift.js) prowadzi pojazdy po płaskiej nawierzchni. Samochody i wózki widłowe różnią się położeniem osi skrętu i mocą. Gra upraszcza zderzenia i pomija symulację zawieszenia, przewrotów oraz odkształcania blachy. Uszkodzenia to ubytki w geometrii.

## Wspólna symulacja

W sesji głosowej [gospodarz](src/coop.js) nadaje poleceniom kolejność i numer kroku. W tym samym kroku na każdym komputerze gra przetwarza polecenia, ruch pojazdów, urządzenia, zniszczenia i spalanie. Sterowanie pojazdem zajmuje sześć bitów. Zwolnienie kabiny po odłączeniu kierowcy trafia do wspólnego dziennika, aby późniejsze odtwarzanie historii zachowało tę samą kolejność.

Protokół `breakwater.v6` zachowuje w [zapisie binarnym](src/codec.js) **18 bajtów na zdarzenie**. Współrzędne początku promienia narzędzia mają krok **1/384 m**, czyli 1/48 boku woksela. Przy szerokości mapy 240 m współrzędna X wymaga 17 bitów. Jej najwyższy bit trafia do wolnego miejsca w polu wysokości. Pozostałe 15 bitów pola wysokości zapisuje teraz liczbę ze znakiem. Gra odczytuje także format 5 z tym samym układem współrzędnych i format 4 z wysokością nieujemną. Przy odczycie starszych zapisów w formatach 2 i 3 gra przesuwa pozycje o 48 m na wschód, zgodnie z położeniem miasta względem parku.

Ruch pieszych i efekty kamery są lokalne. Podczas gry grupowej symulacja gruzu nie korzysta z pozycji lokalnego gracza przy osadzaniu fragmentów. Po uderzeniu gra osobno sprawdza, czy trzeba wydostać postać z gruzu. Opóźnienia sieci mogą wydłużyć czas między naciśnięciem przycisku a widocznym skutkiem.

## Co i jak sprawdzić

W katalogu gry uruchom `pnpm test`. Samą mechanikę zawalania można sprawdzić krótszym poleceniem.

```sh
node --test tests/load.test.js tests/fragmentation.test.js tests/rigid.test.js tests/structure.test.js
```

| Zestaw | Co sprawdza |
| --- | --- |
| [Nośność](tests/load.test.js) | Ten sam strop przed zdjęciem ładunku i po nim, wpływ materiałów, uszkodzenia skupione i rozproszone, kolejność pękania oraz podkopanie podstawy. |
| [Podział na fragmenty](tests/fragmentation.test.js) | Ciągłość kawałków, zachowanie wszystkich wokseli przy podziale, wpływ stalowych żeber i powtarzalność szczelin. |
| [Zderzenia i osiadanie](tests/rigid.test.js) | Przekazanie pędu w powietrzu, przelot przez otwór, łagodne lądowanie całej płyty, obrót na narożniku i uwolnienie części z kolejki po zetknięciu z inną bryłą. Próby z cegłą i stalą sprawdzają wpływ materiału na pęknięcie. Powtórzenie upadku ceglanej płyty przy różnej liczbie klatek na sekundę sprawdza zgodność wyników. |
| [Konstrukcje](tests/structure.test.js) | Utrata podparcia jednego skrzydła hotelu, przebicie stropu, ruch obu części pękniętej ściany przed ich osobnym osiadaniem, wygaszenie szyldu oraz kolejka ponad 64 części. Test swobodnego spadku porównuje drogę i prędkość brył o różnych masach i materiałach. |

[Testy dzielnicy](tests/district.test.js) sprawdzają także oba pulpity i odtworzenie siatki po restarcie. Osobne próby obejmują [kurz](tests/dust.test.js), [dźwięk](tests/sound.test.js) i [reakcję kamery](tests/motion.test.js).

## Granice modelu

Model nośności przybliża zachowanie budynków na potrzeby gry. Względne masy, wytrzymałość i progi pękania nie służą do obliczeń inżynierskich. Ograniczona liczba prostopadłościanów i próbek kontaktu pozwala symulować duże zawalenia, ale drobne występy mogą czasem minąć się bez zderzenia.

Gra ogranicza liczbę kolejnych pęknięć tej samej bryły. Gdy wszystkie **64 miejsca** są zajęte, spadająca bryła nie dzieli się przy uderzeniu, a fragmenty oderwane przy osiadaniu trafiają do luźnego gruzu. Najdrobniejsze odpryski mają osobną pulę i z czasem znikają. Gracz nie otrzymuje obrażeń.

[Granice lądu](src/geography.js) ograniczają ruch graczy i pojazdów oraz miejsca osadzania gruzu. Od zachodu granica biegnie wzdłuż nieregularnej linii brzegowej parku. Na wschodzie obejmuje wysunięte nabrzeże stoczni i 13-metrowy pas lądu z drogą do przystani. [Test trasy](tests/coast.test.js) sprawdza obrys auta na łukach, przy wjazdach i w otwartej strefie przeładunku. Promienie mogą przecinać przestrzeń nad wodą.

[Dodatkowe 20 m otoczenia](RENDERING.md#linia-brzegowa-i-odległe-wybrzeże) ma oddzielną geometrię. Nie ma tam kolizji, podpór ani paliwa dla ognia. Chwytak i impulsy działają wyłącznie w świecie symulowanym.

## Chwytak i impulsy

[Chwytak](src/field-tools.js) może wyrwać fragment ze ściany albo przejąć swobodną bryłę do 1350 wokseli. Gra zmienia jej prędkość w kierunku punktu przed graczem i tłumi obrót. Zorza nadal liczy zderzenia. Zwolnienie przycisku, przesiadka do pojazdu lub przerwanie strumienia poleceń zwalnia uchwyt.

Każdy z czterech graczy może przyczepić do trzech znaczników. Gdy powierzchnia zniknie przed wyzwoleniem, odpada również znacznik. Po wyzwoleniu symulacja przetwarza kolejne impulsy w odstępach około 0,14 s. Gospodarz zapisuje w dzienniku działania graczy. Po dołączeniu do pokoju kolejna osoba odtwarza je z tym samym krokiem symulacji.

## Materiały porównawcze

[Analiza renderera Juana Diego Montoyi](https://juandiegomontoya.github.io/teardown_breakdown.html) opisuje budowę obrazu. Nie zawiera pełnego modelu wytrzymałości budynków ani krzywej ruchu kamery podczas chodu. Domyślna grawitacja pochodzi z [dokumentacji SetGravity](https://teardowngame.com/modding/api.html#SetGravity). [Wpis Dennisa Gustafssona](https://blog.voxagon.se/2020/11/18/teardown-quicksave.html) opisuje reprezentację danych wokselowych do fizyki. [Film z wieżowcami](https://www.youtube.com/watch?v=KvLGiK7ma6k&t=573s) pokazuje rozpad dużych fragmentów w zmodyfikowanej grze. Służył do oceny wyglądu i tempa.

| Projekt | Rozwiązanie przydatne do porównania |
| --- | --- |
| [three-voxel-destruction](https://github.com/sbobyn/three-voxel-destruction) · [demo](https://three-voxel-destruction.vercel.app/) | Scena miejska z 94 tys. wokseli. Każdy woksel jest bryłą w solverze GPU. Projekt dobiera limit luźnych elementów do wydajności urządzenia. |
| [PhoxelVase](https://github.com/nickponline/PhoxelVase) | Budynek składa się z brył połączonych w graf. Obliczenia obciążeń wskazują, które połączenia pękają. Rapier odpowiada za ruch uwolnionych elementów. |
| [Tetrafract](https://github.com/sh1ftmaker/tetrafract) · [demo](https://sh1ftmaker.github.io/tetrafract/) | Rozrywanie siatki czworościanów na GPU i odrębne efekty dla szkła, drewna, stali i kamienia. |
| [Voxel Demolition](https://github.com/JerzySukiennik/voxel-demolition) | Przeglądarkowa gra z mapami do rozbiórki i pojazdami. Korzysta z Three.js i Rapiera w WebAssembly. |

W Breakwater woksel ma bok 12,5 cm. Wspólny ruch większych fragmentów pozwala zachować drobne detale bez symulowania osobnej bryły dla każdej kostki. Te projekty służyły jako porównanie. Kod gry i budynki powstały osobno, a silnikiem pozostała [Zorza.js](https://github.com/Arkazzae/zorza.js).
