// Pobieranie treści księgi z Przeglądarki EKW.
// EKW ma ochronę przed botami, więc nie wysyłamy zapytań "na sucho". Wtyczka otwiera w tle kartę EKW
// i przechodzi ją tak jak człowiek: wpisuje numer, klika "Przeglądanie treści zupełnej", potem kolejne działy.

const EKW_DZIALY = [
  ['OKLADKA', 'Oznaczenie księgi'],
  ['DIO', 'Dział I-O'],
  ['DIS', 'Dział I-Sp'],
  ['DII', 'Dział II'],
  ['DIII', 'Dział III'],
  ['DIV', 'Dział IV'],
];

const EKW_START = 'https://przegladarka-ekw.ms.gov.pl/eukw_prz/KsiegiWieczyste/wyszukiwanieKW';

// Cyfra kontrolna numeru KW (wagi 1, 3, 7).
function ekwCyfraKontrolna(kod, nr) {
  const mapa = '0123456789X' + 'ABCDEFGHIJKLMNOPRSTUWYZ';
  const znaki = (kod + nr).toUpperCase().split('');
  const wagi = [1, 3, 7];
  let suma = 0;
  for (let i = 0; i < znaki.length; i++) {
    const v = mapa.indexOf(znaki[i]);
    if (v < 0) return null;
    suma += v * wagi[i % 3];
  }
  return String(suma % 10);
}

