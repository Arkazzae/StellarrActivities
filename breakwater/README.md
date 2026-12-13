# Breakwater · Stocznia Północna i Dzielnica Młyńska

![Breakwater · ilustracja hali 07 podczas rozbiórki](public/cover.webp)

Prom czeka przy nabrzeżu. Trzy skrzynie zostały w hali remontowej, magazynie i bosmanacie. Zanim podniesiesz pierwszą, masz czas na zwiad i przygotowanie skrótów. Po jej zabraniu zostaje **90 sekund** na zebranie pozostałych i powrót do miejsca startu.

[Wszystkie aktywności](../README.md) · [Historia zmian](CHANGELOG.md) · [Renderowanie](RENDERING.md) · [Fizyka budynków](PHYSICS.md) · [Licencje](public/licenses/)

## Uruchomienie

Potrzebujesz Node.js 26, pnpm 12 i przeglądarki z WebGPU lub WebGL 2. W katalogu `breakwater` wykonaj kolejno

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

Otwórz [grę na localhost](http://localhost:5189/). W stopce menu zobaczysz, z którego interfejsu graficznego korzysta silnik. Możesz też wymusić [WebGL 2](http://localhost:5189/?backend=webgl2) albo [WebGPU](http://localhost:5189/?backend=webgpu). Przy spadkach płynności wybierz **Ustawienia → Rozdzielczość → 75%**.

W Stellarr gra działa jako aktywność osobista na komputerze. Suwak dźwięku gry w Stellarr reguluje jej głośność. Do uruchomienia lokalnego wystarczy serwer Vite.

## Dzielnica Młyńska

W menu wybierz **Mapa · Dzielnica Młyńska** albo [wejdź bezpośrednio na plac Hotelowy](http://localhost:5189/?map=city). Ta mapa działa w trybie **Swobodna rozbiórka**. Podejdź do żółtego pulpitu przed sobą, naciśnij **E** i spójrz na ogród zimowy pod szyldem hotelu. Drugi pulpit, po prawej stronie placu, obsługuje wieżę ciśnień. Przytrzymaj **Tab**, żeby znaleźć oba urządzenia.

| Kamienice przy torowisku | Hol hotelu |
| --- | --- |
| ![Kawiarnia, piekarnia i sklep z płytami](../docs/breakwater/kamienice.webp) | ![Schody, klucze i lada recepcji](../docs/breakwater/recepcja.webp) |

Schodami w hotelu wejdziesz na dach, a z parterów sklepów do mieszkań. Klawiszem **E** zgasisz światła w hotelu, zaparzysz kawę w FIKA i włączysz gramofon w sklepie z płytami. W stoczni wyłącznik światła znajdziesz w hali. Zniszczone przełączniki przestają działać.

[Opis zawalania się budynków ze zdjęciami i testami](PHYSICS.md)

## Pierwsze zlecenie w stoczni

Wybierz **Rozpocznij zlecenie** i przytrzymaj **Tab**. Żółte romby wskazują skrzynie, turkusowy symbol oznacza wózek widłowy, a biała strzałka pokazuje Twoją pozycję i kierunek patrzenia. Mapa aktualizuje się po rozbiórce. Zegar biegnie również podczas oglądania mapy.

Do każdej skrzyni da się dojść pieszo. Wypróbuj skrót przez boczną ścianę hali 07, przy łodzi. Gdy celownik zmieni się w pierścień, narzędzie dosięgnie przeszkody. Do skrzyni podejdź na piechotę i naciśnij **E**, gdy zobaczysz podpowiedź. Kolejność zbierania jest dowolna. Po zabraniu trzeciej skrzyni na mapie pojawi się zielony znacznik powrotu.

W trybie **Swobodna rozbiórka** nie ma skrzyń ani limitu czasu. Główny licznik pokazuje bezpośrednio usunięte woksele. Przy większych zawaleniach druga liczba podaje, ile wokseli wprawiono w ruch. W obu trybach opcja **Pauza → Zacznij od nowa** przywraca budynki, gasi ogień i odstawia wózek na miejsce.

## Sterowanie

| Czynność | Klawisz lub przycisk |
| --- | --- |
| Ruch i sprint | W, A, S, D oraz Shift |
| Rozglądanie się | Mysz lub strzałki |
| Skok i kucanie | Spacja oraz C lub Ctrl |
| Wybór narzędzia | 1–5 lub rolka myszy |
| Użycie narzędzia | Lewy przycisk myszy, przytrzymaj dla pracy ciągłej |
| Podniesienie skrzyni, obsługa urządzenia, wejście do wózka lub wyjście | E |
| Jazda wózkiem | W i S do jazdy, A i D do skrętu, Shift do przyspieszenia, Spacja do hamowania |
| Latarka | F |
| Mapa | Przytrzymaj Tab |
| Dźwięk | M |
| Pauza | Esc lub P |

Jeśli przeglądarka blokuje przechwytywanie kursora, przytrzymaj prawy przycisk myszy i przeciągaj, żeby się rozglądać.

**Młot** (1) wykuwa przejścia w lekkich ścianach. **Przecinarka** (2) usuwa węższy pas materiału, a **młot hydrauliczny** (3) wybija największe otwory. **Palnik** (4) zapala odsłonięte powierzchnie łatwopalnych materiałów. **Gaśnica** (5) gasi ogień i na krótko chroni ugaszone miejsce przed ponownym zapłonem.

## Zakres symulacji

Gra zawiera dwie mapy i dwa tryby dla jednej osoby. Ustawienia grafiki, pogody, myszy i dźwięku zapisują się lokalnie, jeśli przeglądarka na to pozwala. Powrót do menu lub przeładowanie strony kończy rozgrywkę. Stan zniszczeń nie przechodzi do następnej sesji.

Każda mapa zajmuje obszar 48 × 48 m. Wysokość edytowalnej części świata wynosi 20 m. Woksel ma bok 12,5 cm. Po wycięciu otworu gra sprawdza, czy sąsiednie fragmenty nadal łączą się z podłożem przez ściany wokseli. Oderwane części spadają i po uderzeniu tworzą gruz. Symulacja upraszcza duże zawalenia do maksymalnie 64 jednocześnie spadających brył. Drobne odłamki z czasem znikają. Płyta nabrzeża i odległy krajobraz pozostają stałe.

[Zorza.js 0.7.1](https://github.com/Arkazzae/zorza.js) odpowiada za renderowanie, cząstki i odmierzanie kroków symulacji. Kod gry w [src/](src/) buduje mapę, oblicza kolizje i obsługuje zniszczenia. [Opis renderowania](RENDERING.md) wyjaśnia, jak zmiany geometrii wpływają na obraz. Przy projektowaniu efektów wykorzystano jako punkty odniesienia [analizę renderera Juana Diego Montoyi](https://juandiegomontoya.github.io/teardown_breakdown.html) i [oficjalny zwiastun Teardown](https://www.youtube.com/watch?v=ttwBelIlLv8). Obie lokalizacje, modele i zasady zlecenia powstały na potrzeby Breakwater.

## Testy i wydanie

| Polecenie w katalogu `breakwater` | Wynik |
| --- | --- |
| `pnpm test` | Testy świata, podparcia konstrukcji, przejść do skrzyń, ognia, wózka i zlecenia |
| `pnpm run build` | Wersja produkcyjna w `dist/` |
| `pnpm run preview` | Podgląd wersji produkcyjnej na [porcie 4189](http://localhost:4189/) |
| `pnpm run test:browser` | Test przez interfejs gry w zainstalowanym Google Chrome, po zbudowaniu `dist/` |
| `BACKEND=webgl2 pnpm run test:browser` | Ten sam scenariusz z wymuszonym WebGL 2 |
| `pnpm run sdk:validate` | Sprawdzenie manifestu i plików w `dist/` po instalacji zależności w katalogu głównym repozytorium |

Test przeglądarkowy zapisuje zrzuty w `.cache/shots/`. Sprawdza ekran ładowania, logo w menu, ustawienia po odświeżeniu, pogodę, oba tryby, mapę, zmianę narzędzi, pauzę, wyburzenie ściany, użycie palnika i gaśnicy, zmianę mapy, zawalenie ogrodu zimowego oraz restart. Pełną kontrolę paczki Stellarr uruchom z katalogu głównego repozytorium poleceniem `bash scripts/check-activity.sh breakwater` po wykonaniu tam `pnpm install --frozen-lockfile`.
