# Slipstream · Orbital 07

Samochodowa piłka nożna w przeglądarce. W menu na murawie obejrzysz swoje auto i piłkę. Na kanale głosowym Stellarr zagrasz w zespołach od 1v1 do 4v4. Możesz zagrać z Viperem, pobić swój rekord strzelecki albo poćwiczyć manewry na pustym boisku.

[Wszystkie aktywności](../README.md) · [Historia zmian](CHANGELOG.md) · [Licencje](public/licenses/)

## Uruchomienie

Do pracy nad grą użyj Node.js 26 i pnpm 12. Z katalogu `slipstream` wykonaj `pnpm install --frozen-lockfile` i `pnpm run dev`, a potem otwórz [grę](http://localhost:5186). Gra używa Zorza.js 0.7.1 i automatycznie wybiera WebGPU lub WebGL 2. Parametry `?backend=webgpu` i `?backend=webgl2` pozwalają sprawdzić oba warianty. Wybierz **Graj → Klasyczny → Rozpocznij**. Pierwsze naciśnięcie gazu, skrętu, skoku lub dopalacza uruchamia zegar. W trybie solo atakujesz pomarańczową bramkę niezależnie od koloru lakieru.

`pnpm run portable` tworzy niezależny plik `dist/Slipstream.html`. Można go przenieść i otworzyć bezpośrednio bez serwera i internetu. `pnpm run build` tworzy zwykłą wersję do serwowania przez HTTP.

## Stellarr

| Niebiescy · gospodarz | Pomarańczowi · drugi gracz |
| --- | --- |
| ![Pulsar przyspiesza w stronę piłki](../docs/slipstream/blue.webp) | ![Atlas atakuje niebieską bramkę](../docs/slipstream/orange.webp) |

Na kanale głosowym wybierz **Graj online**. Gospodarz ustawia rozmiar drużyn od 1v1 do 4v4, długość meczu (2, 3, 5 lub 10 minut) i opcjonalnie nieograniczony boost. Potrzeba przynajmniej dwóch osób. Kiedy wszyscy kierowcy wybiorą **Jestem gotowy**, boty uzupełnią składy do wybranego rozmiaru. Pod zegarem zobaczysz, w której grasz drużynie. Przy remisie wygrywa zdobywca kolejnego gola.

Po bramce klawisz Spacja, A na Xboksie, ✕ na PS4 lub przycisk **Pomiń** kończy powtórkę na twoim ekranie. Gdy zrobią to wszyscy kierowcy, gra od razu przechodzi do następnego etapu. Przed kolejnym wznowieniem zobaczysz wspólne odliczanie 3, 2, 1. Czas na obejrzenie powtórki i odliczanie nie pomniejsza czasu gry. Powtórki możesz też wyłączyć w ustawieniach.

Esc otwiera menu bez zatrzymywania meczu sieciowego. Wyjście kierowcy przerywa mecz. Aby przekazać miejsce innej osobie, w lobby wybierz **Zwolnij miejsce**. Przy zmianie gospodarza rozpocznijcie nowy mecz. Pozostali uczestnicy mogą grać solo. Profil kariery, garaż i ustawienia zapisują się na koncie. Suwak Stellarr reguluje cały miks. **Ustawienia → Auto** śledzą język Stellarr. Możesz również wybrać PL lub EN na stałe. Poza Stellarr domyślnym językiem jest polski.

- `pnpm run sdk:dev` uruchamia lokalny symulator. Użyj **New player** w narzędziach Stellarr i otwórz lobby w każdym oknie.
- `pnpm run test:duel` sprawdza dwie sesje gry przez SDK, powrót do lobby, odczyt profilu po przeładowaniu i tryb osobisty. Wariant `TEAMS=1 pnpm run test:duel` łączy trzech graczy i bota w meczu 2v2. Wariant `REPLAY=1 pnpm run test:duel` sprawdza bramkę, pomijanie powtórki i odliczanie u obu graczy. Potrzebny jest Chrome.
- `pnpm run sdk:validate` sprawdza manifest i pliki gry, a `pnpm run sdk:pack` tworzy paczkę w `.stellarr-release`.

W meczu sieciowym host symuluje fizykę 120 razy na sekundę. Klient przewiduje ruch między migawkami i przyjmuje wynik od hosta. Sterowanie i migawki korzystają z wiadomości Stellarr z opcją `latest`. Polecenia skoku niosą licznik i kierunek manewru. Chwilowe przerwy w dostawie pakietów zatrzymują grę, a dłuższe rozłączenie przerywa mecz. Powtórka jest odtwarzana lokalnie z bufora pozycji.

## Menu i garaż

W menu użyj myszy, dotyku, strzałek i Enter lub krzyżaka lub lewej gałki i A / ✕ na padzie. Esc albo B / ○ na padzie cofa o jeden ekran. Żeby obrócić model, przeciągnij go albo użyj klawiszy Q i E lub przycisków LB i RB lub L1 i R1. **Esc**, **Menu** na Xboksie albo **Options** na PS4 otwiera menu meczu. Widzisz aktualne składy, wynik i zegar. W trybie solo symulacja czeka na wznowienie. W meczu sieciowym czas nadal płynie, a sterowanie jest zwolnione. Ustawienia, język i schemat sterowania zmienisz bez opuszczania boiska. W treningu wybierzesz tu również ćwiczenie. Esc cofa najpierw do listy, a potem do gry. **Menu główne** kończy bieżącą rozgrywkę.

W **Garażu** znajdziesz trzy nadwozia. Pulsar ma szerokie błotniki i tylne skrzydło, Vector niski klinowy przód, a Atlas reflektory dachowe i koło zapasowe. Wszystkie korzystają z tych samych wymiarów kolizyjnych i fizyki. Do wyboru masz cztery malowania, dziesięć kolorów i cztery zestawy efektów. Podgląd boosta pokazuje pracę dysz z tyłu auta. Podgląd gola przenosi kamerę pod bramkę i pokazuje wybraną eksplozję.

**Kariera** zlicza gole, ukończone mecze, wygrane i rekordy w trybie Napastnik. Ukończenie meczu lub próby daje 50 PD, każdy gol 15 PD, a wygrana dodatkowe 50 PD. Poziom rośnie co 500 PD. Trening i przerwane mecze są pomijane. Wszystkie elementy garażu są dostępne od początku.

Poza Stellarr wyposażenie, ustawienia i statystyki zapisują się w przeglądarce pod kluczem `slipstream.profile.v1`. Zapis jest lokalny dla danego adresu gry. Plik offline może korzystać z osobnego zapisu. Gdy przeglądarka blokuje zapis, postęp zostaje tylko w otwartej sesji. W **Ustawieniach** możesz wyłączyć powtórki, ograniczyć ruch w menu lub włączyć tryb wydajności z niższą rozdzielczością i wyłączonymi cieniami dynamicznymi.

## Tryby

| Tryb | Zasady |
|---|---|
| Klasyczny | Mecz 1v1–4v4 przez 2, 3, 5 lub 10 minut, z opcją nieograniczonego boosta. Przy remisie pierwsza bramka w dogrywce kończy mecz. |
| Turbo | Mecz 90 sekund z nieograniczonym boostem dla obu stron i dogrywką przy remisie. |
| Złoty gol | Mecz 1v1–4v4 bez zegara do pierwszego gola. |
| Napastnik | Masz minutę na zdobycie jak największej liczby goli. Podania zmieniają się co sześć sekund lub po bramce. Pasek pod zegarem pokazuje czas na strzał. |
| Trening | Wybierz swobodną jazdę, prowadzenie, podanie lub lob. Na boisku jesteś sam i masz pełny boost. |

W trybach Klasyczny, Turbo i Złoty gol możesz ustawić wielkość drużyny i poziom botów. Na łatwym Viper nie korzysta z boosta. Na trudnym wcześniej reaguje na tor piłki i szybciej do niej dojeżdża.

## Sterowanie

| Akcja | Klawiatura i mysz | Xbox | PS4 |
|---|---|---|---|
| Gaz i hamulec lub cofanie | W / S lub ↑ / ↓ | RT / LT | R2 / L2 |
| Skręt | A / D lub ← / → | Lewa gałka | Lewa gałka |
| Skok lub pominięcie powtórki | Spacja lub prawy przycisk myszy | A | ✕ |
| Dopalacz | B lub lewy przycisk myszy | B | ○ |
| Drift | Shift | X | □ |
| Pochylenie w locie | S podnosi przód, W go opuszcza | Lewa gałka | Lewa gałka |
| Obrót wokół osi auta | Q / E | LB / RB | L1 / R1 |
| Przełączenie kamery | C | Y | △ |
| Widok wstecz | Przytrzymaj R | Wciśnij prawą gałkę | R3 |
| Ustawienie piłki i auta w treningu | T | View | Share |
| Prowadzenie / podanie / lob | 1 / 2 / 3 | Krzyżak ← / ↑ / → | Krzyżak ← / ↑ / → |
| Pauza i wybór trybu | Esc lub P | Menu | Options |

Gra korzysta z Gamepad API przeglądarki. Po podłączeniu kontrolera naciśnij przycisk, aby gra mogła go wykryć. W menu **Sterowanie** sprawdzisz dowolny układ przycisków również bez podłączonego pada.

Przytrzymaj skok, żeby wybić się wyżej. Drugi skok z kierunkiem wykonuje przewrót. Żeby polecieć, podnieś przód auta i włącz dopalacz. Na ścianę można wjechać bez skoku. W trybie Klasycznym i Złotym golu zaczynasz z jedną trzecią zbiornika. Małe pola dodają 12 jednostek dopalacza i odnawiają się po 4 sekundach. Duże napełniają zbiornik i wracają po 10 sekundach. Krótkie naciśnięcie uruchamia dopalacz na co najmniej 0,1 s, o ile wystarczy paliwa.

Przy prędkości około 79 km/h za autem pojawiają się smugi. Trafienie rywala przednim zderzakiem w tym stanie wyłącza jego auto z gry na 3 sekundy. Potem wraca na swoją połowę z jedną trzecią zbiornika.

Klawisz H otwiera sterowanie, a M przełącza dźwięk. Na urządzeniach dotykowych dostępne są przyciski ekranowe.

## Dźwięk

Po pierwszej interakcji w menu usłyszysz **Euphoric Ascent** (3:21,56). Kolejny utwór, **Where the Colors Change** (3:29,88), gra także na ekranie wyników i płynnie przechodzi do menu. Trzeci w kolejce jest **We Come Alive** (4:06,00), a po nim album zaczyna się od nowa. Opcja **Muzyka podczas meczu** jest domyślnie wyłączona. Włącz ją, aby muzyka grała ciszej pod odgłosami meczu. Wszystkie trzy utwory są w formacie Ogg Opus, stereo 48 kHz, VBR 96 kb/s. Razem zajmują 8,45 MB.

W **Ustawieniach** możesz osobno regulować głośność ogólną, silniki, efekty, trybuny i muzykę. Po przesunięciu suwaka usłyszysz krótką próbkę. Wyciszenie klawiszem **M** zachowuje poziomy miksera. Poziomy i wyciszenie zapisują się w profilu.

W **Garażu** kliknij nadwozie, żeby posłuchać silnika. Pulsar ma cztery cylindry, Vector sześć, a Atlas osiem. Obroty reagują na obciążenie, zmianę biegu i oderwanie kół od ziemi. Wybór efektów zmienia brzmienie dysz i eksplozji gola. Oba dźwięki można sprawdzić w podglądzie.

W meczu położenie piłki i Vipera słychać w stereo względem kamery. Przy mocnym uderzeniu blisko auta silnik na moment cichnie. Odbicie od murawy jest krótkie, a po trafieniu w słupek lub poprzeczkę słychać metaliczny pogłos. Gdy piłka odrywa się od trawy, ustaje odgłos toczenia. Trybuny reagują na mocne strzały, akcje pod bramką i gole. W treningu trybuny milczą.

Krótki, opadający dwudźwięk oznacza wyczerpanie boosta. Osobne sygnały towarzyszą rozpoczęciu gry, ostatnim pięciu sekundom na zegarze, dogrywce i przejściu do powtórki. Powtórki odtwarzają kontakty w zwolnionym tempie.

Dźwięk powstaje lokalnie po pierwszym naciśnięciu klawisza, kliknięciu lub dotknięciu ekranu. Najczęstsze uderzenia — mocne strzały, miękkie dotknięcia, odbicia od murawy i zderzenia aut — odtwarzają małe próbki dołączone do gry, a wszystko inne syntezuje Web Audio. Gra nie pobiera dźwięku z sieci.

## Manewry

Wybierz **Esc → Trening**. Skróty **1**, **2** i **3** ustawiają akcję od nowa i czekają na pierwszy ruch. W trybie prowadzenia piłka spoczywa nad maską. Przy podaniu toczy się do auta, a przy lobie nadlatuje wysokim łukiem. Klawisz **T** wraca do standardowego ustawienia.

- **Skręt i poślizg**. Przytrzymaj Shift podczas skrętu. Po zwolnieniu ręcznego koła stopniowo odzyskają przyczepność. W locie Shift i A lub D pozwalają obracać auto wokół osi podłużnej.
- **Przewrót**. Po pierwszym skoku puść Spację. Naciśnij ją drugi raz z kierunkiem. W i D dają przewrót ukośny. Po zakończeniu podtrzymywania pierwszego skoku masz 1,25 s na drugi skok, o ile auto nie wyląduje wcześniej. Gdy piłka podeprze co najmniej trzy koła, odzyskasz przewrót. Przy bocznym salcie dodatkowa prędkość zależy od tego, jak szybko jedziesz wzdłuż osi auta.
- **Half flip**. Cofnij, skocz, a potem wykonaj drugi skok z S. W połowie przewrotu przejdź z S na W, żeby wyhamować obrót. Użyj Q albo E, żeby ustawić koła w dół.
- **Wavedash**. Jadąc do przodu, krótko naciśnij skok i delikatnie unieś nos klawiszem S. Tuż przed przyziemieniem naciśnij W i skok. Gdy koła złapią nawierzchnię, auto zachowa poziomy impuls przewrotu.
- **Lot do piłki**. Na ustawieniu 3 zacznij od dopalacza. Podskocz z S i puść kierunek przed drugim skokiem. Skoryguj kąt krótkim naciśnięciem W. Jeśli skończysz na dachu, skok pomoże wrócić na koła.

### Lądowanie i odzyskanie kontroli

Po przewrocie auto zachowuje część prędkości obrotowej. Po krótkiej blokadzie pochylenia przytrzymane W lub S znowu zmienia kąt w locie. Żeby wylądować płasko, puść kierunek albo skoryguj obrót w przeciwną stronę.

Pierwsze dotknięcie murawy jedną stroną nie odnawia skoku. Gdy auto jest przechylone, o dalszym ruchu decydują obrót, prędkość poprzeczna i tarcie. Shift ogranicza przyczepność boczną przy lądowaniu. Jeśli auto zostało na boku lub dachu, naciśnij Spację, żeby obrócić je na koła.

Podczas ślizgu na boku lub dachu możesz nadal trzymać Shift i gaz. Krótkie odbicia od nawierzchni nie włączają sterowania w locie. Po powrocie na koła gaz działa od razu, nawet jeśli auto wciąż sunie bokiem.

## Proporcje boiska i kamery

**Esc → Ustawienia → Stabilizacja kamery** jest domyślnie włączona. W czasie gry utrzymuje stałe pole widzenia, usuwa wstrząsy przy kontaktach i ogranicza obrót, kiedy piłka mija dach. Suwak **Tempo obrotu** zmienia szybkość śledzenia piłki od 60 do 100% (domyślnie 85%). Przy wolniejszym obrocie szybko mijająca piłka może na chwilę zniknąć z kadru. Użyj C, Y lub △, aby przełączyć widok za autem. Wyłączenie stabilizacji przywraca szybsze śledzenie z dynamicznym polem widzenia.

Pełne boisko ma 116 × 146 jednostek, a bramka ma 25,6 jednostki szerokości. Bryła kolizyjna auta ma 1,69 jednostki długości i 1,2 szerokości. Średnica piłki wynosi 2,63. Przy prędkości maksymalnej równej 32,775 jednostki na sekundę przejazd między liniami bramkowymi zajmuje 4,45 s. Na starcie auto stoi 54 jednostki od środka, a dojazd do pierwszego kontaktu z włączonym dopalaczem trwa około 2,44 s przy trzymaniu samego dopalacza w meczu i 2,34 s przy równoczesnym wciskaniu gazu.

Dla porównania [wymiary boiska i wartości fizyczne z RLBot](https://wiki.rlbot.org/v4/botmaking/useful-game-values/) oraz [wymiary bryły kolizyjnej Octane](https://liquipedia.net/rocketleague/Cars/Octane) dają około 86,8 długości auta między bramkami. W Slipstream ten stosunek wynosi 86,4. Rozmiar auta na ekranie zależy także od pola widzenia, orientacji nadwozia i proporcji ekranu.

## Fizyka w JavaScripcie

Symulacja wykorzystuje kod przeniesiony do JavaScriptu z projektu [RocketSim, wersja c2baacb](https://github.com/ZealanL/RocketSim/tree/c2baacb8f4b441dd8505e63c2aeb5a1679b60b02) autorstwa ZealanL. Źródłem równań były `RLConst.h`, `Car.cpp`, `btVehicleRL.cpp`, `Arena.cpp`, `Ball.cpp` i `BoostPad.cpp`. [Licencja MIT projektu](public/licenses/RocketSim.txt) jest też dołączana do wersji offline. Symulacja działa w JavaScripcie z krokiem 1/120 s. Gra nie ładuje WebAssembly, bibliotek natywnych ani plików kolizji z zewnętrznej gry.

Port obejmuje mechaniki standardowego meczu z jedną piłką. Zachowuje własną geometrię auta i areny, rozkład pól doładowania, sterowanie, kamerę, trening i zasady meczu Slipstream. Kontakt z boiskiem wyznacza funkcja odległości do powierzchni. Przy starcie i lądowaniu symulacja wyznacza zasięg, nacisk i punkt styku każdego koła z nawierzchnią. Obciążone koła mogą wciąż przenosić siłę napędową na początku skoku. Gdy auto wraca na koła, sprężyny wyhamowują obrót i dopiero wtedy wysokość jazdy stabilizuje się na profilu nawierzchni.

Przy upadku przodem auto może się jeszcze obrócić na dach. Kierowca zachowuje kontrolę nad obrotem w czasie odbicia. Gdy nadwozie przestaje się obracać, przytrzymanie gazu i Shiftu nie powinno wznowić salta. Powrót z dachu lub boku na koła wymaga skoku, jeśli auto samo się nie przetoczy.

## Porównanie z RocketSim

Po uruchomieniu serwera otwórz [porównanie 3D](http://localhost:5186/benchmarks/). Polecenie `pnpm run compare` tworzy też samodzielny plik `dist/Porownanie.html`. Jeśli chcesz mieć obie wersje offline w katalogu `dist`, uruchom najpierw `pnpm run portable`, a potem `pnpm run compare`. Zwykła kompilacja gry czyści zawartość tego katalogu.

W każdym z ośmiu manewrów ten sam zestaw sygnałów sterowania trafia do trzech symulacji. Dwa zapisane przebiegi to natywny RocketSim i Slipstream 7. Trzeci powstaje w przeglądarce z bieżącego kodu jazdy i piłki. Widok używa jednego modelu auta oraz wspólnej kamery. Spacja zatrzymuje odtwarzanie, a strzałki zmieniają czas o 1/120 s. Kliknij wykres albo maksimum wybranej wersji, żeby ustawić czas porównania.

Wykres pozycji pokazuje odległość od wzorca w przestrzeni 3D. W próbie strzału dotyczy piłki, w pozostałych próbach auta. Kąt mierzy pełną różnicę orientacji nadwozia. Prędkość oznacza bezwzględną różnicę wartości prędkości auta. Poniżej są maksima dla całej próby.

| Manewr | Pozycja w wersji 7 | Pozycja obecnie | Kąt w wersji 7 | Kąt obecnie |
|---|---:|---:|---:|---:|
| Start z boostem | 113,25 cm | < 0,01 cm | 13,27° | < 0,01° |
| Salto w przód | 2,23 cm | 0,02 cm | 2,71° | 0,05° |
| Salto w bok | 4,58 cm | 0,02 cm | 3,49° | 0,04° |
| Half-flip | 30,01 cm | 0,43 cm | 6,72° | 0,36° |
| Lądowanie na nosie | 35,29 cm | 0,28 cm | 41,03° | 0,73° |
| Drift | 13,29 cm | < 0,01 cm | 1,05° | < 0,01° |
| Wjazd na ścianę | 288,48 cm | 14,17 cm | 22,95° | 4,11° |
| Strzał | 42,49 cm | < 0,01 cm | 0,46° | 0,81° |

Wzorzec powstał w C++ z krokiem 120 Hz, przy wymiarach nadwozia 1,69 × 1,20 × 0,55, promieniu piłki 1,315 i geometrii kół Slipstream. Na płaskim odcinku wykorzystano płaszczyznę podłoża silnika. Test ściany korzystał z własnego łuku o promieniu 3,85 przybliżonego za pomocą płaszczyzn co 3,75°. W grze łuk jest gładki. Różnice wynikają też z uproszczonego rozwiązywania kontaktów w kilku punktach jednocześnie. Przy czołowym strzale ugięcie nadwozia w lewo i prawo może mieć inny kierunek niż we wzorcu. Wyniki dotyczą konkretnych prób.

Plik `benchmarks/traces.json` zawiera pary zapisów dla każdego manewru. Każdy wiersz podaje położenie XYZ w jednostkach sceny, kwaternion XYZW, szybkość auta w cm/s i znacznik kontaktu z podłożem. W próbie strzału dochodzą pozycja i kwaternion piłki. Pierwszy wiersz przedstawia stan po pierwszym kroku. `benchmarks/probes.js` definiuje manewry i oblicza różnice. `tests/reference.test.js` sprawdza cały przebieg oraz moment lądowania.

## Kod i weryfikacja

- `src/stellarr.js`, `src/duel.js` i `src/net-match.js` odpowiadają za sesję, zapisy na koncie, sterowanie i synchronizację meczu.
- `src/ball-model.js` tworzy piłkę z metalowych paneli, `src/pickups.js` oświetlenie i wskaźniki ładowania, a `src/orbit.js` stację i statki na orbicie.
- `src/pause.js` obsługuje menu meczu i ekran wyników. `src/interpolate.js` interpoluje ruch aut i piłki między krokami fizyki na potrzeby obrazu.
- `src/main.js` łączy menu, sterowanie, rozgrywkę, wyniki i powtórki.
- `src/menu.js` i `src/profile.js` obsługują menu, ustawienia oraz lokalny zapis kariery.
- `src/hangar.js`, `src/models.js` i `src/liveries.js` rysują platformę, nadwozia, koła oraz wzory lakieru.
- `src/afterburner.js` i `src/effects.js` tworzą dopalacze, smugi, cząstki i eksplozje bramek.
- `src/audio.js` łączy mikser z grą i garażem. `src/music.js` odtwarza utwory w kolejce. `src/engine-audio.js`, `src/motion-audio.js` i `src/crowd-audio.js` tworzą odgłosy jazdy i trybun. `src/cues.js` i `src/sound-kit.js` odpowiadają za krótkie efekty i pogłos, a `src/sfx.js` odtwarza próbki uderzeń, interfejsu i dopalacza. `src/signals.js` synchronizuje sygnały z zegarem i stanem meczu.
- `src/game.js`, `src/teams.js` i `src/modes.js` sterują symulacją 120 Hz, decyzjami bota i zasadami trybów.
- `src/field.js` definiuje skalę świata i powierzchnie kolizji.
- `src/drive.js` i `src/rocketPhysics.js` obsługują gaz, dopalacz, skoki, salta i obrót w locie.
- `src/wheels.js` i `src/suspension.js` obliczają moment skrętu, tarcie, siły sprężyn, tłumienie i kontakt opon z piłką.
- `src/ramps.js` wyznacza pochylenie auta, stratę prędkości na łuku i prędkość obrotową przy wybiciu ze ściany.
- `src/bumps.js` oblicza zderzenia aut, a `src/pads.js` zbieranie dopalacza i odnawianie pól.
- `src/pitch.js` tworzy wzór koszenia, linie i przetarcia. `src/turf.js` rysuje w pobliżu kamery kępki trawy, które uginają się pod autami i piłką.
- `src/ball.js` wylicza ruch piłki, obrót, tarcie, kontakt z obracającym się autem i jednoczesne uderzenia obu graczy.
- `src/replay.js` zapisuje ostatnie 3,1 sekundy ruchu pojazdów i piłki wraz ze zdarzeniami dźwiękowymi w buforze cyklicznym.
- `src/camera.js` odpowiada za kadr, wygładzanie obrotu, śledzenie lobu i ograniczenie ruchu przy ścianach.
- `src/view.js` układa scenę, a `src/renderer.js` przygotowuje modele, światła i cienie dla Zorza.js. Planety, satelita i pierścienie mają własną geometrię. Tekstura kosmosu w `public/solstice.png` powstała w ImageGen.
- `pnpm test` sprawdza proporcje, kadr startowy, zachowanie kamery przy lobie i na ścianie, fizykę, zasady, powtórki i symulację pełnego meczu.
- `pnpm run test:browser` buduje grę i uruchamia testy w lokalnym Chrome przez Playwright. Zrzuty są w `.cache/shots`. Testy pada i dotyku korzystają z emulacji.
- `pnpm run test:pause` sprawdza nawigację, ustawienia, zmianę języka i wznowienie gry z menu Esc na komputerze i ekranie dotykowym.
- `pnpm run test:playback` sprawdza kolejkę muzyki, ekran wyników, pomijanie powtórki padem i odliczanie po bramce.
- `pnpm run test:audio` renderuje dźwięk stereo w Chrome bez użycia głośników. Sprawdza panoramę po odwróceniu kamery, poziomy silników, efekty, trybuny i wyciszanie.

## Materiały odniesienia

Przy strojeniu miksu porównałem jazdę, skoki i kontakty z piłką z [meczem 2 na 2 bez komentarza na kanale Orbital Gameplay](https://www.youtube.com/watch?v=jA7JMHt9R6o&t=56s). Nagranie posłużyło do odsłuchu i pomiaru proporcji pasm oraz szerokości stereo. Wszystkie efekty w grze są syntetyzowane niezależnie.

Przy projektowaniu ruchu kamery i zachowania piłki korzystałem z nagrań [od wejścia na ścianę do gola](https://tenor.com/view/rocket-league-car-goal-gaming-video-game-gif-17289392) i [prowadzenia piłki w powietrzu](https://tenor.com/view/rocket-league-air-dribble-potato-gif-19053605). Punktem odniesienia dla skali areny były [ujęcia Starbase ARC](https://www.rocketleague.com/news/starbase-arc-blasts-off-december-7). Modele, znaki drużyn i geometria stadionu są własne. Nagrania i grafiki z materiałów odniesienia nie są częścią gry.

Przy dopracowaniu przewrotów i lądowań porównałem też [powrót na koła po strzale](https://tenor.com/view/rocket-league-gif-18865249) i [manewry w powietrzu](https://tenor.com/view/rocket-league-flip-reset-gif-21671391). Parametry symulacji uwzględniają [pomiary jazdy](https://www.smish.dev/rocket_league/ground_control/), [opis skoku](https://wiki.rlbot.org/v5/botmaking/jumping-physics/), [dane o sterowaniu w powietrzu](https://www.smish.dev/rocket_league/aerial_control/) i [czasy przewrotu](https://rlgym.org/Cheatsheets/game_values/).

Projekt korzysta z [Zorza.js](public/licenses/zorzajs.txt) na licencji MIT oraz krojów [Barlow](public/licenses/barlow.txt) i [Barlow Condensed](public/licenses/barlow-condensed.txt) na licencji SIL OFL.

Do porównania w zwolnionym tempie posłużyły [half flip gracza Paullyy](https://tenor.com/view/rocket-league-car-goal-gaming-video-game-gif-17289392), [boczny wavedash użytkownika a11en](https://tenor.com/view/wavedash-rocket-league-wavedash-rocket-league-gif-26187847) oraz [skok ze ściany i przewrót po odzyskaniu skoku z klipu hermence](https://tenor.com/view/rocket-league-flip-reset-gif-21671391). Synchronizacja opiera się na widocznym wybiciu lub kontakcie. Z klipów nie znamy dokładnego sterowania ani ustawień kamery. W scenach testowych obu wersji Slipstream użyto tych samych warunków początkowych i sterowania.
