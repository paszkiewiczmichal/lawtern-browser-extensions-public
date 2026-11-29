const $ = (id) => document.getElementById(id);

const KROKI = [['szukaj', 'Wyszukanie księgi w EKW'], ...EKW_DZIALY, ['zapis', 'Zapis plików']];
const FORMATY = { pdf: 'PDF', xlsx: 'XLSX', md: 'Markdown', json: 'JSON' };
// Odstęp między księgami w jednej partii: EKW ma ochronę przed botami, więc nie pytamy seriami.
const PRZERWA_MS = [4000, 8000];

let ostatniWynik = null; // { numer, ksiega, zmiany, pdfId, plikiId }
let partia = []; // pliki zapisane w ostatnim przebiegu: [{ nazwa, id }]

function komunikat(tekst, typ = 'blad') {
  const el = $('komunikat');
  el.textContent = tekst || '';
  el.className = 'komunikat ' + typ;
  el.hidden = !tekst;
}

function pokazKroki() {
  const ol = $('kroki');
  ol.innerHTML = KROKI.map(([k, n]) => `<li data-k="${k}"><span class="ikona"></span>${n}</li>`).join('');
  ol.hidden = false;
}
function krok(k, stan) {
  const li = $('kroki').querySelector(`[data-k="${k}"]`);
  if (li) li.className = stan;
}

const wybraneFormaty = () => [...document.querySelectorAll('input[name=format]:checked')].map((i) => i.value);

const nazwaPliku = (numer, data, rozszerzenie) => {
  const [r, m, d] = (data || new Date().toISOString().slice(0, 10)).split('-');
  return `${r.slice(2)}.${m}.${d}-KW_${numer.kod}_${numer.nr}_${numer.cyfra}.${rozszerzenie}`;
};

