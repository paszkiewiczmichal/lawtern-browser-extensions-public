// Parser wydruku zupełnego EKW. Zamienia tabele "tbOdpis" na strukturę:
// dział > rubryki > wiersze (kv: etykieta/wartość/wykreślenie, pod: podtytuł, lp: numer pozycji).

const PUSTE = new Set(['', '---', '/ /', '/  /', '- - -']);
const jestPuste = (t) => PUSTE.has(t) || /^[\s\/\-]*$/.test(t);
const czysc = (t) => (t || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const etykieta = (t) => czysc(t).replace(/^\d+\s+[A-Z]\.\s*/, '').replace(/^\d+\.\s*/, '').replace(/^[A-Z][.:]\s*/, '');
const bezPrefiksu = (t) => t.replace(/^(Pod)?[Rr]ubryka\s*-\s*/, '');

// "2015-03-20-09.27.14.019424" -> "2015-03-20 09:27:14"
const formatujWartosc = (t) => t
  .replace(/\b(\d{4}-\d{2}-\d{2})-(\d{2})\.(\d{2})\.(\d{2})\.\d+\b/g, '$1 $2:$3:$4')
  .replace(/\s+,/g, ',');

function siatka(table) {
  const rows = [...table.querySelectorAll(':scope > tbody > tr, :scope > tr')];
  const grid = [];
  rows.forEach((tr, r) => {
    grid[r] = grid[r] || [];
    let c = 0;
    for (const td of tr.children) {
      while (grid[r][c]) c++;
      const rs = td.rowSpan || 1;
      for (let i = 0; i < rs; i++) {
        grid[r + i] = grid[r + i] || [];
        grid[r + i][c] = td;
      }
      c++;
    }
  });
  return grid.map((w) => w.filter(Boolean));
}

const klasa = (td) => String(td.className || '');
const jestTytul = (td) => /Tytul/.test(klasa(td));
const jestOpis = (td) => /Opis/.test(klasa(td)) && !/^cs(C|CM|M)Opis/.test(klasa(td));
const jestNaglowekKolumn = (td) => /^cs(C|CM|M)Opis/.test(klasa(td));
const jestDane = (td) => /Dane|Kasuj|Mark/.test(klasa(td));

function parsujDzial(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('form, script, style').forEach((x) => x.remove());
  const naglowek = czysc((doc.querySelector('h2') || {}).textContent);
  const bloki = [];
  let zestawienie = null; // null | 'Podstawa' | 'Wniosek'
  let nrPozycji = null;
  let ostatniPod = '';

  for (const table of doc.querySelectorAll('table.tbOdpis')) {
    const maLp = [...table.querySelectorAll('td')].some((td) => czysc(td.textContent) === 'Lp.');
    let poprzedniLp = null;
    for (let tds of siatka(table)) {
      if (!tds.length) continue;
      let teksty = tds.map((td) => czysc(td.textContent));
      const kl = tds.map(klasa);
      if (kl.every((k) => /EmptyLine|TBreak/.test(k))) continue;

      // Tytuły (dział, rubryka, nagłówek zestawienia, podrubryka w zestawieniu).
      const iTyt = tds.findIndex(jestTytul);
      if (iTyt >= 0) {
        const t = teksty[iTyt];
        if (/TTytul/.test(kl[iTyt])) {
          bloki.push({ typ: 'dzial', tekst: t });
          if (/WNIOSKI I PODSTAWY/i.test(t)) zestawienie = 'Podstawa';
        } else if (/^Zestawienie rubryk/i.test(t)) {
          zestawienie = /wniosk/i.test(t) ? 'Wniosek' : 'Podstawa';
          nrPozycji = null;
          bloki.push({ typ: 'rubryka', tekst: zestawienie === 'Wniosek' ? 'Dane o wnioskach i chwilach wpisów' : 'Podstawy wpisów' });
        } else if (zestawienie) {
          const nr = iTyt > 0 && /^\d+\.?$/.test(teksty[0]) ? teksty[0].replace('.', '') : null;
          if (nr && nr !== nrPozycji) { bloki.push({ typ: 'lp', tekst: `${zestawienie} nr ${nr}` }); nrPozycji = nr; }
          ostatniPod = bezPrefiksu(t);
          bloki.push({ typ: 'pod', tekst: ostatniPod });
        } else {
          bloki.push({ typ: 'rubryka', tekst: t });
        }
        poprzedniLp = null;
        continue;
      }
      if (tds.some(jestNaglowekKolumn) && !tds.some(jestDane)) continue;
      if (tds.length === 1) {
        const t = teksty[0];
        if (/^brak wpis/i.test(t)) bloki.push({ typ: 'brak', tekst: t });
        else if (/^Informacje znajdują się/i.test(t)) { /* odesłanie do zestawienia - pomijamy */ }
        else if (!jestPuste(t)) bloki.push({ typ: 'tekst', tekst: t });
        continue;
      }

      // Wiersz danych.
      let i = 0;
      if (zestawienie && jestOpis(tds[0]) && /^\d+\.?$/.test(teksty[0]) && tds.length > 2) {
        const nr = teksty[0].replace('.', '');
        if (nr !== nrPozycji) { bloki.push({ typ: 'lp', tekst: `${zestawienie} nr ${nr}` }); nrPozycji = nr; }
        i = 1;
        if (jestOpis(tds[1]) && /^\d+\.$/.test(teksty[1]) && tds.length > 3) i = 2; // Lp. wewnątrz pozycji
      }
      let lp = null;
      if (!zestawienie && maLp && jestOpis(tds[0]) && /^\d+\.$/.test(teksty[0]) && tds.length > 2) { lp = teksty[0]; i = 1; }

      const pierwszaDana = tds.findIndex((td, k) => k >= i && jestDane(td));
      const koniecOpisu = pierwszaDana < 0 ? tds.length : pierwszaDana;
      const opisy = teksty.slice(i, koniecOpisu);
      if (opisy.length > 1 && /^\d+\.$/.test(opisy[opisy.length - 1])) opisy.pop(); // indeks zmiany
      let dane = pierwszaDana < 0 ? [] : teksty.slice(pierwszaDana);
      if (pierwszaDana < 0 && opisy.length > 1) dane = [opisy.pop()];

      let wartosc, wykr = false;
      if (dane.length >= 3) {
        wykr = !jestPuste(dane[1]);
        wartosc = dane.slice(2).filter((d) => !jestPuste(d)).join(' ');
      } else {
        wartosc = dane.filter((d) => !jestPuste(d)).join(' ');
      }
      if (!wartosc || jestPuste(wartosc)) continue;
      let etyk = opisy.map(etykieta).filter((t) => t && !jestPuste(t) && !/^\d+\.?$/.test(t))
        .filter((t, k, a) => a.indexOf(t) === k).join(' - ');
      if (zestawienie && ostatniPod && etyk.startsWith(ostatniPod + ' - ')) etyk = etyk.slice(ostatniPod.length + 3);
      etyk = etyk.charAt(0).toUpperCase() + etyk.slice(1);
      if (lp && lp !== poprzedniLp) { bloki.push({ typ: 'lp', tekst: 'Lp. ' + lp.replace('.', '') }); poprzedniLp = lp; }
      bloki.push({ typ: 'kv', etykieta: etyk || '-', wartosc: formatujWartosc(wartosc), wykr });
    }
  }
  return { naglowek, wynik: uporzadkuj(bloki) };
}

function uporzadkuj(bloki) {
  const wynik = { tytul: '', rubryki: [], puste: [], brakWpisow: false };
  let biezaca = null;
  for (const b of bloki) {
    if (b.typ === 'dzial') {
      if (!wynik.tytul) wynik.tytul = b.tekst;
      else { biezaca = { tytul: b.tekst, wiersze: [], sekcja: true }; wynik.rubryki.push(biezaca); }
      continue;
    }
    if (b.typ === 'rubryka') { biezaca = { tytul: b.tekst, wiersze: [] }; wynik.rubryki.push(biezaca); continue; }
    if (b.typ === 'brak') { if (!biezaca) wynik.brakWpisow = true; continue; }
    if (!biezaca) { biezaca = { tytul: '', wiersze: [] }; wynik.rubryki.push(biezaca); }
    biezaca.wiersze.push(b);
  }
  for (const r of wynik.rubryki) {
    // Nagłówki (lp, pod) bez żadnej wartości po sobie są zbędne.
    const w = r.wiersze;
    r.wiersze = w.filter((x, k) => {
      if (x.typ !== 'lp' && x.typ !== 'pod') return true;
      for (let j = k + 1; j < w.length; j++) {
        if (w[j].typ === 'kv' || w[j].typ === 'tekst') return true;
        if (w[j].typ === 'lp' || (x.typ === 'pod' && w[j].typ === 'pod')) return false;
      }
      return false;
    });
  }
  wynik.rubryki = wynik.rubryki.filter((r) => {
    if (r.sekcja) return true;
    if (r.wiersze.some((w) => w.typ === 'kv' || w.typ === 'tekst')) return true;
    wynik.puste.push(r.tytul);
    return false;
  });
  // Sekcja "Wnioski i podstawy" bez treści nie jest potrzebna.
  wynik.rubryki = wynik.rubryki.filter((r, k, a) => !r.sekcja || (a[k + 1] && !a[k + 1].sekcja));
  wynik.puste = wynik.puste.filter((t) => t && !/^(Podstawy wpisów|Dane o wnioskach)/.test(t));
  return wynik;
}

function parsujKsiege(surowe) {
  const dzialy = {};
  let stan = '';
  for (const [kodDz] of EKW_DZIALY) {
    if (!surowe.dzialy[kodDz]) continue;
    const p = parsujDzial(surowe.dzialy[kodDz]);
    if (!stan) stan = p.naglowek;
    dzialy[kodDz] = p.wynik;
  }
  const m = stan.match(/STAN Z DNIA (\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?/);
  return { stanTekst: stan, data: m ? m[1] : '', godzina: m ? (m[2] || '') : '', dzialy };
}
