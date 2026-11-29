import * as pdfjs from './lib/pdf_min.mjs';
import { PortalApi, SessionError, APPEALS, mapLimit, PARALLEL } from './lib/api.js';
import { buildReport, copyGroups, warsawParts, yymmdd, shortDateTime } from './lib/model.js';
import { mailText, mailHtml, reportHtml } from './lib/render.js';
import { reportJson, reportMd, sessionEvents } from './lib/export.js';
import { joinItems } from './lib/pdftext.js';
import { readSession, portalKeeper } from './lib/session.js';
import { save, embeddedFontCss, lastDownloadId } from './lib/files.js';
import { initAkta } from './lib/akta_ui.js';

pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf_worker_min.mjs');

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
let session = null;

let akta = null;

async function refreshSession() {
  session = await readSession();
  akta?.sessionChanged(session);
  const el = $('session');
  el.className = `session ${session ? 'ok' : 'bad'}`;
  el.textContent = session ? 'Zalogowano w portalu' : 'Nie zalogowano w portalu. Zaloguj się w innej karcie i wróć tutaj.';
  $('openPortal').hidden = !!session;
  $('run').disabled = !session;
}

// ---------- Ustawienia plików (wspólne dla raportu i akt) ----------
const settings = { abbreviate: false, formats: ['md', 'json', 'ics'] };
async function initSettings() {
  const { skroty = false, formaty = settings.formats } = await chrome.storage.local.get(['skroty', 'formaty']);
  settings.abbreviate = skroty;
  settings.formats = formaty;
  $('setAbbr').checked = skroty;
  document.querySelectorAll('input[name=fmt]').forEach((i) => { i.checked = formaty.includes(i.value); });
  $('setAbbr').addEventListener('change', (e) => { settings.abbreviate = e.target.checked; chrome.storage.local.set({ skroty: e.target.checked }); });
  document.querySelectorAll('input[name=fmt]').forEach((i) => i.addEventListener('change', () => {
    settings.formats = [...document.querySelectorAll('input[name=fmt]:checked')].map((x) => x.value);
    chrome.storage.local.set({ formaty: settings.formats });
  }));
}

// ---------- Zakres: od ostatniego raportu ----------
function toLocalInput(d) {
  const p = warsawParts(d);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

function defaultSince() {
  // Bez poprzedniego raportu: poprzedni dzień roboczy, 8:00.
  const d = new Date();
  d.setDate(d.getDate() - 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
  d.setHours(8, 0, 0, 0);
  return d;
}

let untilTouched = false;

function updateFolder() {
  const until = untilTouched && $('until').value ? new Date($('until').value) : new Date();
  $('folder').textContent = Number.isNaN(+until) ? '' : `${yymmdd(warsawParts(until))}-portal`;
}

function refreshUntil() {
  if (!untilTouched) $('until').value = toLocalInput(new Date());
  updateFolder();
}

async function initRange() {
  const { lastUntil } = await chrome.storage.local.get('lastUntil');
  const since = lastUntil ? new Date(lastUntil) : defaultSince();
  $('since').value = toLocalInput(since);
  $('sinceHint').textContent = lastUntil ? `Od końca poprzedniego raportu: ${shortDateTime(lastUntil)}.` : 'Poprzedni dzień roboczy, 8:00.';
  $('until').addEventListener('input', () => { untilTouched = true; updateFolder(); });
  refreshUntil();
  setInterval(refreshUntil, 30000);
}

// ---------- Postęp ----------
function step(text) {
  const prev = $('steps').querySelector('li.active');
  if (prev) prev.className = 'done';
  const li = document.createElement('li');
  li.className = 'active';
  li.textContent = text;
  $('steps').appendChild(li);
  return (t) => { li.textContent = t; };
}
function finishSteps() {
  const prev = $('steps').querySelector('li.active');
  if (prev) prev.className = 'done';
}

// ---------- PDF -> tekst (pdf.js, lokalnie) ----------
async function pdfText(buffer) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 3); i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(joinItems(content.items));
  }
  await doc.destroy();
  return pages.join('\n');
}