async function pobierzPlik(blob, plik) {
  const url = URL.createObjectURL(blob);
  try {
    return await chrome.downloads.download({ url, filename: plik, conflictAction: 'uniquify', saveAs: false });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

async function zapiszPliki(wynik) {
  const { numer, ksiega, zmiany } = wynik;
  const pokaz = $('wykreslone').checked;
  const k = filtrujWykreslone(ksiega, pokaz);
  const formaty = wybraneFormaty();
  krok('zapis', 'trwa');
  const zapisane = [];
  for (const f of formaty) {
    const blob = f === 'pdf' ? await blobPdf(k, numer.pelny)
      : f === 'xlsx' ? xlsxKsiegi(k, numer.pelny)
        : f === 'md' ? mdKsiegi(k, numer.pelny, pokaz)
          : jsonKsiegi(k, numer.pelny, zmiany);
    const nazwa = nazwaPliku(numer, ksiega.data, f);
    const id = await pobierzPlik(blob, nazwa);
    zapisane.push({ nazwa, id, format: f });
  }
  krok('zapis', 'ok');
  wynik.pliki = zapisane;
  await dopiszDoOstatnich(numer.pelny, ksiega.data, zapisane[0]?.nazwa || '');
  return zapisane;
}

function pokazGotowe() {
  const n = partia.length;
  $('gotoweTekst').textContent = 'Zapisano w Pobranych';
  $('zapisane').innerHTML = partia.map((p) => `<li>${esc(p.nazwa)}</li>`).join('');
  const pdf = ostatniWynik?.pliki?.find((p) => p.format === 'pdf');
  $('otworz').hidden = !pdf;
  $('gotowe').hidden = !n;
}

function pokazPodglad() {
  if (!ostatniWynik) return;
  const k = filtrujWykreslone(ostatniWynik.ksiega, $('wykreslone').checked);
  $('podglad').innerHTML = htmlKsiegi(k, ostatniWynik.numer.pelny);
  $('podgladKarta').hidden = false;
}

function pokazZmiany() {
  const w = ostatniWynik;
  const z = w?.zmiany;
  const wzmianki = w ? wzmiankiKsiegi(w.ksiega) : [];
  const czesci = [];
  if (wzmianki.length) {
    czesci.push(`<p class="zmiany__uwaga">Księga ma wzmianki o wnioskach, czyli wpisy w toku:</p><ul>${wzmianki.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`);
  }
  if (z) {
    const od = z.previousState ? `stanu z ${z.previousState}` : 'poprzedniego pobrania';
    const lista = (tytul, el) => (el.length ? `<h3>${tytul} (${el.length})</h3><ul>${el.slice(0, 50).map((t) => `<li>${esc(t)}</li>`).join('')}${el.length > 50 ? `<li>i ${el.length - 50} kolejnych</li>` : ''}</ul>` : '');
    const bezZmian = !z.added.length && !z.struck.length && !z.removed.length;
    czesci.push(bezZmian
      ? `<p>Bez zmian od ${esc(od)}.</p>`
      : `<p>Porównanie z wersją ${esc(od)}.</p>${lista('Nowe wpisy', z.added)}${lista('Wykreślone od tamtej pory', z.struck)}${lista('Nie ma ich już w wydruku', z.removed)}`);
  }
  $('zmiany').innerHTML = czesci.join('');
  $('zmianyKarta').hidden = !czesci.length;
}

// Numery z pola: każdy w osobnym wierszu albo rozdzielone przecinkiem lub średnikiem.
function numeryZPola() {
  return $('numer').value.split(/[\n;,]+/).map((t) => t.trim()).filter(Boolean);
}

async function pobierzJedna(numer) {
  pokazKroki();
  const surowe = await ekwPobierz(numer, krok);
  if (surowe.blad) throw new Error(surowe.blad);
  const ksiega = parsujKsiege(surowe);
  const zmiany = await porownajZPoprzednim(numer.pelny, ksiega).catch(() => null);
  ostatniWynik = { numer, ksiega, zmiany };
  pokazPodglad();
  pokazZmiany();
  partia.push(...await zapiszPliki(ostatniWynik));
  pokazGotowe();
}

async function pobierz(ev) {
  ev && ev.preventDefault();
  komunikat('');
  $('gotowe').hidden = true;
  $('partia').hidden = true;
  if (!wybraneFormaty().length) { komunikat('Zaznacz co najmniej jeden format pliku.'); return; }
  const wpisane = numeryZPola();
  if (!wpisane.length) { komunikat('Wpisz numer księgi.'); return; }
  const numery = [];
  for (const t of wpisane) {
    const n = ekwRozbierzNumer(t);
    if (n.blad) { komunikat(`${t}: ${n.blad}`); return; }
    if (!numery.some((x) => x.pelny === n.pelny)) numery.push(n);
  }
  $('numer').value = numery.map((n) => n.pelny).join('\n');
  dopasujWysokosc();
  $('pobierz').disabled = true;
  partia = [];
  const bledy = [];
  try {
    for (const [i, numer] of numery.entries()) {
      if (numery.length > 1) {
        $('partia').textContent = `Księga ${i + 1} z ${numery.length}: ${numer.pelny}`;
        $('partia').hidden = false;
      }
      if (i > 0) await spij(PRZERWA_MS[0] + Math.random() * (PRZERWA_MS[1] - PRZERWA_MS[0]));
      try {
        await pobierzJedna(numer);
      } catch (e) {
        console.error(e);
        $('kroki').querySelectorAll('li.trwa').forEach((li) => { li.className = 'blad'; });
        bledy.push(`${numer.pelny}: ${e.message || e}`);
        // Weryfikacja antybotowa: dalsze księgi i tak by nie przeszły.
        if (e.czasMinal) break;
      }
    }
    if (numery.length > 1) $('partia').textContent = `Pobrano ${numery.length - bledy.length} z ${numery.length} ksiąg.`;
    if (bledy.length) komunikat(bledy.join('\n'));
  } finally {
    $('pobierz').disabled = false;
  }
}

async function dopiszDoOstatnich(numer, data, plik) {
  const { ostatnie = [] } = await chrome.storage.local.get('ostatnie');
  const nowe = [{ numer, data, plik, kiedy: Date.now() }, ...ostatnie.filter((x) => x.numer !== numer)].slice(0, 12);
  await chrome.storage.local.set({ ostatnie: nowe });
  pokazOstatnie(nowe);
}

function pokazOstatnie(lista) {
  $('ostatnieKarta').hidden = !lista.length;
  $('ostatnie').innerHTML = lista.map((x) =>
    `<li><button type="button" class="link" data-numer="${esc(x.numer)}">${esc(x.numer)}</button><span>stan z ${esc(x.data || '?')}</span></li>`).join('');
}

chrome.storage.onChanged.addListener((zmiany, obszar) => {
  if (obszar === 'local' && zmiany.ostatnie) pokazOstatnie(zmiany.ostatnie.newValue || []);
});

$('ostatnie').addEventListener('click', (e) => {
  const b = e.target.closest('[data-numer]');
  if (!b) return;
  $('numer').value = b.dataset.numer;
  dopasujWysokosc();
  $('numer').focus();
});

// Pole numeru rośnie z liczbą wierszy; Enter pobiera, Shift+Enter dodaje wiersz.
function dopasujWysokosc() {
  const el = $('numer');
  el.rows = Math.min(8, Math.max(1, el.value.split('\n').length));
}
$('numer').addEventListener('input', dopasujWysokosc);
$('numer').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('formularz').requestSubmit(); }
});

