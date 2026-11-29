// Grafiki do katalogów przeglądarek: zrzuty 1280x800 (JPEG, bez kanału alfa), mały kafel 440x280, baner 1400x560.
// Użycie: node scripts/build.mjs && node scripts/samples.mjs && node scripts/store-assets.mjs   (wynik w store/<wtyczka>/)
// Dane na zrzutach są fikcyjne.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'chrome');
const samples = join(root, 'preview', 'samples');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.startsWith('/samples/') ? join(samples, path.slice(9)) : join(dist, path);
  if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/`;

if (!existsSync(join(samples, 'ksiega-duza-1.png'))) {
  execFileSync('pdftoppm', ['-r', '110', '-png', '-f', '1', '-l', '1', join(samples, 'ksiega.pdf'), join(samples, 'ksiega-duza')]);
}

const stub = (state) => `window.chrome = {
  runtime: { sendMessage: async () => ({}), getURL: (p) => p, id: 'store', onMessage: { addListener() {} } },
  storage: { local: { get: async () => (${JSON.stringify(state)}), set: async () => {} }, session: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
  downloads: { download: async () => 1 }, tabs: { query: async () => [] }, scripting: { executeScript: async () => [] },
};`;

const KW_ROWS = `
  <h2 class="kw-tytul">Księga wieczysta GD1M/00012345/6</h2>
  <p class="kw-sub">Stan z dnia 2026-11-24, godz. 09:41. Wydruk zupełny z Przeglądarki Ksiąg Wieczystych. Pola bez wpisu pominięto.</p>
  <div class="kw-dzial">Dział I-O - Oznaczenie nieruchomości</div>
  <h3 class="kw-rubryka">Rubryka 1.4 - Działka ewidencyjna</h3>
  <div class="kw-lp">Lp. 1</div>
  <table class="kw-kv"><tr><td>Identyfikator działki</td><td>226101_1.0012.123/4</td></tr><tr><td>Numer działki</td><td>123/4</td></tr>
  <tr><td>Położenie</td><td>pomorskie, Gdańsk, Gdańsk</td></tr><tr class="wykr"><td>Ulica</td><td>Długa <span class="znacznik">wykreślono</span></td></tr><tr><td>Ulica</td><td>Ogarna</td></tr></table>
  <div class="kw-dzial">Dział IV - Hipoteka</div>
  <h3 class="kw-rubryka">Rubryka 4.4 - Hipoteka</h3>
  <div class="kw-lp">Lp. 2</div>
  <table class="kw-kv"><tr><td>Rodzaj hipoteki</td><td>HIPOTEKA UMOWNA</td></tr><tr><td>Suma</td><td>450 000,00 zł</td></tr><tr><td>Wierzyciel</td><td>BANK PRZYKŁADOWY S.A.</td></tr></table>`;

const WIECZYSTADOR_FILL = `
  const $ = (id) => document.getElementById(id);
  $('numer').value = 'GD1M/00012345/6';
  $('kroki').innerHTML = ['Wyszukanie księgi w EKW','Oznaczenie księgi','Dział I-O','Dział I-Sp','Dział II','Dział III','Dział IV','Zapis plików'].map((n) => '<li class="ok"><span class="ikona"></span>' + n + '</li>').join('');
  $('kroki').hidden = false;
  $('gotoweTekst').textContent = 'Zapisano w Pobranych';
  $('zapisane').innerHTML = '<li>26.11.24-KW_GD1M_00012345_6.pdf</li><li>26.11.24-KW_GD1M_00012345_6.xlsx</li>';
  $('gotowe').hidden = false;
  $('zmiany').innerHTML = '<p>Porównanie z wersją stanu z 2026-10-02.</p><h3>Nowe wpisy (3)</h3><ul><li>Dział IV · Rubryka 4.4 - Hipoteka · Lp. 2 · Rodzaj hipoteki: HIPOTEKA UMOWNA</li><li>Dział IV · Rubryka 4.4 - Hipoteka · Lp. 2 · Suma: 450 000,00 zł</li><li>Dział IV · Rubryka 4.4 - Hipoteka · Lp. 2 · Wierzyciel: BANK PRZYKŁADOWY S.A.</li></ul>';
  $('zmianyKarta').hidden = false;
  $('podglad').innerHTML = ${JSON.stringify(KW_ROWS)};
  $('podgladKarta').hidden = false;
  $('ostatnieKarta').hidden = true;`;

const PORTALADOR_RAPORT_FILL = `
  const $ = (id) => document.getElementById(id);
  $('session').className = 'session ok'; $('session').textContent = 'Zalogowano w portalu'; $('openPortal').hidden = true;
  $('run').disabled = false;
  $('since').value = '2026-11-23T15:00'; $('until').value = '2026-11-24T09:30';
  $('sinceHint').textContent = 'Od końca poprzedniego raportu: 23.11.2026, 15:00.';
  $('folder').textContent = '26.11.24-portal';
  $('mCases').textContent = '4'; $('mDocs').textContent = '9'; $('mPortal').textContent = '2'; $('mPortal').classList.add('alert');
  $('mail').innerHTML = '<p style="margin:0">Odebrane z portalu i zapisane w folderze <b>26.11.24-portal</b>:</p><p style="margin:16px 0 0"><b>I C 123/26</b> <span style="color:#2b5680">Sąd Rejonowy Gdańsk-Południe w Gdańsku, I Wydział Cywilny</span></p><p style="margin:0;color:#2b5680">Powód: Jan Kowalski. Pozwany: ABC sp. z o.o.</p><p style="margin:8px 0 0"><b>1. Postanowienie</b> z 20 listopada 2026 r. <span style="color:#a32c2c">(doręczone przez portal, odebrane 24.11.2026, 09:12)</span><br>Sąd postanawia zwolnić powoda od kosztów sądowych w całości.<br><span style="color:#2b5680;font-size:12.5px">Plik: 26.11.20-I_C_123_26_przez_portal_postanowienie.pdf</span></p>';
  $('result').hidden = false;`;

const PORTALADOR_AKTA_FILL = `
  const $ = (id) => document.getElementById(id);
  $('tabAkta').click();
  $('aktaSession').className = 'session ok'; $('aktaSession').textContent = 'Zalogowano w portalu';
  $('aktaFolder').textContent = '26.11.24-akta';
  $('aktaSig').value = 'I C 123/26\\nV GC 88/26';
  $('aktaSearch').disabled = false;
  $('aktaFound').textContent = 'Znaleziono 2 sprawy.';
  $('aktaRows').innerHTML = '<tr class="picked"><td><input type="checkbox" checked></td><td><div class="sig">I C 123/26</div><div class="small">Sąd Rejonowy Gdańsk-Południe w Gdańsku</div><div class="small">Apelacja gdańska</div></td><td>Jan Kowalski <span class="small">(powód)</span><br>ABC sp. z o.o. <span class="small">(pozwany)</span></td><td>o zapłatę</td><td><span class="badge">w toku</span></td></tr><tr class="picked"><td><input type="checkbox" checked></td><td><div class="sig">V GC 88/26</div><div class="small">Sąd Rejonowy Gdańsk-Północ w Gdańsku</div><div class="small">Apelacja gdańska</div></td><td>XYZ S.A. <span class="small">(powód)</span><br>Adam Nowak <span class="small">(pozwany)</span></td><td>o zapłatę</td><td><span class="badge">w toku</span></td></tr>';
  $('aktaPicked').innerHTML = 'Zaznaczone: <b>2 sprawy</b>';
  $('aktaLoad').disabled = false;
  $('aktaResults').hidden = false;`;

const frame = (title, sub, img) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/wieczystador/shared/lawtern.css">
<body style="margin:0;width:1280px;height:800px;overflow:hidden;display:flex;align-items:center;gap:56px;padding:0 72px;box-sizing:border-box;background:#eaf2fb">
<div style="flex:0 0 330px"><h1 style="font:600 38px/1.15 var(--font-display);color:var(--text-strong);margin:0 0 16px">${title}</h1>
<p style="font-size:18px;line-height:1.55;color:var(--text-muted)">${sub}</p></div>
<div style="flex:1;height:720px;overflow:hidden;border-radius:8px;border:1px solid var(--line-hairline);background:#fff">${img}</div></body>`;

const tile = (name, sub, mascot, w, h) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/${name}/shared/lawtern.css">
<body style="margin:0;width:${w}px;height:${h}px;overflow:hidden;background:#f5f9ff;display:flex;align-items:center;justify-content:center;gap:${w > 1000 ? 56 : 18}px;padding:0 ${w > 1000 ? 96 : 24}px;box-sizing:border-box">
<img src="/${name}/icons/128.png" style="width:${w > 1000 ? 300 : 128}px;height:${w > 1000 ? 300 : 128}px">
<div><div style="font:600 ${w > 1000 ? 76 : 30}px/1.05 var(--font-display);color:var(--text-strong);white-space:nowrap">${mascot}</div>
<div style="margin-top:${w > 1000 ? 18 : 10}px;font:400 ${w > 1000 ? 28 : 15}px/1.4 var(--font-ui);color:var(--text-muted)">${sub}</div>
<div style="margin-top:${w > 1000 ? 28 : 14}px;display:flex;align-items:center;gap:8px;font:600 ${w > 1000 ? 20 : 12}px var(--font-ui);color:var(--text-strong)"><img src="/${name}/shared/brand/lawtern-mark-64.png" style="width:${w > 1000 ? 28 : 16}px">Lawtern</div></div></body>`;

const jobs = {
  wieczystador: [
    { file: '1-pobieranie.jpg', page: 'wieczystador/app.html', fill: WIECZYSTADOR_FILL, state: { formaty: ['pdf', 'xlsx'] } },
    { file: '2-podglad.jpg', page: 'wieczystador/app.html', fill: WIECZYSTADOR_FILL + "document.getElementById('podgladKarta').scrollIntoView();", state: { formaty: ['pdf', 'xlsx'] } },
    { file: '3-pdf.jpg', html: frame('Czytelny PDF', 'Wszystkie działy księgi w jednym pliku. Pola bez wpisu pominięte, wpisy wykreślone przekreślone. Do tego XLSX, Markdown i JSON.', '<img src="/samples/ksiega-duza-1.png" style="width:100%">') },
    { file: 'kafel-440x280.jpg', html: tile('wieczystador', 'Księga wieczysta do PDF, XLSX i Markdown', 'El Wieczystador', 440, 280), w: 440, h: 280 },
    { file: 'baner-1400x560.jpg', html: tile('wieczystador', 'Księga wieczysta z EKW do PDF, XLSX i Markdown', 'El Wieczystador', 1400, 560), w: 1400, h: 560 },
  ],
  portalador: [
    { file: '1-raport-dnia.jpg', page: 'portalador/raport.html', fill: PORTALADOR_RAPORT_FILL },
    { file: '2-akta-sprawy.jpg', page: 'portalador/raport.html', fill: PORTALADOR_AKTA_FILL },
    { file: '3-raport-html.jpg', html: frame('Raport do wydruku', 'Pisma z portalu z sentencją, datą odbioru doręczenia i najbliższym posiedzeniem. Także w Markdown i JSON.', '<img src="/samples/raport.png" style="width:100%">') },
    { file: '4-os-czasu.jpg', html: frame('Oś czasu sprawy', 'Pisma, czynności, posiedzenia i doręczenia w jednym pliku z filtrami. Posiedzenia do kalendarza (.ics).', '<img src="/samples/os_czasu.png" style="width:100%">') },
    { file: 'kafel-440x280.jpg', html: tile('portalador', 'Raport dnia i akta spraw z Portalu Informacyjnego', 'El Portalador', 440, 280), w: 440, h: 280 },
    { file: 'baner-1400x560.jpg', html: tile('portalador', 'Raport dnia i akta spraw z Portalu Informacyjnego Sądów Powszechnych', 'El Portalador', 1400, 560), w: 1400, h: 560 },
  ],
};

const browser = await chromium.launch();
for (const [name, list] of Object.entries(jobs)) {
  const out = join(root, 'store', name);
  mkdirSync(out, { recursive: true });
  for (const j of list) {
    const page = await browser.newPage({ viewport: { width: j.w || 1280, height: j.h || 800 } });
    await page.addInitScript(stub(j.state || {}));
    page.on('pageerror', (e) => console.log(`[${name}/${j.file}] ${e.message}`));
    if (j.page) {
      await page.goto(base + j.page);
      await page.waitForTimeout(400);
      await page.evaluate(j.fill);
    } else {
      await page.goto(base + 'wieczystador/app.html');
      await page.setContent(j.html, { waitUntil: 'networkidle' });
    }
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(out, j.file), type: 'jpeg', quality: 92 });
    await page.screenshot({ path: join(out, j.file.replace('.jpg', '.png')), type: 'png', omitBackground: false });
    console.log(join(out, j.file));
    await page.close();
  }
}
await browser.close();
server.close();
