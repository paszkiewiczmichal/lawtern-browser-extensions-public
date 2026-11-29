// Podgląd HTML i dokument PDF (pdfmake) z tej samej, sparsowanej struktury księgi.
// Fonty PDF: Archivo i Newsreader (shared/fonts/static), ładowane przez shared/export.js.

// Kolory z tokenów Lawtern (shared/lawtern.css). Sygnałowy czerwony tylko przy oznaczeniu wykreślenia.
const KOLORY = { granat: '#12294c', tekst: '#00162f', pomocniczy: '#2b5680', linia: '#d7e6f4', tlo: '#f5f9ff', sekcja: '#eaf2fb', wykreslone: '#6b7f99', blad: '#a32c2c' };

function filtrujWykreslone(ksiega, pokaz) {
  if (pokaz) return ksiega;
  const kopia = JSON.parse(JSON.stringify(ksiega));
  for (const kod of Object.keys(kopia.dzialy)) {
    const d = kopia.dzialy[kod];
    for (const r of d.rubryki) r.wiersze = r.wiersze.filter((w) => !(w.typ === 'kv' && w.wykr));
    d.rubryki = d.rubryki.filter((r) => r.sekcja || r.wiersze.some((w) => w.typ === 'kv' || w.typ === 'tekst'));
    d.rubryki = d.rubryki.filter((r, k, a) => !r.sekcja || (a[k + 1] && !a[k + 1].sekcja));
    for (const r of d.rubryki) {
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
  }
  return kopia;
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function stanOpis(k) {
  return k.data ? `Stan z dnia ${k.data}${k.godzina ? ', godz. ' + k.godzina : ''}` : 'Stan z dnia pobrania';
}

function htmlKsiegi(k, numer) {
  const o = [];
  o.push(`<h2 class="kw-tytul">Księga wieczysta ${esc(numer)}</h2>`);
  o.push(`<p class="kw-sub">${esc(stanOpis(k))}. Wydruk zupełny z Przeglądarki Ksiąg Wieczystych. Pola bez wpisu pominięto.</p>`);
  for (const [kod, nazwa] of EKW_DZIALY) {
    const d = k.dzialy[kod];
    if (!d) continue;
    o.push(`<div class="kw-dzial">${esc(d.tytul || nazwa)}</div>`);
    if (d.brakWpisow && !d.rubryki.length) { o.push('<p class="kw-brak">Brak wpisów</p>'); continue; }
    let pusteWypisane = false;
    const wypiszPuste = () => { if (!pusteWypisane && d.puste.length) o.push(`<p class="kw-brak">Bez wpisów: ${esc(d.puste.join('; '))}</p>`); pusteWypisane = true; };
    for (const r of d.rubryki) {
      if (r.sekcja) { wypiszPuste(); o.push(`<div class="kw-sekcja">${esc(r.tytul)}</div>`); continue; }
      if (r.tytul) o.push(`<h3 class="kw-rubryka">${esc(r.tytul)}</h3>`);
      let tabela = [];
      const zamknij = () => { if (tabela.length) { o.push(`<table class="kw-kv">${tabela.join('')}</table>`); tabela = []; } };
      for (const w of r.wiersze) {
        if (w.typ === 'kv') {
          tabela.push(`<tr class="${w.wykr ? 'wykr' : ''}"><td>${esc(w.etykieta)}</td><td>${esc(w.wartosc)}${w.wykr ? ' <span class="znacznik">wykreślono</span>' : ''}</td></tr>`);
        } else {
          zamknij();
          o.push(`<div class="kw-${w.typ}">${esc(w.tekst)}</div>`);
        }
      }
      zamknij();
    }
    wypiszPuste();
  }
  return o.join('\n');
}

function pdfKsiegi(k, numer) {
  const tresc = [];
  tresc.push({ text: `Księga wieczysta ${numer}`, style: 'h1' });
  tresc.push({ text: `${stanOpis(k)}. Wydruk zupełny z Przeglądarki Ksiąg Wieczystych w układzie do czytania, bez zmian w treści. Pola bez wpisu pominięto.`, style: 'sub' });

  // Nagłówki czekają w kolejce i trafiają na stronę razem z pierwszym wierszem danych,
  // żeby nie zostawały same na dole strony.
  let oczekujace = [];
  const naglowek = (el) => oczekujace.push(el);
  const zwykly = (el) => { tresc.push(...oczekujace, el); oczekujace = []; };
  const dzial = (tekst) => ({
    table: { widths: ['*'], body: [[{ text: tekst, style: 'dzial' }]] },
    layout: { hLineWidth: (i) => (i === 1 ? 0.8 : 0), vLineWidth: () => 0, hLineColor: () => KOLORY.granat,
      paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 3 },
    margin: [0, 14, 0, 4],
  });
  const sekcja = (tekst) => ({
    table: { widths: ['*'], body: [[{ text: tekst, style: 'sekcja', fillColor: KOLORY.sekcja }]] },
    layout: 'noBorders', margin: [0, 8, 0, 2],
  });
  const tabela = (body, przesuniecie) => ({
    table: { widths: [165, '*'], body, dontBreakRows: true },
    layout: {
      fillColor: (i) => ((i + przesuniecie) % 2 ? KOLORY.tlo : null),
      hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.4),
      vLineWidth: () => 0, hLineColor: () => KOLORY.linia,
      paddingTop: () => 2.5, paddingBottom: () => 2.5,
    },
  });

  for (const [kod, nazwa] of EKW_DZIALY) {
    const d = k.dzialy[kod];
    if (!d) continue;
    naglowek(dzial(d.tytul || nazwa));
    if (d.brakWpisow && !d.rubryki.length) { zwykly({ text: 'Brak wpisów', style: 'brak' }); continue; }
    let pusteWypisane = false;
    const wypiszPuste = () => { if (!pusteWypisane && d.puste.length) zwykly({ text: 'Bez wpisów: ' + d.puste.join('; '), style: 'brak', margin: [0, 6, 0, 0] }); pusteWypisane = true; };
    for (const r of d.rubryki) {
      if (r.sekcja) { wypiszPuste(); naglowek(sekcja(r.tytul)); continue; }
      if (r.tytul) naglowek({ text: r.tytul, style: 'h3' });
      let wiersze = [];
      const zamknij = () => {
        if (!wiersze.length) return;
        tresc.push({ stack: [...oczekujace, tabela(wiersze.slice(0, 1), 0)], unbreakable: true });
        oczekujace = [];
        if (wiersze.length > 1) tresc.push(tabela(wiersze.slice(1), 1));
        wiersze = [];
      };
      for (const w of r.wiersze) {
        if (w.typ === 'kv') {
          wiersze.push([
            { text: w.etykieta, style: 'etykieta', ...(w.wykr ? { color: KOLORY.wykreslone } : {}) },
            w.wykr
              ? { text: [{ text: w.wartosc, color: KOLORY.wykreslone, decoration: 'lineThrough' }, { text: '  wykreślono', style: 'znacznik' }], style: 'wartosc' }
              : { text: w.wartosc, style: 'wartosc' },
          ]);
        } else {
          zamknij();
          const el = { text: w.tekst, style: w.typ === 'lp' ? 'lp' : w.typ === 'pod' ? 'pod' : 'tekst' };
          if (w.typ === 'tekst') zwykly(el); else naglowek(el);
        }
      }
      zamknij();
    }
    wypiszPuste();
  }
  tresc.push(...oczekujace);

  return {
    pageSize: 'A4',
    pageMargins: [40, 40, 40, 44],
    info: { title: `Księga wieczysta ${numer}`, author: 'El Wieczystador (Lawtern)', creator: 'El Wieczystador', subject: stanOpis(k) },
    content: tresc,
    footer: (nr, wszystkie) => ({
      columns: [
        { text: `KW ${numer} · ${stanOpis(k).toLowerCase()} · źródło: Przeglądarka Ksiąg Wieczystych`, alignment: 'left' },
        { text: `str. ${nr} z ${wszystkie}`, alignment: 'right', width: 70 },
      ],
      margin: [40, 14, 40, 0], fontSize: 7.5, color: KOLORY.pomocniczy,
    }),
    defaultStyle: { font: 'Archivo', fontSize: 9, lineHeight: 1.2, color: KOLORY.tekst },
    styles: {
      h1: { font: 'Newsreader', fontSize: 19, bold: true, color: KOLORY.tekst, margin: [0, 0, 0, 3] },
      sub: { fontSize: 8.5, color: KOLORY.pomocniczy, margin: [0, 0, 0, 4] },
      dzial: { bold: true, fontSize: 11, color: KOLORY.tekst },
      sekcja: { bold: true, fontSize: 9, color: KOLORY.granat, margin: [6, 2, 6, 2] },
      h3: { bold: true, fontSize: 9, color: KOLORY.granat, margin: [0, 8, 0, 2] },
      lp: { bold: true, fontSize: 8.5, color: KOLORY.pomocniczy, margin: [0, 5, 0, 1] },
      pod: { fontSize: 8.5, color: KOLORY.pomocniczy, margin: [0, 3, 0, 1] },
      tekst: { fontSize: 8.5, margin: [0, 2, 0, 2] },
      etykieta: { fontSize: 8.5, color: KOLORY.pomocniczy },
      wartosc: { fontSize: 9 },
      znacznik: { fontSize: 7.5, color: KOLORY.blad },
      brak: { fontSize: 8.5, color: KOLORY.pomocniczy },
    },
  };
}

let czcionkiGotowe = null;
function przygotujCzcionki() {
  if (!czcionkiGotowe) {
    czcionkiGotowe = lwExport.fonts().then((vfs) => {
      pdfMake.vfs = vfs;
      pdfMake.fonts = {
        Archivo: { normal: 'Archivo-Regular.ttf', bold: 'Archivo-SemiBold.ttf', italics: 'Archivo-Regular.ttf', bolditalics: 'Archivo-SemiBold.ttf' },
        Newsreader: { normal: 'Newsreader-SemiBold.ttf', bold: 'Newsreader-SemiBold.ttf', italics: 'Newsreader-SemiBold.ttf', bolditalics: 'Newsreader-SemiBold.ttf' },
      };
    });
  }
  return czcionkiGotowe;
}

async function blobPdf(k, numer) {
  await przygotujCzcionki();
  return new Promise((ok) => pdfMake.createPdf(pdfKsiegi(k, numer)).getBlob(ok));
}
