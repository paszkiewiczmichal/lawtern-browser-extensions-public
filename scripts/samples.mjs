// Przykładowe pliki wynikowe obu wtyczek z fikcyjnych danych: PDF, XLSX, Markdown i JSON księgi,
// raport dnia (HTML, Markdown, JSON, ICS) i akta sprawy (oś czasu HTML, Markdown, JSON).
// Użycie: node scripts/build.mjs && node scripts/samples.mjs   (wynik w preview/samples/)
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'preview', 'samples');
mkdirSync(out, { recursive: true });
const dist = join(root, 'dist', 'chrome');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = createServer((req, res) => {
  const file = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(dist) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const stub = `window.chrome = {
  runtime: { sendMessage: async () => ({}), getURL: (p) => p, id: 'samples', onMessage: { addListener() {} } },
  storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} }, session: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
  downloads: { download: async () => 1 }, tabs: { query: async () => [] }, scripting: { executeScript: async () => [] },
};`;
const toB64 = `async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }`;

const browser = await chromium.launch();
const write = (name, b64) => { writeFileSync(join(out, name), Buffer.from(b64, 'base64')); console.log(join(out, name)); };

// ---------- El Wieczystador ----------
{
  const page = await browser.newPage();
  await page.addInitScript(stub);
  page.on('pageerror', (e) => console.log(`[wieczystador] ${e.message}`));
  await page.goto(base + 'wieczystador/app.html');
  const files = await page.evaluate(async (toB64Src) => {
    const toB64 = eval(toB64Src);
    const kv = (etykieta, wartosc, wykr = false) => ({ typ: 'kv', etykieta, wartosc, wykr });
    const k = {
      stanTekst: 'STAN Z DNIA 2026-11-24 09:41', data: '2026-11-24', godzina: '09:41',
      dzialy: {
        OKLADKA: { tytul: 'Oznaczenie księgi', puste: [], brakWpisow: false, rubryki: [
          { tytul: 'Rubryka 0.1 - Informacje podstawowe', wiersze: [kv('Numer księgi', 'GD1M/00012345/6'), kv('Typ księgi', 'NIERUCHOMOŚĆ GRUNTOWA'), kv('Oznaczenie wydziału', 'SĄD REJONOWY GDAŃSK-PÓŁNOC W GDAŃSKU, III WYDZIAŁ KSIĄG WIECZYSTYCH')] }] },
        DIO: { tytul: 'Dział I-O - Oznaczenie nieruchomości', puste: ['Rubryka 1.5 - Obszar'], brakWpisow: false, rubryki: [
          { tytul: 'Rubryka 1.4 - Działka ewidencyjna', wiersze: [{ typ: 'lp', tekst: 'Lp. 1' }, kv('Identyfikator działki', '226101_1.0012.123/4'), kv('Numer działki', '123/4'), kv('Położenie', 'pomorskie, Gdańsk, Gdańsk'), kv('Ulica', 'Długa', true), kv('Ulica', 'Ogarna')] }] },
        DII: { tytul: 'Dział II - Własność', puste: [], brakWpisow: false, rubryki: [
          { tytul: 'Rubryka 2.2 - Właściciel', wiersze: [{ typ: 'lp', tekst: 'Lp. 1' }, kv('Udział', '1 / 1'), kv('Osoba fizyczna', 'JAN KOWALSKI, s. Adama')] },
          { tytul: 'Podstawy wpisów', sekcja: true, wiersze: [] },
          { tytul: 'Podstawy wpisów', wiersze: [{ typ: 'lp', tekst: 'Podstawa nr 1' }, { typ: 'pod', tekst: 'Dokument' }, kv('Rodzaj', 'AKT NOTARIALNY'), kv('Data', '2015-03-20'), kv('Repertorium', 'A 1234/2015')] }] },
        DIII: { tytul: 'Dział III - Prawa, roszczenia i ograniczenia', puste: [], brakWpisow: true, rubryki: [] },
        DIV: { tytul: 'Dział IV - Hipoteka', puste: [], brakWpisow: false, rubryki: [
          { tytul: 'Rubryka 4.4 - Hipoteka', wiersze: [{ typ: 'lp', tekst: 'Lp. 1' }, kv('Rodzaj hipoteki', 'HIPOTEKA UMOWNA', true), kv('Suma', '200 000,00 zł', true), { typ: 'lp', tekst: 'Lp. 2' }, kv('Rodzaj hipoteki', 'HIPOTEKA UMOWNA'), kv('Suma', '450 000,00 zł'), kv('Wierzyciel', 'BANK PRZYKŁADOWY SPÓŁKA AKCYJNA')] },
          { tytul: 'Rubryka 4.5 - Wzmianki', wiersze: [kv('Wzmianka o wniosku', 'Dz.Kw./GD1M/12345/26/1, wpływ 2026-11-20')] }] },
      },
    };
    const numer = 'GD1M/00012345/6';
    const zmiany = { previousState: '2026-10-02', previousRetrievedAt: '2026-10-02T08:00:00.000Z', added: ['Dział IV · Lp. 2 · Suma: 450 000,00 zł'], struck: [], removed: [] };
    return {
      'ksiega.pdf': await toB64(await blobPdf(k, numer)),
      'ksiega.xlsx': await toB64(xlsxKsiegi(k, numer)),
      'ksiega.md': await toB64(mdKsiegi(k, numer, true)),
      'ksiega.json': await toB64(jsonKsiegi(k, numer, zmiany)),
      wzmianki: btoa(unescape(encodeURIComponent(JSON.stringify(wzmiankiKsiegi(k))))),
    };
  }, toB64);
  console.log('wzmianki:', Buffer.from(files.wzmianki, 'base64').toString());
  delete files.wzmianki;
  for (const [n, b] of Object.entries(files)) write(n, b);
  await page.close();
}

// ---------- El Portalador ----------
{
  const page = await browser.newPage();
  await page.addInitScript(stub);
  page.on('pageerror', (e) => console.log(`[portalador] ${e.message}`));
  await page.goto(base + 'portalador/raport.html');
  await page.waitForTimeout(300);
  const files = await page.evaluate(async (toB64Src) => {
    const toB64 = eval(toB64Src);
    const { reportHtml, mailHtml } = await import('./lib/render.js');
    const { reportJson, reportMd, sessionEvents, caseJson, caseMd } = await import('./lib/export.js');
    const { caseTimelineHtml } = await import('./lib/akta_render.js');
    const font = await lwExport.reportFontCss();
    const r = {
      folder: '26.11.24-portal', runDate: { year: 2026, month: 11, day: 24 },
      since: new Date('2026-11-23T14:00:00Z'), until: new Date('2026-11-24T08:30:00Z'), count: 3, viaPortal: 1, pending: 1,
      cases: [
        { signature: 'I C 123/26', court: 'Sąd Rejonowy Gdańsk-Południe w Gdańsku', department: 'I Wydział Cywilny', appeal: 'gdansk',
          parties: [{ role: 'powód', names: ['Jan Kowalski'] }, { role: 'pozwany', names: ['ABC sp. z o.o.'] }],
          sessions: [{ id: 9001, date: '2026-12-15T09:30:00Z', procedure: 'Rozprawa', room: '112' }], viaPortal: true, pending: false,
          items: [
            { no: 1, title: 'Postanowienie', kind: 'postanowienie', docDate: '20 listopada 2026 r.', viaPortal: true, receivedAt: '2026-11-24T08:12:00Z', addressee: null,
              excerpt: 'Sąd postanawia zwolnić powoda od kosztów sądowych w całości.', copiesNote: 'To samo pismo wysłano też do: ABC sp. z o.o. (pozwany). Pobrano tylko ten egzemplarz.',
              file: '26.11.20-I_C_123_26_przez_portal_postanowienie.pdf', published: '2026-11-23T15:00:00Z' },
            { no: 2, title: 'Zarządzenie', kind: 'zarządzenie', docDate: '21 listopada 2026 r.', viaPortal: false, addressee: null,
              excerpt: '1. Doręczyć odpis pozwu pozwanemu. 2. Wyznaczyć termin rozprawy.', file: '26.11.21-I_C_123_26_zarzadzenie.pdf', published: '2026-11-23T16:00:00Z' },
          ] },
        { signature: 'V GC 88/26', court: 'Sąd Rejonowy Gdańsk-Północ w Gdańsku', department: 'V Wydział Gospodarczy', appeal: 'gdansk',
          parties: [{ role: 'powód', names: ['XYZ S.A.'] }], sessions: [], viaPortal: false, pending: true,
          items: [{ no: 1, title: 'Doręczenie oczekujące na odbiór', kind: 'nieodebrane', pending: true, docDate: '24 listopada 2026 r.', excerpt: '', file: null, published: '2026-11-24T07:00:00Z' }] },
      ],
    };
    const c = {
      signature: 'I C 123/26', court: 'Sąd Rejonowy Gdańsk-Południe w Gdańsku', department: 'I Wydział Cywilny', ctx: 'gdansk', appeal: 'gdańska',
      subject: 'o zapłatę', value: '12 500,00', judge: 'SSR Anna Nowak', receiptDate: '2026-02-10T09:00:00Z', finished: false,
      parties: [{ role: 'powód', list: [{ name: 'Jan Kowalski', reps: ['r.pr. Maria Wiśniewska (pełnomocnik)'] }] }, { role: 'pozwany', list: [{ name: 'ABC sp. z o.o.', reps: [] }] }],
      nextSession: { date: '2026-12-15T09:30:00Z', dateText: '15.12.2026', title: 'Rozprawa, 10:30, sala 112' },
      counts: { doc: 2, act: 1, ses: 1, dor: 1, wait: 0 },
      items: [
        { kind: 'ses', cat: 'ses', date: '2026-12-15T09:30:00Z', future: true, sessionId: 9001, procedure: 'Rozprawa', room: '112', title: 'Rozprawa, 10:30, sala 112', detail: 'Zaplanowane.', dateText: '15.12.2026', month: 'Grudzień 2026' },
        { kind: 'doc', cat: 'doc', date: '2026-11-20T10:00:00Z', title: 'Postanowienie', viaPortal: true, receivedAt: '2026-11-24T08:12:00Z', detail: 'Doręczone przez portal, odebrane 24.11.2026, 09:12.', file: '26.11.20-I_C_123_26_przez_portal_postanowienie.pdf', dateText: '20.11.2026', month: 'Listopad 2026' },
        { kind: 'dor', cat: 'dor', date: '2026-11-20T10:05:00Z', title: 'Doręczenie do: Jan Kowalski', detail: 'Odebrane 24.11.2026.', dateText: '20.11.2026', month: 'Listopad 2026' },
        { kind: 'act', cat: 'act', date: '2026-02-12T10:00:00Z', title: 'Wpływ pozwu', detail: 'nadawca: Jan Kowalski', dateText: '12.02.2026', month: 'Luty 2026' },
        { kind: 'doc', cat: 'doc', date: '2026-02-10T10:00:00Z', title: 'Pozew', detail: '', file: '26.02.10-I_C_123_26_pozew.pdf', dateText: '10.02.2026', month: 'Luty 2026' },
      ],
    };
    const saved = new Set(['26.11.20-I_C_123_26_przez_portal_postanowienie.pdf', '26.02.10-I_C_123_26_pozew.pdf']);
    const enc = (s) => btoa(unescape(encodeURIComponent(s)));
    return {
      'raport.html': enc(reportHtml(r, font)),
      'mail.html': enc(`<!doctype html><meta charset="utf-8"><body style="max-width:760px;margin:24px auto">${mailHtml(r)}</body>`),
      'raport.md': await toB64(reportMd(r)),
      'raport.json': await toB64(reportJson(r)),
      'posiedzenia.ics': await toB64(lwExport.ics(sessionEvents(r.cases), { name: 'Posiedzenia z portalu' })),
      'os_czasu.html': enc(caseTimelineHtml(c, { fontCss: font, savedFiles: saved })),
      'akta.md': await toB64(caseMd(c, saved)),
      'akta.json': await toB64(caseJson(c, saved)),
      'akta.ics': await toB64(lwExport.ics(sessionEvents([c]), { name: c.signature })),
    };
  }, toB64);
  for (const [n, b] of Object.entries(files)) write(n, b);
  for (const n of ['raport', 'mail', 'os_czasu']) {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto(`file://${join(out, `${n}.html`)}`);
    await page.screenshot({ path: join(out, `${n}.png`), fullPage: true });
    console.log(join(out, `${n}.png`));
  }
  await page.close();
}

await browser.close();
server.close();
