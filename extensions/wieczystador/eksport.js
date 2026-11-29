// Eksport księgi do XLSX, Markdown i JSON oraz porównanie z poprzednim pobraniem.
// Wszystkie formaty powstają z tej samej struktury co PDF (parser.js), z tym samym filtrem wykreśleń.

const NAZWY_DZIALOW = Object.fromEntries(EKW_DZIALY);

// Księga jako płaska lista wierszy: dział, rubryka, pozycja (Lp. / podstawa / podrubryka), pole, wartość.
function wierszeKsiegi(k) {
  const out = [];
  for (const [kod, nazwa] of EKW_DZIALY) {
    const d = k.dzialy[kod];
    if (!d) continue;
    const dzial = d.tytul || nazwa;
    let sekcja = '';
    for (const r of d.rubryki) {
      if (r.sekcja) { sekcja = r.tytul; continue; }
      const rubryka = [sekcja, r.tytul].filter(Boolean).join(' › ');
      let lp = '';
      let pod = '';
      for (const w of r.wiersze) {
        if (w.typ === 'lp') { lp = w.tekst; pod = ''; continue; }
        if (w.typ === 'pod') { pod = w.tekst; continue; }
        const pozycja = [lp, pod].filter(Boolean).join(' › ');
        if (w.typ === 'kv') out.push({ kod, dzial, rubryka, pozycja, pole: w.etykieta, wartosc: w.wartosc, wykr: !!w.wykr });
        else if (w.typ === 'tekst') out.push({ kod, dzial, rubryka, pozycja, pole: '', wartosc: w.tekst, wykr: false });
      }
    }
  }
  return out;
}

// Krótkie nazwy arkuszy (Excel: najwyżej 31 znaków).
const ARKUSZE = { OKLADKA: 'Oznaczenie księgi', DIO: 'Dział I-O', DIS: 'Dział I-Sp', DII: 'Dział II', DIII: 'Dział III', DIV: 'Dział IV' };

// Arkusz działu w układzie jak w PDF: nagłówek księgi, belka działu, rubryki, pozycje, pole i wartość.
function arkuszDzialu(kod, d, k, numer) {
  const w = [
    { cells: [`Księga wieczysta ${numer}`], style: 'title', merge: true, height: 24 },
    { cells: [`${stanOpis(k)}. Wydruk zupełny z Przeglądarki Ksiąg Wieczystych.`], style: 'meta', merge: true },
    { cells: [''], style: 'default' },
    { cells: [d.tytul || NAZWY_DZIALOW[kod]], style: 'section', merge: true, height: 22 },
  ];
  if (d.brakWpisow && !d.rubryki.length) { w.push({ cells: ['Brak wpisów'], style: 'sub', merge: true }); return w; }
  let pusteWypisane = false;
  const wypiszPuste = () => {
    if (!pusteWypisane && d.puste.length) w.push({ cells: [''], style: 'default' }, { cells: [`Bez wpisów: ${d.puste.join('; ')}`], style: 'sub', merge: true });
    pusteWypisane = true;
  };
  for (const r of d.rubryki) {
    if (r.sekcja) { wypiszPuste(); w.push({ cells: [''], style: 'default' }, { cells: [r.tytul], style: 'section', merge: true, height: 20 }); continue; }
    w.push({ cells: [''], style: 'default' });
    if (r.tytul) w.push({ cells: [r.tytul], style: 'group', merge: true, height: 20 });
    for (const x of r.wiersze) {
      if (x.typ === 'kv') {
        w.push(x.wykr
          ? { cells: [x.etykieta, `${x.wartosc} (wykreślono)`], style: 'struck' }
          : { cells: [x.etykieta, x.wartosc], styles: ['label', 'wrap'] });
      } else if (x.typ === 'lp') {
        w.push({ cells: [x.tekst], style: 'item', merge: true });
      } else if (x.typ === 'pod') {
        w.push({ cells: [x.tekst], style: 'sub', merge: true });
      } else {
        w.push({ cells: ['', x.tekst], style: 'wrap' });
      }
    }
  }
  wypiszPuste();
  return w;
}

function xlsxKsiegi(k, numer) {
  const dzialy = EKW_DZIALY.filter(([kod]) => k.dzialy[kod]).map(([kod]) => ({
    name: ARKUSZE[kod] || kod,
    header: false,
    gridlines: false,
    columns: [{ width: 42 }, { width: 78 }],
    rows: arkuszDzialu(kod, k.dzialy[kod], k, numer),
  }));
  const wiersze = wierszeKsiegi(k);
  return lwExport.xlsx([
    ...dzialy,
    {
      name: 'Wszystkie wpisy',
      columns: [
        { title: 'Dział', width: 16 }, { title: 'Rubryka', width: 34 }, { title: 'Pozycja', width: 18 },
        { title: 'Pole', width: 34 }, { title: 'Wartość', width: 60 }, { title: 'Wykreślono', width: 12 },
      ],
      rows: wiersze.map((x) => ({ cells: [ARKUSZE[x.kod] || x.dzial, x.rubryka, x.pozycja, x.pole, x.wartosc, x.wykr ? 'tak' : ''], struck: x.wykr })),
    },
  ], { title: `Księga wieczysta ${numer}`, creator: 'El Wieczystador' });
}

