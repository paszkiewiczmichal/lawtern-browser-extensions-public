# Wygląd wtyczek Lawtern

Kontrakt dla każdej wtyczki w `extensions/`. Źródłem tokenów jest
[lawtern-design-system](https://github.com/paszkiewiczmichal/lawtern-design-system) (`tokens/*.css`),
a ich kopia dla wtyczek leży w `shared/lawtern.css`. Wtyczka nie pobiera nic z sieci.

## Zasady

- Narzędzie do pracy, nie wizytówka. Jedna kolumna (maks. 880 px), karty w kolejności pracy.
- Tożsamość tylko w stopce: znak Lawtern, „Lawtern · Kancelaria Radcy Prawnego Michał Paszkiewicz”,
  adres support@lawtern.com. Bez banerów i bez zachęt do zakupu.
- Maskotka wtyczki (luchador) tylko w nagłówku, 64 px. Ikony na pasku przeglądarki w `icons/`.

## Tokeny

| Rola | Token | Wartość |
|---|---|---|
| Tło strony | `--surface-page` | `#f5f9ff` |
| Karta | `--surface-card` | `#ffffff`, ramka `--line-hairline`, promień 8 px, bez cienia |
| Tło wyróżnione | `--surface-sunken` | `#eaf2fb` |
| Tekst mocny / treść / pomocniczy | `--text-strong` / `--text-body` / `--text-muted` | `#00162f` / `#12294c` / `#2b5680` |
| Przycisk główny | `--navy-800` | `#12294c`, biały tekst |
| Status | `--signal-live` / `--signal-warn` / `--signal-error` | tylko jako status (kropka 8 px), nigdy ozdoba |

Kroje: Newsreader (tytuł strony, liczby w metrykach, tytuł podglądu), Archivo (cała reszta).
W plikach wynikowych (PDF księgi, raport HTML, oś czasu) te same kroje ze `shared/fonts/static`, osadzane
w pliku, żeby wyglądał tak samo bez internetu. Treść maila używa Archivo, gdy jest w systemie, inaczej Arial.
Etykiety zdaniowe, bez wersalików z rozstrzeleniem (wycofane w design systemie 24.10.2026).

## Elementy wspólne (`shared/lawtern.css`)

`lw-page`, `lw-head` (+ `__mascot`, `__text`, `__sub`, `__aside`), `lw-card` (+ `__title`),
`lw-btn` (+ `--secondary`, `--small`), `lw-input`, `lw-hint`, `lw-field-name`, `lw-status`,
`lw-notice`, `lw-foot`, `lw-doc` (strony instrukcji).

Nowy element potrzebny w obu wtyczkach dopisz tutaj i w `shared/lawtern.css`, nie w CSS wtyczki.

## Teksty

- Krótko i konkretnie: co się stało albo co zrobić („Zalogowano w portalu”, „Zaznacz co najmniej jeden format pliku.”).
- Bez wstępów opisujących narzędzie na ekranie roboczym; opis jest w instrukcji.
- Bez twierdzeń prawnych w raportach (np. o biegu terminów). Raport podaje fakty z portalu, np. datę odbioru.
- Użytkownik to „Ty”, nie „kancelaria”.

## Tryb PUE ZUS

Easter egg w każdej wtyczce: przełącznik w stopce, stan w `chrome.storage.local.pue`, klasa `body.pue`.
Wspólne reguły w `shared/pue.css` (nadpisuje tokeny kolorów), własne w `<css wtyczki>-pue.css`.
Zmienia tylko kolorystykę i układ okien. Nie udaje funkcji ZUS: bez linków do COT ani zgłoszeń
incydentów; w pasku tylko „Zgłoś propozycję zmian” (support@lawtern.com).

## Sprawdzanie

    npm install
    node scripts/build.mjs        # dist/chrome/<wtyczka> i dist/firefox/<wtyczka> = kod + shared/
    node scripts/preview.mjs      # zrzuty 1280x800 do preview/, oba tryby
    node scripts/samples.mjs      # pliki wynikowe z fikcyjnych danych do preview/samples/

Skaner `avoid-ai-design` (`detect.mjs`) bez uwag P0. Wyjątki oznaczone komentarzem
`avoid-ai-design-ignore` w pliku, z uzasadnieniem.
