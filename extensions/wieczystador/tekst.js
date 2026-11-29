// Treść księgi jako Markdown: eksport do pliku i schowek.

function markdownKsiegi(k, numer, { wykreslone } = {}) {
  const o = [];
  o.push(`# Księga wieczysta ${numer}`);
  o.push(`${stanOpis(k)}. Źródło: Przeglądarka Ksiąg Wieczystych (wydruk treści zupełnej), pobrane przez wtyczkę El Wieczystador. `
    + (wykreslone ? 'Wpisy wykreślone są przekreślone i oznaczone „(wykreślono)”.' : 'Pominięto wpisy wykreślone.')
    + ' Pola bez wpisu pominięto.');
  for (const [kod, nazwa] of EKW_DZIALY) {
    const d = k.dzialy[kod];
    if (!d) continue;
    o.push('', `## ${d.tytul || nazwa}`);
    if (d.brakWpisow && !d.rubryki.length) { o.push('Brak wpisów.'); continue; }
    let puste = false;
    const wypiszPuste = () => { if (!puste && d.puste.length) o.push('', `Bez wpisów: ${d.puste.join('; ')}.`); puste = true; };
    for (const r of d.rubryki) {
      if (r.sekcja) { wypiszPuste(); o.push('', `### ${r.tytul}`); continue; }
      if (r.tytul) o.push('', `#### ${r.tytul}`);
      for (const w of r.wiersze) {
        if (w.typ === 'kv') o.push(w.wykr ? `- ~~${w.etykieta}: ${w.wartosc}~~ (wykreślono)` : `- ${w.etykieta}: ${w.wartosc}`);
        else if (w.typ === 'lp') o.push(`**${w.tekst}**`);
        else if (w.typ === 'pod') o.push(`*${w.tekst}*`);
        else o.push(w.tekst);
      }
    }
    wypiszPuste();
  }
  return o.join('\n');
}
