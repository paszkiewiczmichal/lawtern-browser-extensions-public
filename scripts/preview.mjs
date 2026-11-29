// Zrzuty ekranów wtyczek bez instalowania ich w przeglądarce: strona z dist/ w Chromium,
// API chrome.* zastąpione atrapą, stan wypełniony przykładowymi danymi.
// Użycie: node scripts/build.mjs && node scripts/preview.mjs   (wynik w preview/, pakiety z dist/chrome)
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'preview');
mkdirSync(out, { recursive: true });

const stub = (state) => `
  window.chrome = {
    runtime: { sendMessage: async () => ({}), getURL: (p) => p, id: 'preview', onMessage: { addListener() {} } },
    storage: {
      local: { get: async () => (${JSON.stringify(state)}), set: async () => {} },
      session: { get: async () => ({}), set: async () => {}, remove: async () => {} },
      onChanged: { addListener() {} },
    },
    downloads: { download: async () => 1, open() {}, show() {}, showDefaultFolder() {}, search: async () => [] },
    tabs: { query: async () => [], create: async () => ({}), update: async () => ({}) },
    scripting: { executeScript: async () => [] },
  };`;

const sampleKw = `
  <h2 class="kw-tytul">Księga wieczysta GD1M/00012345/6</h2>
  <p class="kw-sub">Stan z dnia 2026-11-24. Wydruk zupełny z Przeglądarki Ksiąg Wieczystych. Pola bez wpisu pominięto.</p>
  <div class="kw-dzial">Dział I-O. Oznaczenie nieruchomości</div>
  <h3 class="kw-rubryka">Rubryka 1.4. Położenie</h3>
  <table class="kw-kv"><tr><td>Województwo</td><td>pomorskie</td></tr><tr><td>Powiat</td><td>Gdańsk</td></tr>
  <tr><td>Miejscowość</td><td>Gdańsk</td></tr><tr class="wykr"><td>Ulica</td><td>Długa <span class="znacznik">wykreślono</span></td></tr></table>
  <div class="kw-sekcja">Podrubryka 1.4.4. Działka ewidencyjna</div>
  <table class="kw-kv"><tr><td>Identyfikator działki</td><td>226101_1.0012.123/4</td></tr></table>
  <div class="kw-dzial">Dział II. Własność</div><p class="kw-brak">Bez wpisów: rubryka 2.1</p>`;