// ---------- Główny przebieg ----------
async function run() {
  $('run').disabled = true;
  $('error').hidden = true;
  $('result').hidden = true;
  $('steps').innerHTML = '';
  $('progress').hidden = false;

  let keeper = null;
  try {
    await refreshSession();
    if (!session) throw new SessionError('Portal nie jest zalogowany. Zaloguj się w karcie portalu i kliknij „Przygotuj raport” jeszcze raz.');
    keeper = portalKeeper(session);
    const api = new PortalApi(session.token, session.ctx, keeper.onToken);
    const since = new Date($('since').value);
    const until = untilTouched && $('until').value ? new Date($('until').value) : new Date();
    if (Number.isNaN(+since)) throw new Error('Uzupełnij pole „Od”.');
    if (Number.isNaN(+until)) throw new Error('Uzupełnij pole „Do”.');
    if (since >= until) throw new Error('Data w polu „Od” musi być wcześniejsza niż data w polu „Do”.');
    if (until > new Date()) throw new Error('Data w polu „Do” nie może być późniejsza niż teraz.');

    // Wszystkie apelacje jedną sesją. Identyfikatory spraw i doręczeń są unikalne tylko w apelacji,
    // więc dostają przedrostek apelacji; do pobrania PDF służy oryginalny identyfikator pisma (rawId).
    let s = step(`Sprawdzam pisma i doręczenia we wszystkich apelacjach (0 z ${APPEALS.length})…`);
    const docs = [];
    const deliveries = [];
    const appealsWithDocs = [];
    let checked = 0;
    const perAppeal = await mapLimit(APPEALS, PARALLEL, async ([ctx, name]) => {
      const a = api.forCtx(ctx);
      const found = (await a.documentsSince(since)).filter((d) => new Date(d.publicationDate) <= until);
      const dlv = found.length ? await a.deliveriesSince(new Date(+since - 30 * 864e5)) : [];
      s(`Sprawdzam pisma i doręczenia we wszystkich apelacjach (${++checked} z ${APPEALS.length})…`);
      return { ctx, name, found, dlv };
    });
    for (const { ctx, name, found, dlv } of perAppeal) {
      if (!found.length) continue;
      appealsWithDocs.push(name);
      for (const d of found) docs.push({ ...d, ctx, rawId: d.documentId, documentId: `${ctx}:${d.documentId}`,
        lawsuitKey: `${ctx}:${d.lawsuitId}`, writingId: d.writingId ? `${ctx}:${d.writingId}` : null });
      for (const x of dlv) deliveries.push({ ...x, ctx, id: `${ctx}:${x.id}` });
    }
    s(`Nowe pisma w wybranym okresie: ${docs.length}${appealsWithDocs.length ? ` (apelacje: ${appealsWithDocs.join(', ')})` : ''}.`);
    if (!docs.length) {
      finishSteps();
      return showResult(buildReport({ docs: [], deliveries: [], lawsuits: new Map(), texts: new Map(), since, until }), [], until);
    }

    // Doręczenia czekające na odbiór. Odbiór wymaga kliknięcia "Odbierz" w portalu; wtyczka go nie wykonuje
    // i nie pobiera plików z nieodebranych doręczeń. Takie doręczenie zawsze trafia do raportu jako informacja.
    const deliveryById = new Map(deliveries.map((x) => [x.id, x]));
    const isReceived = (x) => !!x && (x.status === 'DELIVERED' || !!x.deliveryDate);
    const pending = new Set();
    for (const d of docs) {
      const dlv = d.writingId ? deliveryById.get(d.writingId) : null;
      if (dlv && !isReceived(dlv)) pending.add(d.documentId);
    }
    const waiting = deliveries.filter((x) => x.isAddressee && x.direction === 'COURT_TO_USER' && !isReceived(x)
      && new Date(x.publicationDate) >= since && new Date(x.publicationDate) <= until);
    for (const x of waiting) {
      if (docs.some((d) => d.writingId === x.id)) continue;
      const id = `doreczenie-${x.id}`;
      docs.push({ documentId: id, documentName: 'Doręczenie oczekujące na odbiór', courtName: x.court, signature: x.signature,
        ctx: x.ctx, lawsuitId: x.lawsuitId, lawsuitKey: `${x.ctx}:${x.lawsuitId}`, createDate: x.publicationDate, publicationDate: x.publicationDate, writingId: x.id });
      pending.add(id);
    }
    if (pending.size) s(`Czekające na odbiór: ${pending.size}.`);

    // To samo pismo do kilku stron: pobieramy jeden egzemplarz.
    const copies = $('rOneCopy').checked ? copyGroups(docs, deliveries, pending) : null;
    if (copies?.drop.size) s(`Pomijam kopie tego samego pisma wysłane do innych stron: ${copies.drop.size}.`);

    const ids = [...new Map(docs.filter((d) => d.lawsuitId).map((d) => [d.lawsuitKey, d])).values()];
    s = step(`Pobieram dane spraw, strony i posiedzenia (0 z ${ids.length})…`);
    const lawsuits = new Map();
    let loaded = 0;
    await mapLimit(ids, PARALLEL, async (d) => {
      const a = api.forCtx(d.ctx);
      const [lawsuit, parties, sessions] = await Promise.all([
        a.lawsuit(d.lawsuitId).catch(() => null),
        a.parties(d.lawsuitId).catch(() => []),
        a.lawsuitSessions(d.lawsuitId).catch(() => []),
      ]);
      lawsuits.set(d.lawsuitKey, { lawsuit, parties, sessions });
      s(`Pobieram dane spraw, strony i posiedzenia (${++loaded} z ${ids.length})…`);
    });
    s(`Dane spraw pobrane: ${ids.length}.`);

    const toGet = docs.filter((d) => !pending.has(d.documentId) && !copies?.drop.has(d.documentId));
    s = step(`Pobieram pisma (0 z ${toGet.length})…`);
    const pdfs = new Map();
    const texts = new Map();
    for (const [i, d] of toGet.entries()) {
      try {
        const buf = await api.forCtx(d.ctx).pdf(d.rawId);
        pdfs.set(d.documentId, buf);
        texts.set(d.documentId, await pdfText(buf.slice(0)).catch(() => ''));
      } catch (e) {
        if (e instanceof SessionError) throw e;
      }
      s(`Pobieram pisma (${i + 1} z ${toGet.length})…`);
    }
    s(`Pobrane pisma: ${pdfs.size} z ${toGet.length}.${pending.size ? ` Pominięte nieodebrane doręczenia: ${pending.size}.` : ''}`);

    const report = buildReport({ docs, deliveries, lawsuits, texts, since, until, pending, copies, abbreviate: settings.abbreviate });

    s = step('Zapisuję pliki w folderze…');
    const saved = [];
    for (const c of report.cases) for (const it of c.items) {
      if (it.pending) continue;
      const buf = pdfs.get(it.documentId);
      if (!buf) { saved.push({ name: it.file, ok: false, note: 'nie pobrano' }); continue; }
      try { await save(report.folder, it.file, new Blob([buf], { type: 'application/pdf' })); saved.push({ name: it.file, ok: true }); }
      catch (e) { saved.push({ name: it.file, ok: false, note: e.message }); }
    }
    const day = report.folder.replace(/-portal$/, '');
    const extra = [[`${day}-raport_portal.html`, new Blob([reportHtml(report, await embeddedFontCss().catch(() => ''))], { type: 'text/html' })]];
    if (settings.formats.includes('md')) extra.push([`${day}-raport_portal.md`, reportMd(report)]);
    if (settings.formats.includes('json')) extra.push([`${day}-raport_portal.json`, reportJson(report)]);
    const events = sessionEvents(report.cases);
    if (settings.formats.includes('ics') && events.length) extra.push([`${day}-posiedzenia.ics`, lwExport.ics(events, { name: 'Posiedzenia z portalu' })]);
    for (const [name, blob] of extra) {
      try { await save(report.folder, name, blob); saved.push({ name, ok: true }); } catch (e) { saved.push({ name, ok: false, note: e.message }); }
    }
    s(`Gotowe. Zapisane pliki: ${saved.filter((f) => f.ok).length}, folder ${report.folder}.`);
    finishSteps();

    showResult(report, saved, until);
  } catch (e) {
    finishSteps();
    $('errorText').textContent = e.message;
    $('error').hidden = false;
    if (e instanceof SessionError) await refreshSession();
  } finally {
    if (keeper) await keeper.finish();
    $('run').disabled = !session;
  }
}

