# Jak zawala się budynek w Breakwater

[Gra i sterowanie](README.md) · [Renderowanie](RENDERING.md) · [Testy konstrukcji](tests/structure.test.js)

Na [placu Hotelowym](http://localhost:5189/?map=city) wybierz **Swobodna rozbiórka**. Podejdź do żółtego pulpitu przed hotelem i naciśnij **E**. W oknach ogrodu zimowego dobrze widać, jak kolejne piętra tracą podparcie. Drugi pulpit, przy wieży ciśnień, pozwala zobaczyć spadanie dużej bryły z większej wysokości. **Tab** pokazuje oba miejsca.

![Odłamany fragment ogrodu zimowego nad placem](../docs/breakwater/zawalenie.webp)

## Od uszkodzenia do gruzu

1. **Podparcie.** [Symulacja](src/world.js) zaczyna od sąsiadów usuniętych komórek. Szuka drogi przez wspólne ściany wokseli do podłoża. Styk narożnikami nie wystarcza. Przeszukiwanie bardzo dużych fragmentów jest rozkładane na kolejne kroki.
2. **Lokalna utrata nośności.** W [modelu stropów](src/structure.js) poziomy budynku mają zapisaną początkową odległość do pionowych podpór. Po uszkodzeniu gra porównuje nową rozpiętość z pierwotną. Dzięki temu szeroka, nieuszkodzona witryna może pozostać na miejscu, a sąsiednia część piętra zawalić się jeszcze przed odłączeniem całego budynku. Szkło, lampy i listowie nie są liczone jako podpory stropu.
3. **Uwolnienie.** Pulpit [uruchamia mechanizm](src/fixtures.js), który kolejno usuwa krótkie odcinki czterech podpór. Dalszy ruch zależy od aktualnego kształtu budynku. Dotyczy to również uszkodzeń wprowadzonych wcześniej przez gracza. Narzędzia, ogień, wózek i wtórne uderzenia korzystają z tych samych testów połączeń.
4. **Spadanie i obrót.** Oderwany fragment zachowuje geometrię. Środek masy uwzględnia względne ciężary materiałów. Jego przesunięcie względem dolnej części bryły wpływa na kierunek przechyłu. Przyspieszenie w dół wynosi **10 m/s²** dla każdej bryły. Z tej wartości korzystają również gracz, odłamki i przewody. Zorza wykonuje kroki symulacji gry z częstotliwością 90 Hz. Ruch brył dzielimy na odcinki trwające najwyżej 1/180 s.
5. **Uderzenie.** Ciężki fragment może przebić niższy strop, wytracić część prędkości i pociągnąć za sobą kolejne elementy. Wysoka ściana przy mocnym uderzeniu może pęknąć ponownie. Dół osiada, a góra kontynuuje ruch z nowym środkiem masy. Złamany fragment zajmuje miejsce poprzedniego w puli ruchomych brył.
6. **Osadzanie.** Uderzenie rozrzuca gruz w zależności od rozmiaru i prędkości. Komórki zsuwają się po stromych krawędziach i wracają do edytowalnej siatki. Uszkodzone lampy i szyldy tracą zasilanie. [Kurz](src/dust.js) ma osobną rezerwę cząstek dla uderzeń, dzięki czemu pierwsze pęknięcia nie wyczerpują całego limitu. Siła [drgań kamery](src/motion.js) maleje z odległością.

![Zbiornik wieży ciśnień po utracie podparcia](../docs/breakwater/wieza.webp)

## Co i jak sprawdzić

W katalogu gry uruchom `pnpm test`. [Próby fizyki](tests/structure.test.js) sprawdzają między innymi swobodny spadek z bezruchu. Po 0,5 s bryła ma przebyć 1,25 m, po 1,5 s już 11,25 m. Ten sam wynik jest wymagany dla drewna, betonu i stali przy różnych odstępach między klatkami. Inne próby obejmują miejscową utratę podparcia w hotelu, przebicie stropu, pękanie wysokiej ściany, zgaśnięcie szyldu i przeciążenie kolejki brył. [Testy dzielnicy](tests/district.test.js) sprawdzają także osobno oba pulpity i odtworzenie całej siatki po restarcie.

## Granice modelu

Jest to symulacja do gry. Podparcie stropów opiera się na odległościach i progach ustalonych dla mapy. Nie obliczamy rzeczywistych naprężeń materiałów. Jednocześnie poruszają się maksymalnie 64 bryły, a następne czekają w widocznej geometrii. Badamy kolizje z podłożem, budynkami i osiadłym gruzem. Dwie spadające bryły mogą przeniknąć przez siebie. Gracz nie otrzymuje obrażeń. Niewielkie odłamki znikają. Stałe pozostają nawierzchnia i dalsza zabudowa poza placem.

## Materiały porównawcze

[Analiza renderera Juana Diego Montoyi](https://juandiegomontoya.github.io/teardown_breakdown.html) opisuje budowę obrazu. Nie zawiera pełnego modelu wytrzymałości budynków ani krzywej ruchu kamery podczas chodu. Domyślna grawitacja pochodzi z [dokumentacji SetGravity](https://teardowngame.com/modding/api.html#SetGravity). [Wpis Dennisa Gustafssona](https://blog.voxagon.se/2020/11/18/teardown-quicksave.html) opisuje reprezentację danych wokselowych do fizyki. [Film z wieżowcami](https://www.youtube.com/watch?v=KvLGiK7ma6k&t=573s) pokazuje rozpad dużych fragmentów w zmodyfikowanej grze. Służył do oceny wyglądu i tempa.

| Projekt | Rozwiązanie przydatne do porównania |
| --- | --- |
| [three-voxel-destruction](https://github.com/sbobyn/three-voxel-destruction) · [demo](https://three-voxel-destruction.vercel.app/) | Scena miejska z 94 tys. wokseli. Każdy woksel jest bryłą w solverze GPU. Projekt dobiera limit luźnych elementów do wydajności urządzenia. |
| [PhoxelVase](https://github.com/nickponline/PhoxelVase) | Budynek składa się z brył połączonych w graf. Obliczenia obciążeń wskazują, które połączenia pękają. Rapier odpowiada za ruch uwolnionych elementów. |
| [Tetrafract](https://github.com/sh1ftmaker/tetrafract) · [demo](https://sh1ftmaker.github.io/tetrafract/) | Rozrywanie siatki czworościanów na GPU i odrębne efekty dla szkła, drewna, stali i kamienia. |
| [Voxel Demolition](https://github.com/JerzySukiennik/voxel-demolition) | Przeglądarkowa gra z mapami do rozbiórki i pojazdami. Korzysta z Three.js i Rapiera w WebAssembly. |

Sama dzielnica w Breakwater ma ponad 600 tys. zajętych komórek przed wydzieleniem wózka. Wspólny ruch większych fragmentów pozwala zachować drobne detale bez symulowania osobnej bryły dla każdej kostki. Te projekty służyły jako porównanie. Kod gry i budynki powstały osobno, a silnikiem pozostała [Zorza.js](https://github.com/Arkazzae/zorza.js).