// Przyjmuje "GD1M/00012345/6", "gd1m 12345", "GD1M/00012345" itp.
function ekwRozbierzNumer(tekst) {
  const t = String(tekst || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const m = t.match(/^([A-Z]{2}\d[A-Z])\s*[\/\-\s]?\s*(\d{1,8})\s*(?:[\/\-\s]\s*(\d))?$/);
  if (!m) return { blad: 'Numer powinien mieć postać GD1M/00012345/6. Cyfrę kontrolną można pominąć.' };
  const kod = m[1];
  const nr = m[2].padStart(8, '0');
  const policzona = ekwCyfraKontrolna(kod, nr);
  if (m[3] && policzona !== null && m[3] !== policzona) {
    return { blad: `Cyfra kontrolna się nie zgadza. Dla ${kod}/${nr} powinna wynosić ${policzona}.` };
  }
  const cyfra = m[3] || policzona;
  return { kod, nr, cyfra, pelny: `${kod}/${nr}/${cyfra}` };
}

// Numery KW z dowolnego tekstu (zaznaczenie na stronie, wklejona lista).
function ekwZnajdzNumery(tekst) {
  const wzor = /\b[A-Z]{2}\d[A-Z]\s*[\/\-]?\s*\d{1,8}(?:\s*[\/\-]\s*\d)?\b/gi;
  return [...new Set((String(tekst || '').match(wzor) || []).map((t) => t.toUpperCase().replace(/\s+/g, ' ').trim()))];
}

const spij = (ms) => new Promise((r) => setTimeout(r, ms));

async function wTab(tabId, func, args = []) {
  try {
    const [wynik] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
    return wynik ? wynik.result : null;
  } catch (e) {
    // W trakcie przeładowania strony wstrzyknięcie się nie uda; wtedy po prostu próbujemy dalej.
    if (/No tab with id/i.test(e.message)) throw new Error('Karta EKW została zamknięta.');
    return null;
  }
}

async function czekajNa(tabId, func, args, limitMs, opis) {
  const koniec = Date.now() + limitMs;
  while (Date.now() < koniec) {
    const wynik = await wTab(tabId, func, args);
    if (wynik) return wynik;
    await spij(350);
  }
  const e = new Error(`EKW nie odpowiada (${opis}).`);
  e.czasMinal = true;
  throw e;
}

// --- funkcje wykonywane wewnątrz karty EKW (muszą być samowystarczalne) ---

function wkFormularzGotowy() {
  return !!document.querySelector('[name=numerKw]') && document.readyState === 'complete';
}

function wkWyszukaj(kod, nr, cyfra) {
  const pole = document.querySelector('[name=numerKw]');
  const f = pole.form;
  f.kodEci.value = kod;
  const pomoc = document.getElementById('kodWydzialuInput');
  if (pomoc) pomoc.value = kod;
  pole.value = nr;
  f.cyfraKontrolna.value = cyfra;
  window.__wieczystador = 1;
  f.querySelector('[name=wyszukaj]').click();
  return true;
}

function wkWynikWyszukiwania() {
  if (window.__wieczystador || document.readyState !== 'complete') return null;
  if (document.querySelector('[name=przyciskWydrukZupelny]')) return 'ok';
  const t = (document.body && document.body.innerText) || '';
  const m = t.match(/Księga o numerze[^\n]*?nie została odnaleziona\.?/i);
  if (m) return 'BLAD:' + m[0].replace(/\s+/g, ' ');
  if (document.querySelector('[name=numerKw]') && /błąd|niepoprawn|nieprawidłow/i.test(t)) {
    const linia = t.split('\n').find((l) => /błąd|niepoprawn|nieprawidłow/i.test(l));
    return 'BLAD:' + (linia || 'EKW odrzuciła numer.').trim();
  }
  return null;
}

function wkOtworzZupelna() {
  window.__wieczystador = 1;
  document.querySelector('[name=przyciskWydrukZupelny]').click();
  return true;
}

function wkStronaDzialu() {
  if (window.__wieczystador || document.readyState !== 'complete') return null;
  if (!document.querySelector('input[name=dzialKsiegi]') || !document.querySelector('table.tbOdpis')) return null;
  return document.documentElement.outerHTML;
}

function wkPrzejdzDo(kodDzialu) {
  const pole = [...document.querySelectorAll('input[name=dzialKsiegi]')].find((i) => i.value === kodDzialu);
  if (!pole) return 'BRAK';
  window.__wieczystador = 1;
  const przycisk = pole.form.querySelector('[type=submit]');
  if (przycisk) przycisk.click(); else pole.form.submit();
  return 'ok';
}

// --- główna procedura ---

async function ekwPobierz(numer, postep) {
  const tab = await chrome.tabs.create({ url: EKW_START, active: false });
  let zamknij = true;
  try {
    postep('szukaj', 'trwa');
    await czekajNa(tab.id, wkFormularzGotowy, [], 30000, 'formularz wyszukiwania');
    await wTab(tab.id, wkWyszukaj, [numer.kod, numer.nr, numer.cyfra]);
    const wynik = await czekajNa(tab.id, wkWynikWyszukiwania, [], 30000, 'wynik wyszukiwania');
    if (wynik.startsWith('BLAD:')) { postep('szukaj', 'blad'); return { blad: wynik.slice(5) }; }
    postep('szukaj', 'ok');

    await wTab(tab.id, wkOtworzZupelna);
    const dzialy = {};
    for (let i = 0; i < EKW_DZIALY.length; i++) {
      const [kod] = EKW_DZIALY[i];
      postep(kod, 'trwa');
      if (i > 0) {
        const r = await wTab(tab.id, wkPrzejdzDo, [kod]);
        if (r === 'BRAK') throw new Error(`Na stronie EKW nie ma przycisku działu ${kod}.`);
      }
      dzialy[kod] = await czekajNa(tab.id, wkStronaDzialu, [], 30000, EKW_DZIALY[i][1]);
      postep(kod, 'ok');
    }
    return { dzialy };
  } catch (e) {
    if (e.czasMinal) {
      // Może to być weryfikacja antybotowa - pokazujemy kartę, żeby użytkownik ją zobaczył.
      zamknij = false;
      try { await chrome.tabs.update(tab.id, { active: true }); } catch (_) { /* karta zamknięta */ }
      e.message += ' Otworzyłem kartę EKW, żeby było widać, co się dzieje. Jeśli strona prosi o weryfikację, przejdź ją i kliknij „Pobierz” jeszcze raz.';
    }
    throw e;
  } finally {
    if (zamknij) { try { await chrome.tabs.remove(tab.id); } catch (_) { /* już zamknięta */ } }
  }
}