async function showResult(report, saved, until) {
  await chrome.storage.local.set({ lastUntil: until.toISOString() });
  $('sinceHint').textContent = `Od końca poprzedniego raportu: ${shortDateTime(until)}.`;
  $('mCases').textContent = report.cases.length;
  $('mDocs').textContent = report.count;
  $('mPortal').textContent = report.viaPortal;
  $('mPortal').classList.toggle('alert', report.viaPortal > 0);
  $('mail').innerHTML = mailHtml(report);
  $('files').innerHTML = '';
  for (const f of saved) {
    const li = document.createElement('li');
    li.innerHTML = `<span></span><span class="state${f.ok ? '' : ' fail'}"></span>`;
    li.firstChild.textContent = f.name;
    li.lastChild.textContent = f.ok ? 'zapisano' : `nie zapisano: ${f.note}`;
    $('files').appendChild(li);
  }
  $('copy').onclick = async () => {
    await navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([mailHtml(report)], { type: 'text/html' }),
      'text/plain': new Blob([mailText(report)], { type: 'text/plain' }),
    })]);
    $('copy').textContent = 'Skopiowano';
    setTimeout(() => { $('copy').textContent = 'Kopiuj treść maila'; }, 2000);
  };
  $('showFolder').onclick = () => (lastDownloadId() ? chrome.downloads.show(lastDownloadId()) : chrome.downloads.showDefaultFolder());
  $('result').hidden = false;
}

