# El Portalador i El Wieczystador

Dwie bezpłatne wtyczki przeglądarki dla prawników, by Lawtern. Autor: Kancelaria Radcy Prawnego Michał Paszkiewicz.

## El Portalador

Raport dnia i akta spraw z [Portalu Informacyjnego Sądów Powszechnych](https://portal.wroclaw.sa.gov.pl), z Twojej zalogowanej sesji pełnomocnika.

- pisma opublikowane od wskazanej chwili, we wszystkich apelacjach naraz, każde w PDF z czytelną nazwą pliku;
- treść maila do klienta: sprawa, strony, sentencja pisma, data odbioru doręczenia;
- raport HTML do wydruku, Markdown, JSON i kalendarz posiedzeń (.ics);
- akta sprawy po sygnaturze albo nazwie strony: oś czasu pism, czynności, posiedzeń i doręczeń.

Doręczeń czekających na odbiór wtyczka nie odbiera, tylko je wypisuje.

Instalacja: [Chrome Web Store](https://chromewebstore.google.com/detail/cmnbfhkjofcjnpbbkabjhbiimiondklb) · [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/cndimbhjpddddikcdelenhjpoedkafgi)

## El Wieczystador

Księga wieczysta z [Przeglądarki Ksiąg Wieczystych](https://przegladarka-ekw.ms.gov.pl) do PDF, XLSX, Markdown i JSON.

- wydruk zupełny wszystkich działów, bez pustych pól, z przekreśleniem wpisów wykreślonych;
- XLSX z arkuszem na każdy dział i tabelą wszystkich wpisów do filtrowania;
- kilka ksiąg naraz i zmiany od poprzedniego pobrania;
- numer można wpisać krótko (np. `GD1M 12345`), wtyczka uzupełni zera i policzy cyfrę kontrolną.

Instalacja: [Chrome Web Store](https://chromewebstore.google.com/detail/emjdcoacbbdddccaejbcbellillkpbpn) · Microsoft Edge Add-ons (w recenzji)

## Prywatność

Wtyczki łączą się wyłącznie z portalem sądowym albo z Przeglądarką EKW i zapisują pliki na Twoim dysku. Niczego nie wysyłają autorowi ani nikomu innemu, nie używają analityki ani reklam. Szczegóły: [polityka prywatności](https://lawtern.com/prywatnosc/wtyczki).

Wtyczki nie są powiązane z Ministerstwem Sprawiedliwości ani z sądami. Działają na stronach publicznych serwisów tak, jak działa użytkownik, i mogą przestać działać po zmianach w tych serwisach.

Kontakt i zgłoszenia błędów: support@lawtern.com albo [Issues](../../issues).

## Licencja

Apache 2.0 (`LICENSE`). Nazwy El Portalador, El Wieczystador i Lawtern oraz logo nie są objęte licencją (`NOTICE`).

---

# Dla programistów

## Budowanie

    npm install
    node scripts/build.mjs [--zip]   # dist/chrome/<wtyczka> (Chrome, Edge), dist/firefox/<wtyczka>
    node scripts/preview.mjs         # zrzuty ekranów do preview/
    node scripts/samples.mjs         # przykładowe pliki wynikowe do preview/samples/

Wtyczki ładują wspólne pliki z `shared/`, więc wczytuj w przeglądarce katalog z `dist/`, nie z `extensions/`.

- **Chrome, Edge**: `dist/chrome/<wtyczka>`, MV3 z service workerem.
- **Firefox**: `dist/firefox/<wtyczka>`, ta sama wtyczka ze stroną tła zamiast service workera i bez dokumentu offscreen. Firefox wymaga zgody na dostęp do stron (portal, EKW) przy instalacji albo w ustawieniach wtyczki.
- **Safari**: na Macu `xcrun safari-web-extension-converter dist/chrome/<wtyczka>`, potem podpis kontem Apple Developer w Xcode.

## Publikacja aktualizacji

Pierwsze wydanie w każdym katalogu jest ręczne. Kolejne wersje wysyła GitHub Actions (`.github/workflows/publikacja.yml`):

    node scripts/wersja.mjs wieczystador 0.3.1
    git push && git push --tags

Tag `<wtyczka>-v<X.Y.Z>` buduje paczki, generuje pliki próbne, sprawdza paczkę Firefoksa i wysyła aktualizację do
Chrome Web Store, Microsoft Edge Add-ons i Firefox Add-ons, a paczki dołącza do wydania na GitHubie. Recenzję każdego
katalogu i tak przechodzi każda wersja (zwykle od kilku godzin do kilku dni).

Sekrety w środowisku `katalogi` repozytorium:

| Sekret | Skąd |
|---|---|
| `CHROME_CLIENT_ID`, `CHROME_CLIENT_SECRET`, `CHROME_REFRESH_TOKEN` | Google Cloud, OAuth do Chrome Web Store API |
| `CHROME_ID_PORTALADOR`, `CHROME_ID_WIECZYSTADOR` | identyfikatory wtyczek po pierwszej publikacji |
| `EDGE_CLIENT_ID`, `EDGE_API_KEY` | Partner Center, Edge Add-ons API |
| `EDGE_ID_PORTALADOR`, `EDGE_ID_WIECZYSTADOR` | Product ID w Partner Center |
| `AMO_JWT_ISSUER`, `AMO_JWT_SECRET` | addons.mozilla.org, klucze API |

Safari: aktualizacja wymaga przebudowania w Xcode na Macu i wysyłki do App Store Connect (na razie ręcznie).

## Eksporty

| Plik | Format (pole `format` w JSON) |
|---|---|
| Księga wieczysta, JSON | `lawtern.ksiega-wieczysta/1` |
| Raport dnia, JSON | `lawtern.portalador.raport/1` |
| Akta sprawy, JSON | `lawtern.portalador.akta/1` |

XLSX i ICS powstają w `shared/export.js`, bez zewnętrznych bibliotek.