$('formularz').addEventListener('submit', pobierz);
$('ponownie').addEventListener('click', async () => {
  if (!ostatniWynik) return;
  komunikat('');
  try { partia = await zapiszPliki(ostatniWynik); pokazGotowe(); } catch (e) { komunikat(e.message || String(e)); }
});
$('otworz').addEventListener('click', () => {
  const pdf = ostatniWynik?.pliki?.find((p) => p.format === 'pdf');
  if (pdf) chrome.downloads.open(pdf.id);
});
$('folder').addEventListener('click', () => {
  const p = ostatniWynik?.pliki?.[0] || partia[partia.length - 1];
  if (p) chrome.downloads.show(p.id); else chrome.downloads.showDefaultFolder();
});
$('kopiujMd').addEventListener('click', async () => {
  if (!ostatniWynik) return;
  const pokaz = $('wykreslone').checked;
  await navigator.clipboard.writeText(markdownKsiegi(filtrujWykreslone(ostatniWynik.ksiega, pokaz), ostatniWynik.numer.pelny, { wykreslone: pokaz }));
  $('kopiujMd').textContent = 'Skopiowano';
  setTimeout(() => { $('kopiujMd').textContent = 'Kopiuj jako Markdown'; }, 2000);
});
$('wykreslone').addEventListener('change', async () => {
  await chrome.storage.local.set({ wykreslone: $('wykreslone').checked });
  pokazPodglad();
  if (ostatniWynik) komunikat('Zmieniono widok wpisów wykreślonych. Kliknij „Zapisz jeszcze raz”, żeby zapisać pliki w tej wersji.', 'info');
});
document.querySelectorAll('input[name=format]').forEach((i) => i.addEventListener('change', () => {
  chrome.storage.local.set({ formaty: wybraneFormaty() });
}));

// Tryb PUE ZUS (easter egg): zmienia tylko wygląd strony.
$('pueMode').addEventListener('change', async () => {
  document.body.classList.toggle('pue', $('pueMode').checked);
  await chrome.storage.local.set({ pue: $('pueMode').checked });
});

(async () => {
  const { pue, wykreslone = true, formaty = ['pdf'], ostatnie = [] } = await chrome.storage.local.get(['pue', 'wykreslone', 'formaty', 'ostatnie']);
  $('pueMode').checked = !!pue;
  document.body.classList.toggle('pue', !!pue);
  $('wykreslone').checked = wykreslone;
  document.querySelectorAll('input[name=format]').forEach((i) => { i.checked = formaty.includes(i.value); });
  pokazOstatnie(ostatnie);
  przygotujCzcionki();
  // Otwarcie z menu kontekstowego (zaznaczony numer na dowolnej stronie): ?nr=…&start=1
  const p = new URLSearchParams(location.search);
  const nr = p.get('nr');
  if (nr) {
    const znalezione = ekwZnajdzNumery(nr);
    $('numer').value = (znalezione.length ? znalezione : [nr.trim()]).join('\n');
    dopasujWysokosc();
    history.replaceState(null, '', location.pathname);
    if (p.get('start') === '1' && znalezione.length) $('formularz').requestSubmit();
  }
})();