$('run').addEventListener('click', run);

// Zakładki: Raport dnia | Akta sprawy (ostatnio wybrana zostaje zapamiętana).
akta = initAkta({ getSession: () => session, refreshSession, settings });
function openTab(name) {
  $('viewRaport').hidden = name !== 'raport';
  $('viewAkta').hidden = name !== 'akta';
  $('tabRaport').classList.toggle('on', name === 'raport');
  $('tabAkta').classList.toggle('on', name === 'akta');
  $('tabRaport').toggleAttribute('aria-current', name === 'raport');
  $('tabAkta').toggleAttribute('aria-current', name === 'akta');
  chrome.storage.local.set({ tab: name });
}
$('tabRaport').addEventListener('click', () => openTab('raport'));
$('tabAkta').addEventListener('click', () => openTab('akta'));
openTab((await chrome.storage.local.get('tab')).tab || 'raport');

// Tryb PUE ZUS (easter egg): zmienia tylko wygląd strony.
const { pue } = await chrome.storage.local.get('pue');
$('pueMode').checked = !!pue;
document.body.classList.toggle('pue', !!pue);
$('pueMode').addEventListener('change', async (e) => {
  document.body.classList.toggle('pue', e.target.checked);
  await chrome.storage.local.set({ pue: e.target.checked });
});
window.addEventListener('focus', refreshSession);
await initSettings();
await initRange();
await refreshSession();
