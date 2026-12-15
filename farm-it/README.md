# Farm it!

3D gra programistyczna o automatyzacji farmy. Drony sterujesz skryptami w stylu Pythona: zbierają siano z trawy, drewno z krzewów, marchew, dynie (połączone grządki zbierają się razem i więdnią w suszy), słoneczniki dają Moc, kaktusy rosną miarą. Za zasoby odblokowujesz technologie — tempo drona, nowe uprawy, orkę, kondensator wody, czapki i turbo — a pole rośnie od 3×3 aż do 30×30 na pływającej wyspie, której model zmienia się z rozmiarem farmy.

Scena renderuje wyłącznie przez [Zorza.js](https://github.com/Arkazzae/zorza.js) (WebGPU, a przy jego braku WebGL 2): proceduralne uprawy, chmury i mgła z tych samych proceduralnych gęstości, gwiazdy ze geometrii, drony z animacjami obrotu, przechyłu i akrobacji. Interfejs jest w czystym JavaScript, a gra łączy się ze Stellarr SDK.

## Tryby

| Tryb | Reguły |
| --- | --- |
| Kampania (solo) | Start na 3×3 z pustym ekwipunkiem i jednym dronem. Podświetlony cel pokazuje następne odblokowanie i jego koszty; `expand_10` czeka na pierwszą połączoną dynię. Postęp zapisuje się na twoim koncie (Stellarr) albo w przeglądarce. |
| Showcase (solo) | Stok 10×10 z wszystkimi gatunkami i narzędziami debugowania: rozmiary pola, limit dronów, roje, wzrost 100%, podlewanie, orka, wypełnianie, +1000 zasobów. |
| Kanał głosowy (archipelag) | Każdy gra na swojej wyspie i swojej kampanii (ten sam zapis co solo, więc postęp zostaje). Wyspy innych graczy wiszą obok twojej z etykietami; klik w etykietę albo w panelu Archipelag (`A`) pokazuje cudzą farmę na żywo, a twoja pracuje w tym czasie dalej. Gdy w kampanii są co najmniej dwie osoby z kanału, pojawia się wspólne zlecenie (kilka linii plonów, rozmiar według mediany postępu); dostawy idą z magazynu kampanii, a po zamknięciu zlecenia każdy, kto dołożył, dostaje swoje plony z powrotem i połowę więcej. Nikt nie liczy cudzego skryptu: pokój przechowuje tylko karty wysp i zlecenie, a odwiedziny to strumień migawek wysyłany wyłącznie do odwiedzającego. |
| Próba | Zakładka edytora porównuje twój skrypt ze wzorcem na kopiach bieżącej farmy przez 60 sekund gry: netto zasobów, zużyta woda, zwiędłe rośliny, połączone zbiory. Wzorce dobierają się do odblokowań (marchew, dynia). |

## Zapis postępu

W Stellarrze kampania korzysta z `session.progress` (SDK 0.6.3, limit 64 KiB). Poza Stellarrem gra zapisuje ją lokalnie w przeglądarce. Autozapis działa co 10 sekund gry w czasie rzeczywistym, przy zakupie ulepszeń, pauzie i ukryciu karty. Po wznowieniu wracają pole, zasoby, kod z edytora, tempo symulacji i śledzenie drona. Skrypt uruchamiasz ponownie przyciskiem **Uruchom**.

Jeśli inna sesja zapisała nowszy postęp, gra wstrzymuje zapis w starszej karcie. Skopiuj z niej ewentualne zmiany w kodzie i otwórz grę ponownie. Uszkodzony zapis można zastąpić dopiero po potwierdzeniu nowej kampanii.

## Sterowanie i efekty

- Przeciąganie obraca kamerę, kółko przybliża; przyciski HUD przełączają śledzenie drona, wyśrodkowanie, prędkość symulacji (1×/2×/4×), dźwięk i pauzę.
- Skróty: `Esc` pauza (albo zamknięcie drzewa technologii lub archipelagu), `P` pauza, `M` dźwięk, `E` edytor, `D` narzędzia debug (tylko sandbox), `U` ulepszenia, `H` dok, `A` archipelag (kanał głosowy). W edytorze `Ctrl/Cmd+Enter` uruchamia skrypt, `Tab`/`Shift+Tab` wcięcia z auto-indentem po `:`.
- Zbiory wysyłają ikonę zasobu od uprawy do licznika w HUD; zbieranie, sadzenie, orka, podlewanie, turbo, flip i ulepszenia mają proceduralne dźwięki Web Audio (zero plików sample), a głośność steruje suwak **Game audio** w Stellarrze.
- Przy `prefers-reduced-motion` animacje pickupów i auto-orbit tytułu wygaszają.

## Uruchomienie

Z katalogu głównego repozytorium uruchom symulator Stellarra (Node.js 24+):

```sh
pnpm install --frozen-lockfile
pnpm --dir farm-it install --frozen-lockfile
pnpm --dir farm-it build
node scripts/stellarr.mjs dev --dir farm-it/dist --mode personal
node scripts/stellarr.mjs dev --dir farm-it/dist --mode voice
```

Do gry bez Stellarra wystarczy serwer statyczny na `farm-it/dist`. `?autostart=1` otwiera showcase 10×10 od startu.

Walidacja i testy:

```sh
pnpm --dir farm-it check   # testy + build + stellarr validate
pnpm --dir farm-it test:browser  # Chrome, symulator Stellarra i zapis lokalny
MODE=voice BACKEND=webgl2 pnpm --dir farm-it test:browser  # dwie osoby na kanale
```

## Renderer, czcionki i licencje

- [Zorza.js 0.7.1](public/licenses/zorzajs.txt) korzysta z WebGPU lub WebGL 2. Jeśli oba są niedostępne, gra wyświetla komunikat o błędzie.
- Geometria proceduralna (uprawy, wyspa, płot) buduje na własnym porcie podzbioru three.js r187 — bit-identycznym z oryginałem, strzeżonym testami regresyjnymi bez importu three. [Licencja portu geometrii](src/geometry/LICENSE-three.txt) (three.js MIT) · [earcut](src/geometry/earcut.ts) (mapbox/earcut v3.0.2 ISC).
- Modele wysp i gruzu: 12 plików GLB, dekodowanych własnym minireaderem GLB (zero zależności).
- Czcionki: Bricolage Grotesque, JetBrains Mono, Plus Jakarta Sans (variable, latin). [OFL Bricolage](src/assets/fonts/OFL-bricolagegrotesque.txt) · [OFL JetBrains Mono](src/assets/fonts/OFL-jetbrainsmono.txt) · [OFL Plus Jakarta Sans](src/assets/fonts/OFL-plusjakartasans.txt).
