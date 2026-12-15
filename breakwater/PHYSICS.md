# Jak zawala się budynek w Breakwater

[Gra i sterowanie](README.md) · [Renderowanie](RENDERING.md) · [Testy konstrukcji](tests/structure.test.js) · [Testy zderzeń](tests/rigid.test.js)

W [grze uruchomionej lokalnie](http://localhost:5189/) wybierz **Free demolition**. Na **Hotel Square** podejdź do żółtego pulpitu i naciśnij **E**, gdy zobaczysz **Retract winter garden supports**. W oknach ogrodu zimowego dobrze widać, jak kolejne piętra tracą podparcie. Drugi pulpit, przy wieży ciśnień, pozwala zobaczyć spadanie dużej bryły z większej wysokości. **Tab** pokazuje oba miejsca.

![Odłamany fragment ogrodu zimowego nad placem](../docs/breakwater/zawalenie.webp)

## Od uszkodzenia do gruzu

Żółty pulpit [uruchamia mechanizm](src/fixtures.js), który co około 0,42 s usuwa krótki odcinek kolejnej z czterech podpór. O tym, kiedy pęknie strop i co spadnie najpierw, decyduje aktualny stan budynku. Wcześniejsze uszkodzenia mogą zmienić przebieg rozbiórki.

### Co jeszcze utrzymuje strop

[Symulacja](src/world.js) sprawdza sąsiadów usuniętych komórek. Szuka drogi do podłoża przez wspólne ściany wokseli. Styk narożnikami nie wystarcza. Duże przeszukiwania rozkłada na kolejne kroki. Ten sam test działa po cięciu narzędziem, wypaleniu deski, podkopaniu filaru, kolizji z autem i uderzeniu gruzu.

Strop może pęknąć, gdy wciąż łączy się z resztą budynku. [Model nośności](src/structure.js) zapamiętuje początkową odległość do pionowych podpór na każdej z wyznaczonych kondygnacji. Dzięki temu szeroki wjazd do hali sam w sobie nie powoduje zawalenia. Szkło, lampy i listowie nie liczą się jako podpory.

Gdy ubywa podpór, gra ocenia fragmenty stropu o wymiarach **2 × 2 m**. Sprawdza przyrost rozpiętości, skupienie uszkodzeń, materiał stropu i pozostałych podpór. Sumuje też [względne masy](src/materials.js) wokseli od poziomu stropu po dach, z niewielkim marginesem po bokach. Dlatego zdjęcie ciężkiego ładunku przed podcięciem ściany może uratować ten sam drewniany strop. Wśród fragmentów na tym samym etapie załamania pierwszeństwo mają najbardziej przeciążone. Pęknięcie może postępować w górę przez kilka pięter i ominąć sąsiednią część budynku.

### Gdzie przebiegają pęknięcia

Duże fragmenty, które całkowicie straciły połączenie z podłożem, przechodzą osobny [podział na bryły](src/fracture.js). Gra wybiera kilka punktów wewnątrz materiału. Z każdego z nich rozrasta się obszar połączonych wokseli, aż zetknie się z sąsiednimi obszarami. Granica materiałów spowalnia rozrost, więc stalowe żebra częściej pozostają w jednym kawałku. Otwór w ścianie wymusza drogę dookoła. W cienkiej płycie szczeliny przebiegają przez całą grubość.

Nierówności krawędzi wynikają ze współrzędnych komórek. Powtórzenie podziału tej samej płyty daje te same fragmenty bez zmiany stanu generatora losowego gry. Duże części czekają w widocznej siatce, aż zwolni się miejsce w symulacji.

### Ruch i zderzenia

[Zegar gry](src/game.js) pracuje z częstotliwością **90 Hz**. Na każdy krok gry przypadają dwa kroki fizyki po **1/180 s**. Niewykorzystany ułamek czasu przechodzi do następnej aktualizacji. Przyspieszenie grawitacyjne wynosi **10 m/s²**. Korzystają z niego także gracz, odłamki i przewody. Masa wpływa na zderzenia i obrót. Belka z cięższym końcem wysuniętym poza podporę zaczyna przechylać się w jego stronę.

| Rodzaj kontaktu | Jak gra go rozstrzyga |
| --- | --- |
| Dwie ruchome bryły | [Zorza Physics](src/rigid.js) oblicza ich ruch, obrót, tarcie i przekazywanie pędu. Gra grupuje woksele każdej bryły w pełne prostopadłościany. Do wykrywania zderzeń wybiera do ośmiu najcięższych. Inny odłamek może przelecieć przez otwór w spadającej ramie. |
| Bryła i budynek, grunt lub osiadły gruz | [Breakwater](src/world.js) sprawdza proponowane położenie bezpośrednio w aktualnej siatce. Dla brył do 512 wokseli sprawdza wszystkie komórki. Dla większych wybiera najniższy woksel każdej kolumny oraz do 160 dodatkowych próbek. Belka może ześlizgnąć się po ścianie. |
| Uderzenie krawędzią | Gra wyznacza środek obszaru styku i za pośrednictwem Zorza Physics przykłada tam impuls. Gdy punkt leży z boku środka masy, bryła może się obrócić. Mniejsze fragmenty mogą odbić się od podłoża do trzech razy. |

### Co zostaje po uderzeniu

Ciężka płyta może przebić niższe piętro. Gra odejmuje od energii spadania koszt rozbicia poszczególnych komórek, zależny od ich materiału. Jeśli płyta zachowa dość prędkości, może przebić kolejny strop. Wysoka ściana przy mocnym uderzeniu może pęknąć jeszcze raz w słabym przekroju, na przykład na wysokości okien. Dół osiada, a góra spada dalej z nowym środkiem masy.

Po krótkim upadku półka albo rama okienna może zachować kształt. Gra sprawdza, czy da się ustawić ją zgodnie z osiami siatki, czy ma stabilne podparcie i czy miejsce jest wolne. Przy silniejszym uderzeniu materiał rozsypuje się i zsuwa z krawędzi. Lampy i świecące szyldy gasną. Zarówno całe elementy, jak i osiadły gruz wracają do edytowalnej siatki.

### Kurz, dźwięk i kamera

[Gra](src/game.js) dobiera siłę efektów do liczby komórek, materiału w miejscu uderzenia i kwadratu prędkości spadania. [Kurz](src/dust.js) z cegły ma rdzawy odcień, beton daje jasny pył, a szkło i metal wzbijają go mniej. Część emiterów pozostaje dostępna na moment lądowania. Ściany ograniczają boczny ruch obłoków również w podziemiach.

[Dźwięk pęknięcia i huk lądowania](src/sound.js) mają osobne limity. Kierunek źródła wpływa na położenie dźwięku w stereo, a odległość na opóźnienie, głośność i wyrazistość wysokich tonów. [Drgania kamery](src/motion.js) słabną wraz z odległością. Gdy wiele fragmentów spada jednocześnie, kolejne uderzenie wzmacnia drgania tylko wtedy, gdy jest silniejsze od trwającego wstrząsu. Możesz je wyłączyć w **Settings → Camera motion**.

![Zbiornik wieży ciśnień po utracie podparcia](../docs/breakwater/wieza.webp)

## Drzwi i bramy

Gra zapisuje rozpiętość stropów przed montażem [ruchomych drzwi](src/doors.js). Dzięki temu otwarcie bramy nie usuwa podpory stropu. Skrzydło zajmuje komórki w tej samej siatce co ściany. Podczas ruchu zmienia się zarówno kształt przejścia, jak i miejsce, w które trafia narzędzie. Uszkodzenia są przypisane do desek, szyb i segmentów bramy. W ciasnych przejściach skrzydło wsuwa się w ścianę.

W trybie solo skrzydło cofa się, jeśli blokuje je gracz. W sesji Stellarr każdy komputer odtwarza ruch w tym samym kroku symulacji i odsuwa własną postać na wolne miejsce. Pojazdy i gruz mogą zatrzymać bramę w obu trybach. [Testy drzwi](tests/doors.test.js) sprawdzają każde przejście z obu stron, a [test synchronizacji](tests/coop.test.js) odtwarza wybicie szyby i ruch drzwi po dołączeniu kolejnej osoby.

## Wykopy i podparcie

Wysokość ulicy to 0 m. [Podłoże](src/earth.js) ma 64 warstwy o grubości 12,5 cm. Najniższa warstwa i zewnętrzna krawędź przy wodzie pozostają stałe. Ten sam promień narzędzia osiąga ścianę na powierzchni, grunt i wnętrze tunelu. Dopiero usunięcie warstwy stykającej się z podstawą filaru odbiera mu podparcie. Gra uwzględnia to zarówno w teście połączeń, jak i w ocenie nośności stropu. Gruz może osiąść na dnie wykopu.

Położenie kół wyznacza, czy [pojazd](src/lift.js) może kontynuować jazdę. Koło może przejechać nad szczeliną, jeśli część bieżnika nadal ma podparcie. Przy ubytku głębszym niż 37,5 cm na całej szerokości styku pojazd zatrzymuje się. Samochody pozostają na poziomie ulicy. Gra nie symuluje ich spadania w przepaść, zalewania szybów ani osuwania mas ziemi. Wykute w gruncie sklepienia zachowują kształt, dopóki gracz ich nie usunie.

[Test wykopów](tests/excavation.test.js) sprawdza przebicie ulicy, warstwę skały, utratę podparcia filaru, ruch gruzu, odtworzenie terenu i piesze przejście przez podziemia.

## Drzewa

[Drzewa](src/trees.js) na zachodnich wzgórzach, w mieście i w stoczni podlegają tym samym zasadom. Po przecięciu pnia gra sprawdza, czy odłączony fragment zawiera drewno i koronę. Jeśli tak, zachowuje go jako jedną bryłę nawet na granicy kilku fragmentów mapy. Pojedyncze gałązki i kwiaty odpadają jak inne drobne elementy.

[Obrót drzewa](src/topple.js) zaczyna się przy dolnej krawędzi przeciętego drewna. Pień obracający się wokół miejsca cięcia ma własny model ruchu i nie uczestniczy w zderzeniach między swobodnie spadającymi bryłami. Kierunek zależy od położenia środka masy i strony uderzenia. Grawitacja przyspiesza obrót, a moment bezwładności zależy od rozkładu drewna i znacznie lżejszego listowia. W modelu zderzeń końcówki gałęzi ustępują pod ciężarem pnia. Upadek zatrzymuje kontakt drewna lub środkowej części korony z przeszkodą. Gra osadza wtedy materiał w siatce, gdzie można go ponownie zniszczyć.

| Świerk po uderzeniu młotem | Po upadku |
| --- | --- |
| ![Pień obraca się wokół miejsca cięcia](../docs/breakwater/sciecie.webp) | ![Świerk leży wzdłuż nabrzeża](../docs/breakwater/po.webp) |

[Testy drzew](tests/trees.test.js) obejmują wszystkie sześć gatunków i nierówne cięcie świerka powyżej jego najniższych igieł. W tej próbie pień na otwartej przestrzeni musi przechylić się o ponad 74°.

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
| Uderzenie w zabudowę | Przy prędkości poniżej 2,6 m/s pojazd staje. Mocniejsze uderzenie może wybić otwór w ścianie i uszkodzić pojazd. |
| Zderzenie pojazdów | Oba zatrzymują się. Gra wykorzystuje prędkości obu maszyn do wyznaczenia uszkodzeń w miejscu zetknięcia. |
| Spadający gruz | Fragmenty od 24 komórek przy spadaniu sprawdzają kontakt z wokselami auta. Masa i prędkość wpływają na rozmiar uszkodzeń. Trafienie wyhamowuje gruz. |
| Nierówno uszkodzone koła | Pojazd może ściągać na bok. Jedno poważnie uszkodzone koło zmniejsza dostępną moc, dwa uniemożliwiają jazdę. |
| Zniszczenie napędu lub konstrukcji | Gdy wskaźnik stanu spadnie poniżej 27%, pojazd traci napęd. Liczy się najniższy z udziałów zachowanych komórek całego modelu, silnika i ramy. |

[Model jazdy](src/lift.js) prowadzi pojazdy po płaskiej nawierzchni. Samochody i wózki widłowe różnią się położeniem osi skrętu i mocą. Gra upraszcza zderzenia i pomija symulację zawieszenia, przewrotów oraz odkształcania blachy. Uszkodzenia to ubytki w geometrii.

## Wspólna symulacja

W sesji głosowej [gospodarz](src/coop.js) nadaje poleceniom kolejność i numer kroku. W tym samym kroku na każdym komputerze gra przetwarza polecenia, ruch pojazdów, urządzenia, zniszczenia i spalanie. Sterowanie pojazdem zajmuje sześć bitów. Zwolnienie kabiny po odłączeniu kierowcy trafia do wspólnego dziennika, aby późniejsze odtwarzanie historii zachowało tę samą kolejność.

Protokół `breakwater.v5` zachowuje w [zapisie binarnym](src/codec.js) **18 bajtów na zdarzenie**. Współrzędne początku promienia narzędzia mają krok **1/384 m**, czyli 1/48 boku woksela. Przy szerokości mapy 240 m współrzędna X wymaga 17 bitów. Jej najwyższy bit trafia do wolnego miejsca w polu wysokości. Pozostałe 15 bitów pola wysokości zapisuje teraz liczbę ze znakiem. Format 4 nadal można odczytać z wysokością nieujemną. Przy odczycie starszych zapisów w formatach 2 i 3 gra przesuwa pozycje o 48 m na wschód, zgodnie z położeniem miasta względem parku.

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
| [Zorza Physics](tests/rigid.test.js) | Przekazanie pędu i obrót po zderzeniu w powietrzu, przelot przez otwór, odbicie krawędzią, upadek z dwóch wysokości oraz zgodność wyników przy 40 i 144 klatkach na sekundę. |
| [Konstrukcje](tests/structure.test.js) | Utrata podparcia jednego skrzydła hotelu, przebicie stropu, wtórny podział ściany, wygaszenie szyldu oraz kolejka ponad 64 części. W swobodnym spadku z bezruchu drewno, beton i stal pokonują 1,25 m przez pierwsze 0,5 s i 11,25 m przez pierwsze 1,5 s. |

[Testy dzielnicy](tests/district.test.js) sprawdzają także oba pulpity i odtworzenie siatki po restarcie. Osobne próby obejmują [kurz](tests/dust.test.js), [dźwięk](tests/sound.test.js) i [reakcję kamery](tests/motion.test.js).

## Granice modelu

Model nośności przybliża zachowanie budynków na potrzeby gry. Względne masy, wytrzymałość i progi pękania nie służą do obliczeń inżynierskich. Limit aktywnych brył wynosi **64**. Ograniczona liczba prostopadłościanów i próbek kontaktu pozwala symulować duże zawalenia, ale drobne występy mogą czasem minąć się bez zderzenia. Fragmenty mniejsze niż pięć wokseli trafiają do osobnej puli maksymalnie 480 znikających odłamków. Gracz nie otrzymuje obrażeń.

[Granice lądu](src/geography.js) ograniczają ruch graczy i pojazdów oraz miejsca osadzania gruzu. Od zachodu granica biegnie wzdłuż nieregularnej linii brzegowej parku. Na wschodzie obejmuje wysunięte nabrzeże stoczni i 13-metrowy pas lądu z drogą do przystani. [Test trasy](tests/coast.test.js) sprawdza obrys auta na łukach, przy wjazdach i w otwartej strefie przeładunku. Promienie mogą przecinać przestrzeń nad wodą.

[Odległe wybrzeże](RENDERING.md#linia-brzegowa-i-odległe-wybrzeże) jest dekoracją. Obiekty za granicami mapy, w tym latarnia na wyspie, statki w odległym porcie i wiadukt, nie mają kolizji ani podpór. Zmiana ich szczegółowości wraz z ruchem kamery nie wpływa na stan symulacji.

## Materiały porównawcze

[Analiza renderera Juana Diego Montoyi](https://juandiegomontoya.github.io/teardown_breakdown.html) opisuje budowę obrazu. Nie zawiera pełnego modelu wytrzymałości budynków ani krzywej ruchu kamery podczas chodu. Domyślna grawitacja pochodzi z [dokumentacji SetGravity](https://teardowngame.com/modding/api.html#SetGravity). [Wpis Dennisa Gustafssona](https://blog.voxagon.se/2020/11/18/teardown-quicksave.html) opisuje reprezentację danych wokselowych do fizyki. [Film z wieżowcami](https://www.youtube.com/watch?v=KvLGiK7ma6k&t=573s) pokazuje rozpad dużych fragmentów w zmodyfikowanej grze. Służył do oceny wyglądu i tempa.

| Projekt | Rozwiązanie przydatne do porównania |
| --- | --- |
| [three-voxel-destruction](https://github.com/sbobyn/three-voxel-destruction) · [demo](https://three-voxel-destruction.vercel.app/) | Scena miejska z 94 tys. wokseli. Każdy woksel jest bryłą w solverze GPU. Projekt dobiera limit luźnych elementów do wydajności urządzenia. |
| [PhoxelVase](https://github.com/nickponline/PhoxelVase) | Budynek składa się z brył połączonych w graf. Obliczenia obciążeń wskazują, które połączenia pękają. Rapier odpowiada za ruch uwolnionych elementów. |
| [Tetrafract](https://github.com/sh1ftmaker/tetrafract) · [demo](https://sh1ftmaker.github.io/tetrafract/) | Rozrywanie siatki czworościanów na GPU i odrębne efekty dla szkła, drewna, stali i kamienia. |
| [Voxel Demolition](https://github.com/JerzySukiennik/voxel-demolition) | Przeglądarkowa gra z mapami do rozbiórki i pojazdami. Korzysta z Three.js i Rapiera w WebAssembly. |

W Breakwater woksel ma bok 12,5 cm. Wspólny ruch większych fragmentów pozwala zachować drobne detale bez symulowania osobnej bryły dla każdej kostki. Te projekty służyły jako porównanie. Kod gry i budynki powstały osobno, a silnikiem pozostała [Zorza.js](https://github.com/Arkazzae/zorza.js).