function jsonKsiegi(k, numer, zmiany = null) {
  const sections = EKW_DZIALY.filter(([kod]) => k.dzialy[kod]).map(([kod, nazwa]) => {
    const d = k.dzialy[kod];
    return {
      code: kod,
      title: d.tytul || nazwa,
      noEntries: !!(d.brakWpisow && !d.rubryki.length),
      emptyRubrics: d.puste,
      rubrics: d.rubryki.map((r) => ({
        title: r.tytul,
        section: !!r.sekcja,
        rows: r.wiersze.map((w) => (w.typ === 'kv'
          ? { type: 'field', label: w.etykieta, value: w.wartosc, struck: !!w.wykr }
          : { type: { lp: 'position', pod: 'subheading', tekst: 'text' }[w.typ] || w.typ, text: w.tekst })),
      })),
    };
  });
  const dane = {
    format: 'lawtern.ksiega-wieczysta/1',
    number: numer,
    state: { text: k.stanTekst, date: k.data || null, time: k.godzina || null },
    source: 'Przeglądarka Ksiąg Wieczystych (przegladarka-ekw.ms.gov.pl), wydruk zupełny',
    retrievedAt: new Date().toISOString(),
    sections,
  };
  if (zmiany) dane.changesSincePrevious = zmiany;
  return new Blob([JSON.stringify(dane, null, 2)], { type: 'application/json' });
}

function mdKsiegi(k, numer, wykreslone) {
  return new Blob([markdownKsiegi(k, numer, { wykreslone }) + '\n'], { type: 'text/markdown' });
}

// ---------- Zmiany od poprzedniego pobrania ----------
// W chrome.storage.local zostaje lista wpisów ostatnio pobranej wersji (pełnej, z wykreśleniami).
const LIMIT_STANOW = 40;
const kluczWiersza = (w) => [w.kod, w.rubryka, w.pozycja, w.pole, w.wartosc].join('|');
const opisWiersza = (w) => [NAZWY_DZIALOW[w.kod] || w.dzial, w.rubryka, w.pozycja, w.pole ? `${w.pole}: ${w.wartosc}` : w.wartosc]
  .filter(Boolean).join(' · ');

async function porownajZPoprzednim(numer, k) {
  const wiersze = wierszeKsiegi(k);
  const klucz = `stan:${numer}`;
  const { [klucz]: poprzedni, stany = [] } = await chrome.storage.local.get([klucz, 'stany']);
  const teraz = { data: k.data, kiedy: Date.now(), wpisy: wiersze.map((w) => [kluczWiersza(w), w.wykr ? 1 : 0, opisWiersza(w)]) };
  const kolejka = [numer, ...stany.filter((n) => n !== numer)];
  const doUsuniecia = kolejka.slice(LIMIT_STANOW).map((n) => `stan:${n}`);
  await chrome.storage.local.set({ [klucz]: teraz, stany: kolejka.slice(0, LIMIT_STANOW) });
  if (doUsuniecia.length) await chrome.storage.local.remove(doUsuniecia);
  if (!poprzedni) return null;

  const przed = new Map(poprzedni.wpisy.map(([kl, wykr]) => [kl, wykr]));
  const po = new Set(teraz.wpisy.map(([kl]) => kl));
  const nowe = teraz.wpisy.filter(([kl]) => !przed.has(kl)).map(([, , opis]) => opis);
  const wykreslone = teraz.wpisy.filter(([kl, wykr]) => wykr && przed.get(kl) === 0).map(([, , opis]) => opis);
  const usuniete = poprzedni.wpisy.filter(([kl]) => !po.has(kl)).map(([, , opis]) => opis);
  return { previousState: poprzedni.data || null, previousRetrievedAt: new Date(poprzedni.kiedy).toISOString(), added: nowe, struck: wykreslone, removed: usuniete };
}

// Wzmianki o wnioskach w dziale (wpis w toku). Rozpoznawane po nazwie rubryki albo pola.
function wzmiankiKsiegi(k) {
  return wierszeKsiegi(k).filter((w) => !w.wykr && /wzmiank/i.test(`${w.rubryka} ${w.pole}`)).map(opisWiersza);
}
