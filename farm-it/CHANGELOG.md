# Changelog

## 0.2.0

- Kanał głosowy to teraz archipelag: każdy gra na swojej wyspie i swojej kampanii, wyspy innych wiszą obok i można je odwiedzić na żywo, a wspólne zlecenia wypłacają każdemu, kto dołożył, jego plony i połowę więcej. Wspólna farma liczona przez hosta (krzesła, drony przypisane do miejsc, komendy akcji) została usunięta.
- Menu pokazuje kampanię z drabinką rozmiarów wyspy i następnym celem; nowa kampania pyta przed nadpisaniem zapisu, piaskownica jest osobną opcją, a w kanale głosowym pod menu widać archipelag.
- Kontynuacja kampanii czyta najnowszy zapis, wyjście z gry (Esc, P, menu) zapisuje postęp, autozapis liczy czas rzeczywisty, a reset 3×3 w narzędziach piaskownicy nie kasuje już kampanii.
- Kamera i dok zajmują miejsce edytora tylko wtedy, gdy edytor jest otwarty; cel kampanii w lewym górnym rogu znów ma tło.
- Drony znów mogą stać na jednym polu (blokada była potrzebna tylko starej wspólnej farmie).
- Nowa grafika: okładka 16:9 z wyspą, dronem i archipelagiem w tle, kwadratowa ikona z samą farmą i kiełkiem (wcześniej manifest pokazywał baner logo 1200×400) oraz logo z odstępem w „Farm it!” i dronem zamiast kropki nad „i”.

## 0.1.0

- Pierwszy port Farm it! do Stellarr Activities: renderer 3D działa wyłącznie na Zorza.js (WebGPU), interfejs jest w czystym JavaScript, a gra łączy się ze Stellarr SDK — kampania i showcase solo oraz wspólna farma w kanale głosowym.
