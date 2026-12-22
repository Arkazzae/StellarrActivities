# Breakwater · Mill District

![Breakwater · rozbiórka w Hall 07](public/cover.webp)

Zaczynasz na **Hotel Square**. Na zachodzie przez pagórki parku wije się gruntowa droga. Na wschodzie za **Fish Market** znajdziesz bramę PORT prowadzącą do stoczni [North Shipyard](#north-shipyard).

Park, miasto i stocznia tworzą jedną mapę. Wybierz **Free demolition** i graj we własnym tempie, samodzielnie lub z ekipą do czterech osób na kanale głosowym Stellarr.

[Wszystkie aktywności](../README.md) · [Historia zmian](CHANGELOG.md) · [Renderowanie](RENDERING.md) · [Fizyka budynków](PHYSICS.md) · [Licencje](public/licenses/)

**[Zagraj w publiczne demo solo](https://breakwater-zorza-solo.vercel.app/)**

## Uruchomienie

Potrzebujesz Node.js 26, pnpm 12 i przeglądarki z WebGPU lub WebGL 2. W katalogu `breakwater` wykonaj kolejno

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

Otwórz [grę na localhost](http://localhost:5189/). Interfejs gry jest po angielsku. W stopce menu zobaczysz, z którego interfejsu graficznego korzysta silnik. Możesz też wymusić [WebGL 2](http://localhost:5189/?backend=webgl2) albo [WebGPU](http://localhost:5189/?backend=webgpu). Przy spadkach płynności włącz **Settings → Dynamic resolution** lub wypróbuj **Graphics preset → Medium**.

| Sposób uruchomienia | Liczba graczy |
| --- | --- |
| Vite lub aktywność osobista Stellarr | 1 osoba |
| Kanał głosowy Stellarr | Od 1 do 4 osób we wspólnym świecie |

### Gra z ekipą

Uruchom aktywność na kanale głosowym. Po przydzieleniu miejsca i synchronizacji miasta uaktywni się przycisk **Free demolition**. Przy pełnym składzie gra czeka na zwolnienie miejsca. Przytrzymaj **Tab**, żeby zobaczyć pojazdy i pozycje pozostałych graczy. Kolory strzałek odpowiadają kamizelkom i oznaczeniom na liście ekipy.

Wszyscy widzą skutki działania narzędzi, pożarów, urządzeń i pojazdów. Pauza zatrzymuje tylko Twoje sterowanie. Gdy przeglądasz ustawienia, inni gracze mogą nadal rozbierać miasto. Tylko gospodarz (**Host**) może wybrać **Restart**, co odbuduje świat dla całej ekipy.

Do lokalnej próby z kilkoma graczami uruchom `pnpm run sdk:dev` w katalogu gry. Polecenie buduje aplikację i uruchamia symulator kanału głosowego z pakietu `@stellarr/sdk`. Dodaj drugiego gracza w symulatorze i dołącz do gry w obu oknach.

## Ustawienia grafiki

Otwórz **Settings** w menu głównym lub po wstrzymaniu gry. Przytrzymaj **H** albo przycisk **Hold to preview**, żeby ocenić zmiany bez zasłaniającego obraz menu. Odczyt przy nazwie renderera pokazuje klatki na sekundę i czas klatki. Włącz **FPS counter**, aby widzieć go także w grze.

![Panel ustawień grafiki w wersji 0.1.1](../docs/breakwater/settings.webp)

| Sekcja | Co możesz zmienić |
| --- | --- |
| Display | Wybierz **Low**, **Medium** lub **High**. Po ręcznej zmianie jakości zobaczysz **Custom**. Możesz ustawić stałą skalę obrazu od 50 do 100% albo włączyć automatyczną regulację w zakresie 75–100%. Przy skalowaniu dostępne jest wyostrzanie. |
| World detail | Zmień pogodę, cienie słońca i latarki, odbicia w szybach i kałużach, wodę, jakość ognia i dymu i liczbę wyświetlanych cząstek. Te opcje nie wpływają na wynik rozbiórki. |
| Image | Wybierz ACES, AgX lub Neutral, dostosuj ekspozycję i jej automatyczną regulację. Możesz przełączać cieniowanie narożników, poświatę, głębię ostrości, ziarno i winietę. |
| Camera & sound | Ustaw pole widzenia, czułość myszy, ruch kamery i dźwięk. |

Dostępność TAA, głębi ostrości, automatycznej ekspozycji i poświaty zależy od możliwości urządzenia. **Reset graphics** przywraca domyślną jakość, pogodę i pole widzenia. Zachowuje czułość myszy, ruch kamery i dźwięk.

## Mill District

Podejdź do żółtego pulpitu przed sobą. Gdy zobaczysz **Retract winter garden supports**, naciśnij **E** i spójrz na ogród zimowy pod szyldem hotelu. Drugi pulpit, po prawej stronie placu, obsługuje wieżę ciśnień (**Retract water tower supports**). Przytrzymaj **Tab**, żeby znaleźć oba urządzenia.

Najpierw usłyszysz trzask pękającej konstrukcji, potem huk uderzenia. Obserwuj, jak spadające fragmenty zderzają się ze sobą, obracają i przebijają niższe piętra. Jeśli chcesz obejrzeć zawalenie bez drgań kamery, wyłącz **Settings → Camera motion**.

Główny licznik pokazuje bezpośrednio usunięte woksele. Przy większych zawaleniach **voxels displaced** zlicza woksele w oderwanych fragmentach i wyłomach po uderzeniu gruzu. Żeby przywrócić budynki, ugasić ogień i odstawić pojazdy na miejsce, naciśnij **Esc** i wybierz **Restart**.

### Drzwi i bramy

Podejdź do drzwi z dowolnej strony i naciśnij **E**. W hotelu przeszklone skrzydła rozsuną się na boki, a drzwi pokoi otworzą się na zawiasach. Odsuń się od progu i ponownie naciśnij **E**, żeby je zamknąć. Po wybiciu szyby możesz nadal otwierać drzwi. Otwór zostanie w skrzydle.

W mieście znajdziesz 131 ruchomych drzwi i bram. Każda z trzech bram remizy działa osobno. Otwórz ją pieszo, zanim wjedziesz do środka. Jeśli przy wejściu jest też przełącznik, wyceluj w niego lub w same drzwi i sprawdź podpowiedź przy celowniku.

| Wejście do hotelu | Bramy remizy |
| --- | --- |
| ![Przeszklone drzwi do holu](../docs/breakwater/drzwi.webp) | ![Trzy czerwone bramy z numerami stanowisk](../docs/breakwater/bramy.webp) |

### Kamienice i hotel

| Kamienice przy torowisku | Hol hotelu |
| --- | --- |
| ![Kawiarnia, piekarnia i sklep z płytami](../docs/breakwater/kamienice.webp) | ![Schody, klucze i lada recepcji](../docs/breakwater/recepcja.webp) |

Schodami w hotelu wejdziesz na dach, a z parterów sklepów do mieszkań. Klawiszem **E** zgasisz światła w hotelu, zaparzysz kawę pod szyldem CAFE i włączysz gramofon w sklepie VINYL. Żółte romby na planie wskazują urządzenia. Po zniszczeniu przełącznika znika też jego oznaczenie.

W hotelowej czytelni podejdź do pianina i naciśnij **E**. Wybij kilka klawiszy i zagraj jeszcze raz. W melodii usłyszysz przerwy w miejscach brakujących dźwięków. Na piętrach zajrzyj do sześciu pokoi gościnnych. W jednym z nich malarz zostawił na sztaludze niedokończony obraz wieży ciśnień.

| Balkony od strony placu | Pokój malarza |
| --- | --- |
| ![Markizy i skrzynki z kwiatami na fasadzie hotelu](../docs/breakwater/hotel.webp) | ![Obraz wieży i puszki z farbą przy oknie](../docs/breakwater/malarz.webp) |

| Plan miasta | Market Square |
| --- | --- |
| ![Mapa z sygnaturami pojazdów i urządzeń](../docs/breakwater/plan.webp) | ![Stoliki, latarnie i pierzeja przy rynku](../docs/breakwater/rynek.webp) |
| **Nawa kościoła** | **Suchy dok** |
| ![Organy i witraże](../docs/breakwater/organy.webp) | ![Trawler na podporach przy hali montażowej](../docs/breakwater/doki.webp) |

| Nazwa na mapie | Co można zrobić |
| --- | --- |
| Power Plant | Wejdź między turbiny, zgaś światło na pulpicie przy wejściu i przejdź schodami na dwie galerie. |
| Cinema | Zajrzyj za ladę z popcornem. Z holu wejdź po schodach do kabiny operatora, skąd można wyłączyć projektor. |
| Market Hall i Fountain Square | Przejdź między straganami do schodów na antresolę z kawiarnią. Po drugiej stronie ulicy znajdziesz fontannę z żaglem. |
| PHONE | W budkach przy Hotel Square, Arena 94 i Clinic użyj **E**, żeby zadzwonić do kolejnej budki. Jeśli ktoś uszkodził przycisk w drugiej budce, usłyszysz sygnał zajętości. |
| Station i Tram | Wejdź do stojącego tramwaju i uruchom dzwonek przy stanowisku motorniczego. |
| Park i Auto Shop | Obejrzyj kiosk i pawilon w parku. W warsztacie zwolnij wciągnik, żeby zrzucić podwieszony silnik. |
| [Church i Market Square](src/oldtown.js) | Przejdź główną nawą kościoła i naciśnij **E** przy klawiaturze organów. Po drugiej stronie ulicy znajdziesz rynek z piekarnią i stolikami pod parasolami. |
| Windmill i Conservatory | Wejdź po dwóch ciągach schodów na piętro z przekładnią wiatraka. Przez każdą z trzech naw oranżerii można przejść na wylot. |
| [Dock 5 i Fish Market](src/shipyard.js) | Obejrzyj wręgi łodzi w hali montażowej. Po drugiej stronie ulicy znajdziesz trawler na podporach (**Trawler**) i żółty pulpit żurawia (**Crane**), którym zwolnisz kontener. |
| [Arena 94 i Fire Station](src/campus.js) | Z trybuny widać tablicę wyników. Podejdź do niej od strony ulicy i użyj żółtego pulpitu, żeby zwolnić obie podpory. W remizie zajrzyj do garażu i sypialni strażaków na piętrze. |
| Supply Yard i Clinic | Przejdź od kas między regałami do placu załadunkowego. W przychodni schody łączą trzy kondygnacje. |

### Drzewa i ogrody

Na zachodnim skraju mapy poszukaj wiaty **Hilltop Shelter** i sosnowego grzbietu **Pine Ridge**. Zejdź z gruntowej drogi i przejdź między pagórkami nad brzeg morza. Na planie odnajdziesz zatokę **Birch Bay** i wydmy **Dunes**. W parku przy wieży ciśnień między ławkami znajdziesz świerki, lipy i klony. Przy przychodni kwitną wiśnie, a na nabrzeżu między sosnami i brzozami rosną kępy traw, paprocie i stokrotki. W oranżerii przejdź wzdłuż grządek ze strelicjami i opuncjami.

![Wzgórza w parku na zachodnim skraju dzielnicy](../docs/breakwater/wzgorza.webp)

| Park przy wieży ciśnień | Wiśnie przed przychodnią |
| --- | --- |
| ![Świerki i klony przy ławkach](../docs/breakwater/park.webp) | ![Różowe korony wiśni nad chodnikiem](../docs/breakwater/sad.webp) |
| **Świerki na nabrzeżu** | **Conservatory** |
| ![Świerki nad wodą i kwiaty pod gałęziami](../docs/breakwater/swierki.webp) | ![Strelicje pod szklanym dachem](../docs/breakwater/oranzeria.webp) |

Żeby [przewrócić drzewo](PHYSICS.md#drzewa), uderz młotem w pień pod najniższymi gałęziami. Gdy przetniesz cały przekrój, korona pociągnie za sobą pień. Leżące drewno i gałęzie możesz dalej rozbijać.

### Kopalnia i kanały

Wybierz **Jackhammer** klawiszem **3**. Skieruj wzrok w dół i przytrzymaj lewy przycisk myszy, żeby przebić nawierzchnię. Pod brukiem trafisz na żwir, glinę, kamień i łupek. Najniższa warstwa skały **Bedrock** zatrzyma narzędzie na głębokości 7,875 m. Klawisz **R** przenosi Cię spod ziemi na powierzchnię przy Hotel Square i zachowuje wszystkie zmiany świata.

| Otwór w jezdni | Widok z dna wykopu |
| --- | --- |
| ![Wykop przy zaparkowanym aucie](../docs/breakwater/wykop.webp) | ![Światło wpadające do szybu przez otwór w jezdni](../docs/breakwater/szyb.webp) |

1. Przy przystanku na wschód od hotelu znajdź schody **Sewer Steps** z napisem DOWN. Zejdź 4,5 m pod ulicę i idź do pierwszej komory.
2. Skręć za znakiem **GROTTO** na zachód. W grocie **Crystal Grotto** przejdź obok niebieskich kryształów i torów kopalni do wyjścia **Mine Entrance** przy polnej drodze.
3. Na wschodzie kanał prowadzi do wyjścia **East Drain** przy przystani. Na skrzyżowaniu **Central Junction** możesz też skręcić do jednej z dwóch pompowni.

| Wejście na zboczu | Grota kryształów |
| --- | --- |
| ![Drewniany portal wejścia do kopalni](../docs/breakwater/kopalnia.webp) | ![Kamienne sklepienie i świecące kryształy](../docs/breakwater/krysztaly.webp) |
| Kanał pod miastem | Plan podziemi |
| ![Główny kanał z łukami i rurociągiem](../docs/breakwater/scieki.webp) | ![Droga z kopalni do pompowni i wyjść](../docs/breakwater/podziemia.webp) |

Poniżej 1 m głębokości **Tab** pokazuje plan podziemi. Turkus oznacza korytarze, bursztyn otwory na powierzchnię, a szaroniebieski kolor miejsca z niskim stropem. Plan obejmuje również Twoje wykopy.

### Pojazdy

Możesz poprowadzić **13 pojazdów**. Do wyboru masz cztery kompakty (**Hatchback**), cztery pickupy (**Pickup**), trzy furgony (**Van**) i dwa wózki widłowe (**Forklift**). Jeden z wózków znajdziesz w mieście, drugi w stoczni. Podejdź do wolnej kabiny, naciśnij **E** i zostaw miejsce na wysiadanie. Każdy pojazd ma jedno miejsce dla gracza. Tramwaj i samochód na podnośniku są częścią zabudowy.

Wśród aut znajdziesz taksówkę, kompakt z bagażnikiem dachowym i pickupy przewożące ładunki. Półki w furgonach, skrzynki i deski na pakach też można zniszczyć.

W czasie jazdy mysz obraca kamerę wokół pojazdu. Po chwili wraca ona za jadące auto. Światła słabną, gdy wybijesz reflektory. Uszkodzony silnik zaczyna dymić.

Kompakt jest najszybszy, a wózek skręca inaczej niż samochody. Uderzenia w budynki i inne auta, spadające fragmenty oraz narzędzia mogą uszkodzić pojazd. Po uszkodzeniu koła maszyna traci moc i może ściągać na bok. Dwa uszkodzone koła lub poważne zniszczenie podwozia albo silnika unieruchamiają pojazd. Restart przywraca całą flotę.

| Pickup przy warsztacie | Ten sam pickup po rozbiciu przodu |
| --- | --- |
| ![Pickup i jego odbicie na jezdni](../docs/breakwater/pickup.webp) | ![Uszkodzony silnik dymi, w odbiciu widać ubytek karoserii](../docs/breakwater/rozbity.webp) |

[Widok podczas jazdy](../docs/breakwater/jazda.webp) · [Opis zawalania się budynków ze zdjęciami i testami](PHYSICS.md)

## North Shipyard

Z **Hotel Square** kieruj się wzdłuż torów na północ. Na skrzyżowaniu skręć na wschód w stronę **Dock 5**. Za targiem **Fish Market** droga zwęża się i prowadzi przez bramę **PORT**. Całą trasę możesz pokonać pieszo albo przejechać autem. Przytrzymaj **Tab**, żeby sprawdzić drogę.

| Wjazd od strony targu | Hall 07 |
| --- | --- |
| ![Brama PORT przy wjeździe do North Shipyard](../docs/breakwater/wjazd.webp) | ![Widok na Hall 07 z placu stoczni](../docs/breakwater/stocznia.webp) |

Za bramą zajrzyj do magazynu **Warehouse** i przejdź pod żurawiem. Na lewym filarze przy podnoszonej bramie **Hall 07** znajdziesz zielony przełącznik światła. Gdy zobaczysz **Turn off Hall 07 lights**, naciśnij **E**, żeby zgasić lampy, i włącz latarkę klawiszem **F**. Przy łodzi spróbuj wybić przejście przez boczną ścianę. Gdy celownik zmieni się w pierścień, narzędzie dosięgnie przeszkody.

Na drugim końcu placu wejdź do bosmanatu **Dock Office**. Naciśnij **E** przy pulpicie syreny portowej (**Sound the harbor horn**), żeby nadać dwa długie sygnały. Na planie oba przełączniki mają oznaczenia **HALL LIGHTS** i **HARBOR HORN**.

## Ferry Landing

Za bramą PORT skręć w prawo. Jezdnia zwęża się między magazynem i placem stoczni. Dalej biegnie wzdłuż wody obok dźwigu, przystani **Ferry Landing** i remizy. Za kliniką łuk wyprowadza z powrotem do miasta. Z nadbrzeżną drogą łączą się trzy ulice. Na jednej z nich, przy dworcu, stoi wózek z kwiatami pod pasiastą markizą.

Po drugiej stronie przejścia dla pieszych znajdziesz kasę **TICKETS**, zadaszoną poczekalnię i ławki. Wiatę, lampy, barierki i urządzenia przeładunkowe możesz rozbierać. Prom **ISLE** czeka na wodzie poza zasięgiem gracza.

| Droga wzdłuż nabrzeża | Przystań promowa |
| --- | --- |
| ![Widok z góry na nadbrzeżną drogę i prom](../docs/breakwater/bulwar.webp) | ![Pomost i prom ISLE](../docs/breakwater/prom.webp) |

## Sterowanie

| Czynność | Klawisz lub przycisk |
| --- | --- |
| Ruch i sprint | W, A, S, D oraz Shift |
| Rozglądanie się | Mysz lub strzałki |
| Skok i kucanie | Spacja oraz C lub Ctrl |
| Wybór narzędzia | 1–9, 0 lub rolka myszy |
| Użycie narzędzia | Lewy przycisk myszy, przytrzymaj dla pracy ciągłej |
| Otwieranie i zamykanie drzwi lub bram, obsługa urządzeń, wsiadanie i wysiadanie | E |
| Jazda | W i S do jazdy, A i D do skrętu, Shift do przyspieszenia, Spacja do hamowania |
| Latarka | F |
| Powrót spod ziemi na powierzchnię | R |
| Mapa | Przytrzymaj Tab. Kółko myszy zmienia powiększenie, a strzałki przesuwają plan. |
| Dźwięk | M |
| Pauza | Esc lub P |

Jeśli przeglądarka blokuje przechwytywanie kursora, przytrzymaj prawy przycisk myszy i przeciągaj, żeby się rozglądać.

| Klawisz | Narzędzie w grze | Zastosowanie |
| --- | --- | --- |
| 1 | Sledgehammer | Młotem wykujesz przejścia w lekkich ścianach. |
| 2 | Circular saw | Przecinarka usuwa wąski pas materiału. |
| 3 | Jackhammer | Młot hydrauliczny kruszy beton i pozwala kopać pod ulicą. |
| 4 | Blowtorch | Palnik zapala odsłonięte powierzchnie łatwopalnych materiałów. Przytrzymaj go przez chwilę w jednym miejscu, żeby przeciąć blachę lub karoserię. |
| 5 | Extinguisher | Gaśnica tłumi ogień i na krótko chroni ugaszone miejsce przed ponownym zapłonem. |
| 6 | Hydraulic crusher | Szczęki kruszarki wyrywają szeroki fragment ściany. |
| 7 | Tunnel borer | Przytrzymaj przycisk, żeby wydrążyć przejście. Wiertnica sięga do 4 m w głąb przeszkody. |
| 8 | Gravity grip | Chwyć gruz lub oderwij fragment ściany, przenieś go ruchem myszy i puść przycisk. |
| 9 | Cutting laser | Przeciągnij wiązkę po powierzchni. Laser sięga do 25 m i może zapalić krawędź cięcia. |
| 0 | Pulse charge | Kliknij, żeby przyczepić znacznik do stałej powierzchni. Możesz rozmieścić trzy. Klawisz **G** uruchamia Twoje impulsy w kolejności rozmieszczenia. |

| Uderzenie młotem we wrota hali | Palnik przy krawędzi wyłomu |
| --- | --- |
| ![Drewniane odłamki i obuch w chwili odbicia](../docs/breakwater/mlot.webp) | ![Niebieska struga palnika, iskry i ogień na deskach](../docs/breakwater/palnik.webp) |

| Kruszarka przy bramie | Impuls w hali |
| --- | --- |
| ![Szczęki kruszarki po wyrwaniu desek](../docs/breakwater/kruszarka.webp) | ![Fala impulsu i gruz w hali](../docs/breakwater/impuls.webp) |

## Widok za linią brzegową

Poza terenem gry ciągnie się [pas o szerokości 20 m](RENDERING.md#linia-brzegowa-i-odległe-wybrzeże). Przy północnej granicy tory prowadzą do zajezdni tramwajowej, a na południu za ulicą stoją warsztaty i kamienice. Na zachodzie widać wyspy z latarnią. Na wschodzie do stoczni przylega terminal kontenerowy. Obiekty w tym pasie są poza zasięgiem gracza i narzędzi.

| Wyspa z latarnią | Terminal za stocznią |
| --- | --- |
| ![Latarnia i schody od strony morza](../docs/breakwater/latarnia-morska.webp) | ![Suwnica nad torami terminala](../docs/breakwater/port-tlo.webp) |

| Zajezdnia na północy | Zabudowa na południu |
| --- | --- |
| ![Tramwaj przy zajezdni](../docs/breakwater/zajezdnia.webp) | ![Warsztaty i kamienice wzdłuż ulicy](../docs/breakwater/poludnie.webp) |

## Zakres symulacji

Mapa obejmuje **240 × 144 m**. W środku znajduje się miasto o wymiarach **144 × 144 m**. Od zachodu przylega do niego pagórkowaty park z nieregularną linią brzegową, a na wschód wysuwa się stocznia o wymiarach **48 × 48 m**. Na południe od stoczni wzdłuż miasta biegnie nabrzeże o szerokości 13 m. Pozostały obszar zajmuje morze. Siatka sięga 20 m ponad poziom ulicy i 8 m pod nim. Woksel ma bok 12,5 cm.

Po wycięciu otworu lub podkopaniu filaru gra sprawdza, co nadal łączy się z podłożem. Część stropu może pęknąć, choć sąsiednie pomieszczenie wciąż ma podparcie. Znaczenie mają rozstaw i materiał pozostałych podpór, wytrzymałość stropu oraz ciężar tego, co się nad nim znajduje.

Jednocześnie mogą spadać **64 bryły**. Pozostałe fragmenty czekają w widocznej części budynku. Płyta zaczepiona o krawędź może obrócić się na podporze. Po mocnym uderzeniu obie części pękniętej ściany poruszają się dalej. Podparte kawałki zachowują kształt i można je ponownie rozbijać. Drobne odłamki znikają. [Opis fizyki](PHYSICS.md) wyjaśnia, jak gra dzieli konstrukcje i jakie uproszczenia stosuje przy zderzeniach.

Ustawienia grafiki, pogody, myszy i dźwięku zapisują się lokalnie, jeśli przeglądarka na to pozwala. W grze solo powrót do menu lub przeładowanie strony kończy rozgrywkę. W sesji głosowej powrót do menu pozostawia wspólne miasto w ruchu.

### Synchronizacja i ograniczenia sesji

[Manifest](public/stellarr.json) przydziela cztery miejsca i wskazuje gospodarza jako osobę zarządzającą sesją. [Gra osadzona w Stellarr](src/main.js) łączy się z udostępnionym przez aplikację modułem `/_stellarr/sdk/v1.js`. Korzysta z listy uczestników, miejsc, zegara, komunikatów i stanu pokoju. Uwzględnia też głośność aktywności i rozmiar dolnego panelu. W zwykłej karcie przeglądarki działa samodzielnie.

[Gospodarz](src/coop.js) ustala kolejność poleceń i krok symulacji, w którym mają zadziałać. Każdy komputer odtwarza tę samą historię. Pozycje postaci i kierunek patrzenia są przesyłane oddzielnie. Późniejsze dołączenie wymaga odtworzenia dotychczasowych zdarzeń, więc w długiej sesji synchronizacja może potrwać. Po utracie połączenia z gospodarzem gra czeka na wznowienie transmisji lub wybór następcy przez Stellarr.

Co około 5 sekund gospodarz próbuje zapisać [zakodowany dziennik](src/codec.js) w stanie pokoju. W protokole `breakwater.v6` jedno zdarzenie zajmuje w zapisie binarnym 18 bajtów. Współrzędne początku promienia narzędzia mają krok 1/384 m.

Dziennik mieści do 10 500 zdarzeń, o ile zapis ma mniej niż 260 000 bajtów i obejmuje najwyżej 256 różnych identyfikatorów graczy w całej historii. Po przekroczeniu limitu działająca sesja nadal wymienia pełną historię w częściach. Jeśli po rozłączeniu zabraknie jej aktualnej kopii, gra może wrócić do wcześniejszego zapisu. Nie ma trwałego zapisu miasta pomiędzy pokojami.

### Silnik i symulacja

[Zorza.js 0.7.1](https://github.com/Arkazzae/zorza.js) odpowiada za renderowanie, cząstki i zegar gry. [Zorza Physics](src/rigid.js) oblicza ruch i wzajemne zderzenia swobodnie spadających brył w stałym kroku 1/180 s. Breakwater sprawdza kontakt z [aktualną siatką wokseli](src/world.js), ocenia [nośność stropów](src/structure.js) i wyznacza [przebieg pęknięć](src/fracture.js).

[Opis renderowania](RENDERING.md) wyjaśnia, jak zmiany geometrii wpływają na obraz. Przy projektowaniu efektów wykorzystano jako punkty odniesienia [analizę renderera Juana Diego Montoyi](https://juandiegomontoya.github.io/teardown_breakdown.html) i [oficjalny zwiastun Teardown](https://www.youtube.com/watch?v=ttwBelIlLv8). Układ ulic, budynki, modele i dźwięki powstały na potrzeby Breakwater.

## Testy i wydanie

| Polecenie w katalogu `breakwater` | Wynik |
| --- | --- |
| `pnpm run build:demo` | Wersja solo w `.cache/demo`. Także po osadzeniu w ramce działa bez połączenia z SDK. |
| `pnpm test` | Testy świata, [pękania konstrukcji i zderzeń](PHYSICS.md#co-i-jak-sprawdzić), przejść, pożarów, pojazdów, mapy i synchronizacji |
| `pnpm run build` | Wersja produkcyjna w `dist/` |
| `pnpm run preview` | Podgląd wersji produkcyjnej na [porcie 4189](http://localhost:4189/) |
| `pnpm run test:browser` | Test przez interfejs gry w zainstalowanym Google Chrome, po zbudowaniu `dist/` |
| `BACKEND=webgl2 pnpm run test:browser` | Ten sam scenariusz z wymuszonym WebGL 2 |
| `node tests/fire-load.mjs` | Porównanie płynności przed pożarem, podczas rozprzestrzeniania się ognia i zawalania budynków oraz po restarcie |
| `pnpm run sdk:dev` | Budowanie gry i uruchomienie lokalnego symulatora Stellarr w trybie głosowym |
| `pnpm run test:coop` | Budowanie gry i scenariusz z dwoma graczami w symulatorze Stellarr i Chrome |
| `pnpm run sdk:validate` | Sprawdzenie manifestu i gotowej paczki w `dist/` narzędziem Stellarr SDK |

Próba obciążenia w Chrome ustawia kamerę nad tą samą ulicą i podpala odsłonięte powierzchnie na pasie mapy o szerokości 120 m. Wypisuje średnią liczbę klatek na sekundę, 95. percentyl czasu klatki w milisekundach, liczbę płonących komórek i długość kolejki aktualizacji obrazu. Domyślnie używa WebGPU i ustawienia High. Do porównania możesz uruchomić `PRESET=low node tests/fire-load.mjs` albo `BACKEND=webgl2 node tests/fire-load.mjs`. Zrzut z próby znajdziesz w `.cache/fire-load/`.

Test przeglądarkowy zapisuje zrzuty w `.cache/shots/`. Sprawdza między innymi ekran ładowania, menu, ustawienia po odświeżeniu, powiększanie mapy, jazdę, wysiadanie, pauzę, zawalenie ogrodu zimowego i restart. Pełną kontrolę paczki Stellarr uruchom z katalogu głównego repozytorium poleceniem `bash scripts/check-activity.sh breakwater` po wykonaniu tam `pnpm install --frozen-lockfile`.