const scenes = [
  {
    name: 'wieczystador', page: 'wieczystador/app.html',
    state: { formaty: ['pdf', 'xlsx'], ostatnie: [{ numer: 'GD1M/00012345/6', data: '2026-11-24' }, { numer: 'WA4M/00098765/1', data: '2026-11-20' }] },
    fill: `
      document.getElementById('numer').value = 'GD1M/00012345/6';
      const kroki = document.getElementById('kroki');
      kroki.innerHTML = ['Wyszukanie księgi w EKW','Oznaczenie księgi','Dział I-O','Dział I-Sp','Dział II','Dział III','Dział IV','Zapis plików']
        .map((n) => '<li class="ok"><span class="ikona"></span>' + n + '</li>').join('');
      kroki.hidden = false;
      document.getElementById('gotoweTekst').textContent = 'Zapisano w Pobranych';
      document.getElementById('zapisane').innerHTML = '<li>26.11.24-KW_GD1M_00012345_6.pdf</li><li>26.11.24-KW_GD1M_00012345_6.xlsx</li>';
      document.getElementById('gotowe').hidden = false;
      document.getElementById('zmiany').innerHTML = '<p>Porównanie z wersją stanu z 2026-10-02.</p><h3>Nowe wpisy (2)</h3><ul><li>Dział IV · Rubryka 4.4 Hipoteka · Lp. 2 · Suma: 450 000,00 zł</li><li>Dział IV · Rubryka 4.4 Hipoteka · Lp. 2 · Wierzyciel: Bank Przykładowy S.A.</li></ul>';
      document.getElementById('zmianyKarta').hidden = false;
      document.getElementById('podglad').innerHTML = ${JSON.stringify(sampleKw)};
      document.getElementById('podgladKarta').hidden = false;`,
  },
  {
    name: 'portalador-raport', page: 'portalador/raport.html', state: {},
    fill: `
      const $ = (id) => document.getElementById(id);
      $('session').className = 'session ok'; $('session').textContent = 'Zalogowano w portalu';
      $('run').disabled = false;
      $('since').value = '2026-11-23T15:00'; $('until').value = '2026-11-24T09:30';
      $('sinceHint').textContent = 'Od końca poprzedniego raportu: 23.11.2026, 15:00.';
      $('folder').textContent = '26.11.24-portal';
      $('mCases').textContent = '7'; $('mDocs').textContent = '19'; $('mPortal').textContent = '2'; $('mPortal').classList.add('metric', 'alert');
      $('mail').innerHTML = '<p style="margin:0">Odebrane z portalu i zapisane w folderze <b>26.11.24-portal</b>:</p><p style="margin:18px 0 0"><b>I C 123/26</b> <span style="color:#2b5680">Sąd Rejonowy Gdańsk-Południe w Gdańsku, I Wydział Cywilny</span></p><p style="margin:8px 0 0"><b>1. Postanowienie</b> z 20 listopada 2026 r. <span style="color:#a32c2c">(doręczone przez portal, odebrane 24.11.2026, 09:12)</span><br>Sąd postanawia zwolnić powoda od kosztów sądowych w całości.</p>';
      $('files').innerHTML = '<li><span>26.11.20-I_C_123_26_przez_portal_postanowienie.pdf</span><span class="state">zapisano</span></li><li><span>26.11.24-raport_portal.html</span><span class="state">zapisano</span></li><li><span>26.11.24-posiedzenia.ics</span><span class="state">zapisano</span></li>';
      $('result').hidden = false;`,
  },
  {
    name: 'portalador-akta', page: 'portalador/raport.html', state: {},
    fill: `
      const $ = (id) => document.getElementById(id);
      $('tabAkta').click();
      $('aktaSession').className = 'session ok'; $('aktaSession').textContent = 'Zalogowano w portalu';
      $('aktaFolder').textContent = '26.11.24-akta';
      $('aktaSig').value = 'I C 123/26\\nV GC 88/26';
      $('aktaSearch').disabled = false;
      $('aktaFound').textContent = 'Znaleziono 2 sprawy';
      $('aktaRows').innerHTML = '<tr class="picked"><td><input type="checkbox" checked></td><td><div class="sig">I C 123/26</div><div class="small">SR Gdańsk-Południe</div></td><td>Jan Nowak przeciwko ABC sp. z o.o.</td><td>o zapłatę</td><td><span class="badge">w toku</span></td></tr><tr><td><input type="checkbox"></td><td><div class="sig">V GC 88/26</div><div class="small">SR Gdańsk-Północ</div></td><td>XYZ S.A. przeciwko Adam Kowalski</td><td>o zapłatę</td><td><span class="badge">zakończona</span></td></tr>';
      $('aktaPicked').innerHTML = 'Zaznaczone: <b>1 sprawa</b>';
      $('aktaLoad').disabled = false;
      $('aktaResults').hidden = false;`,
  },
  { name: 'portalador-instrukcja', page: 'portalador/instrukcja.html', state: {}, noPue: true },
  { name: 'wieczystador-instrukcja', page: 'wieczystador/instrukcja.html', state: {}, noPue: true },
];

// Moduły ES nie ładują się z file://, więc dist/ idzie przez lokalny serwer.
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.json': 'application/json' };
const server = createServer((req, res) => {
  const file = join(root, 'dist', 'chrome', decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(join(root, 'dist', 'chrome')) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
for (const s of scenes) {
  for (const pue of s.noPue ? [false] : [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    await page.addInitScript(stub({ ...s.state, pue }));
    page.on('pageerror', (e) => console.log(`[${s.name}] ${e.message}`));
    await page.goto(base + s.page);
    await page.waitForTimeout(400);
    if (s.fill) await page.evaluate(s.fill);
    await page.evaluate(() => document.fonts.ready);
    const file = join(out, `${s.name}${pue ? '-pue' : ''}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log(file);
    await page.close();
  }
}
await browser.close();
server.close();
