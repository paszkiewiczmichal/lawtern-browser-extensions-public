// Zakładka "Akta sprawy": wyszukiwanie spraw, oś czasu i zapis dokumentów do folderu.
import { PortalApi, SessionError } from './api.js';
import { portalKeeper } from './session.js';
import { save, embeddedFontCss, lastDownloadId } from './files.js';
import { searchCases, loadCase, shortDate } from './akta.js';
import { caseTimelineHtml, KIND, kindOf, esc, cap } from './akta_render.js';
import { warsawParts, yymmdd } from './model.js';
import { caseJson, caseMd, sessionEvents } from './export.js';

const $ = (id) => document.getElementById(id);
const plural = (n, one, few, many) => {
  if (n === 1) return one;
  const d = n % 10, t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
};
const dayFolder = () => `${yymmdd(warsawParts(new Date()))}-akta`;

export function initAkta({ getSession, refreshSession, settings }) {
  const st = { results: [], picked: new Set(), loaded: [], current: 0, filter: 'all' };
  const mode = () => document.querySelector('input[name=aktaMode]:checked').value;

  // ---------- Sesja i podstawowe kontrolki ----------
  function sessionChanged(s) {
    const el = $('aktaSession');
    el.className = `session ${s ? 'ok' : 'bad'}`;
    el.textContent = s ? 'Zalogowano w portalu' : 'Nie zalogowano w portalu. Zaloguj się w innej karcie i wróć tutaj.';
    $('aktaSearch').disabled = !s;
  }
  $('aktaFolder').textContent = dayFolder();

  document.querySelectorAll('input[name=aktaMode]').forEach((r) => r.addEventListener('change', () => {
    document.querySelectorAll('.seg label').forEach((l) => l.classList.toggle('seg-on', l.querySelector('input').checked));
    $('modeSig').hidden = mode() !== 'sygnatura';
    $('modeName').hidden = mode() === 'sygnatura';
  }));

  function show(...ids) {
    for (const id of ['aktaResults', 'aktaProgress', 'aktaCase', 'aktaDone', 'aktaError']) $(id).hidden = !ids.includes(id);
  }
  function fail(e) {
    $('aktaErrorText').textContent = e.message;
    $('aktaError').hidden = false;
    $('aktaProgress').hidden = true;
    if (e instanceof SessionError) refreshSession();
  }
  function step(text) {
    const prev = $('aktaSteps').querySelector('li.active');
    if (prev) prev.className = 'done';
    const li = document.createElement('li');
    li.className = 'active';
    li.textContent = text;
    $('aktaSteps').appendChild(li);
    return (t) => { li.textContent = t; };
  }
  const finishSteps = () => { const a = $('aktaSteps').querySelector('li.active'); if (a) a.className = 'done'; };

  async function withApi(fn) {
    await refreshSession();
    const s = getSession();
    if (!s) throw new SessionError('Portal nie jest zalogowany. Zaloguj się w karcie portalu i spróbuj jeszcze raz.');
    const keeper = portalKeeper(s);
    try { return await fn(new PortalApi(s.token, s.ctx, keeper.onToken)); } finally { await keeper.finish(); }
  }

  // ---------- Wyszukiwanie ----------
  $('aktaSearch').addEventListener('click', async () => {
    const query = mode() === 'sygnatura' ? $('aktaSig').value : $('aktaName').value;
    if (!query.trim()) return fail(new Error(mode() === 'sygnatura' ? 'Wpisz co najmniej jedną sygnaturę.' : 'Wpisz nazwisko albo nazwę strony.'));
    if (mode() === 'nazwisko' && query.trim().length < 3) return fail(new Error('Wpisz co najmniej 3 litery nazwiska albo nazwy.'));
    $('aktaSearch').disabled = true;
    show();
    try {
      $('aktaSearch').textContent = 'Szukam…';
      const { cases, notFound } = await withApi((api) => searchCases(api, mode(), query, (done, all) => { $('aktaSearch').textContent = `Szukam (${done} z ${all} apelacji)…`; }));
      st.results = cases;
      st.picked = new Set(mode() === 'sygnatura' ? cases.map((c) => c.key) : []);
      renderResults(notFound);
      show('aktaResults');
    } catch (e) { fail(e); } finally { $('aktaSearch').disabled = !getSession(); $('aktaSearch').textContent = 'Wyszukaj sprawy'; }
  });

  function renderResults(notFound) {
    const n = st.results.length;
    $('aktaFound').textContent = n ? `Znaleziono ${n} ${plural(n, 'sprawę', 'sprawy', 'spraw')}.` : 'Nie znaleziono spraw.';
    $('aktaNotFound').textContent = notFound.length ? `Brak w portalu: ${notFound.join(', ')}. Sprawdź pisownię sygnatury i dostęp do sprawy w portalu.` : '';
    $('aktaRows').innerHTML = st.results.map((c) => `
      <tr data-id="${esc(c.key)}" class="${st.picked.has(c.key) ? 'picked' : ''}">
        <td><input type="checkbox" ${st.picked.has(c.key) ? 'checked' : ''} aria-label="${esc(c.signature)}"></td>
        <td><div class="sig">${esc(c.signature)}</div><div class="small">${esc(c.court)}${c.department ? `, ${esc(c.department)}` : ''}</div><div class="small">Apelacja ${esc(c.appeal)}</div></td>
        <td>${c.parties.map((p) => `${esc(p.name)}${p.type ? ` <span class="small">(${esc(String(p.type).toLowerCase())})</span>` : ''}`).join('<br>') || '<span class="small">brak danych</span>'}</td>
        <td>${esc(c.subject)}</td>
        <td><span class="badge">${c.finished ? 'zakończona' : 'w toku'}</span></td>
      </tr>`).join('');
    $('aktaRows').querySelectorAll('tr').forEach((tr) => tr.querySelector('input').addEventListener('change', (e) => {
      const id = tr.dataset.id;
      if (e.target.checked) st.picked.add(id); else st.picked.delete(id);
      tr.classList.toggle('picked', e.target.checked);
      updatePicked();
    }));
    updatePicked();
  }
  function updatePicked() {
    const n = st.picked.size;
    $('aktaPicked').innerHTML = n ? `Zaznaczone: <b>${n} ${plural(n, 'sprawa', 'sprawy', 'spraw')}</b>` : 'Zaznacz sprawy, których akta chcesz pobrać.';
    $('aktaLoad').disabled = !n;
    $('aktaAll').checked = n > 0 && n === st.results.length;
  }
  $('aktaAll').addEventListener('change', (e) => {
    st.picked = new Set(e.target.checked ? st.results.map((c) => c.key) : []);
    renderResults([]);
  });

  // ---------- Wczytanie akt ----------
  $('aktaLoad').addEventListener('click', async () => {
    const from = $('optFrom').checked && $('fromDate').value ? new Date(`${$('fromDate').value}T00:00:00`) : null;
    const withPdf = $('optPdf').checked;
    const oneCopy = $('optOneCopy').checked;
    $('aktaSteps').innerHTML = '';
    show('aktaProgress');
    try {
      st.loaded = await withApi(async (api) => {
        const out = [];
        for (const base of st.results.filter((c) => st.picked.has(c.key))) {
          const s = step(`${base.signature}: pobieram oś czasu i listę dokumentów…`);
          const c = await loadCase(api, base, { from, oneCopy, abbreviate: settings.abbreviate });
          if (!withPdf) c.items.forEach((i) => { i.selected = false; });
          s(`${base.signature}: ${c.counts.doc} ${plural(c.counts.doc, 'pismo', 'pisma', 'pism')}, ${c.counts.act} ${plural(c.counts.act, 'czynność', 'czynności', 'czynności')}, ${c.counts.ses} ${plural(c.counts.ses, 'posiedzenie', 'posiedzenia', 'posiedzeń')}, ${c.counts.dor} ${plural(c.counts.dor, 'doręczenie', 'doręczenia', 'doręczeń')}.`);
          out.push(c);
        }
        return out;
      });
      finishSteps();
      st.current = 0;
      st.filter = 'all';
      renderCase();
      show('aktaProgress', 'aktaCase');
    } catch (e) { fail(e); }
  });

  // ---------- Widok sprawy ----------
  function renderCase() {
    const c = st.loaded[st.current];
    $('casePills').innerHTML = st.loaded.length > 1
      ? st.loaded.map((x, i) => `<button type="button" data-i="${i}" class="${i === st.current ? 'on' : ''}">${esc(x.signature)}</button>`).join('') : '';
    $('casePills').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { st.current = Number(b.dataset.i); st.filter = 'all'; renderCase(); }));

    $('caseHead').innerHTML = `
      <div class="muted">${esc(c.court)}${c.department ? `, ${esc(c.department)}` : ''}</div>
      <div class="case-title"><span class="h2">${esc(c.signature)}</span><span class="muted">${esc(c.subject)}</span></div>
      <div class="meta4">
        <div><div class="label">Wpływ</div>${c.receiptDate ? shortDate(c.receiptDate) : '-'}</div>
        <div><div class="label">Wartość</div>${c.value ? `${esc(c.value)} zł` : '-'}</div>
        <div><div class="label">Sędzia</div>${esc(c.judge || '-')}</div>
        <div><div class="label">Stan</div>${c.finished ? 'zakończona' : 'w toku'}</div>
      </div>
      <div class="target">${c.parties.length ? c.parties.map((p) => `<div><span class="muted">${esc(cap(p.role))}:</span> ${p.list.map((x) => `<b>${esc(x.name)}</b>${x.reps.length ? ` <span class="small">pełn. ${esc(x.reps.join('; '))}</span>` : ''}`).join(', ')}</div>`).join('') : 'Strony: brak danych w portalu.'}</div>`;

    $('caseMetrics').innerHTML = [
      ['Pisma', c.counts.doc, 'w aktach w portalu', ''],
      ['Czynności', c.counts.act, 'od wpływu sprawy', ''],
      ['Posiedzenia', c.counts.ses, c.nextSession ? `najbliższe ${c.nextSession.dateText}` : 'brak zaplanowanych', ''],
      ['Doręczenia', c.counts.dor, c.counts.wait ? `${c.counts.wait} czeka na odbiór` : 'wszystkie odebrane', c.counts.wait ? 'alert' : ''],
    ].map(([l, n, sub, cls]) => `<div><div class="label">${l}</div><div class="metric ${cls}">${n}</div><div class="small">${esc(sub)}</div></div>`).join('');

    $('caseNext').hidden = !c.nextSession;
    if (c.nextSession) $('caseNext').innerHTML = `<div>Najbliższe posiedzenie: <b>${esc(c.nextSession.dateText)}</b>, ${esc(c.nextSession.title)}</div>`;

    // Adresaci pism: odznaczenie adresata odznacza do pobrania wszystkie jego pisma.
    const docs = c.items.filter((i) => i.cat === 'doc' && i.file);
    $('caseAdr').hidden = !c.addressees.length;
    $('caseAdr').innerHTML = `<div class="label">Pisma dla</div><div class="adr">${c.addressees.map((a, k) => {
      const mine = docs.filter((i) => i.addressee === a.key);
      const on = mine.some((i) => i.selected);
      return `<label><input type="checkbox" data-a="${k}" ${on ? 'checked' : ''} ${mine.length ? '' : 'disabled'}> ${esc(a.name)}${a.ours ? ' <span class="small">(Ty)</span>' : ''} <span class="small">${a.count}</span></label>`;
    }).join('')}</div><div class="hint">Przy piśmie wysłanym do kilku stron oś czasu pokazuje, ile było egzemplarzy.</div>`;
    $('caseAdr').querySelectorAll('input[data-a]').forEach((cb) => cb.addEventListener('change', () => {
      const key = c.addressees[Number(cb.dataset.a)].key;
      docs.filter((i) => i.addressee === key).forEach((i) => { i.selected = cb.checked; });
      renderCase();
    }));

    const cats = [['all', 'Wszystko', c.items.length], ['doc', 'Pisma', c.counts.doc], ['act', 'Czynności', c.counts.act], ['ses', 'Posiedzenia', c.counts.ses], ['dor', 'Doręczenia', c.counts.dor]];
    $('caseChips').innerHTML = cats.map(([id, l, n]) => `<button type="button" data-f="${id}" class="${st.filter === id ? 'on' : ''}" aria-pressed="${st.filter === id}">${l} <span style="opacity:.75">${n}</span></button>`).join('');
    $('caseChips').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { st.filter = b.dataset.f; renderCase(); }));

    let month = '';
    const shown = c.items.map((it, idx) => ({ it, idx })).filter(({ it }) => st.filter === 'all' || it.cat === st.filter);
    $('caseTimeline').innerHTML = shown.map(({ it, idx }) => {
      const [tag, tagStyle, dot] = KIND[kindOf(it)];
      const head = it.month !== month ? `<div class="m">${esc(it.month)}</div>` : '';
      month = it.month;
      const file = it.file ? `<label class="f"><input type="checkbox" data-idx="${idx}" ${it.selected ? 'checked' : ''}> ${esc(it.file)}</label>` : '';
      return `${head}<div class="it"><div class="d">${esc(it.dateText)}</div><div class="dot"><span style="background:${dot}"></span></div>
        <div><span class="tag" style="${tagStyle}">${tag}</span><div class="t">${esc(it.title)}</div>${it.detail ? `<div class="x">${esc(it.detail)}</div>` : ''}${file}</div></div>`;
    }).join('') || '<div class="it"><div></div><div></div><div class="muted">Brak zdarzeń w tym filtrze.</div></div>';
    $('caseTimeline').querySelectorAll('input[data-idx]').forEach((cb) => cb.addEventListener('change', () => {
      c.items[Number(cb.dataset.idx)].selected = cb.checked;
      updateSaveInfo();
    }));
    updateSaveInfo();
  }

  function updateSaveInfo() {
    const n = st.loaded.reduce((a, c) => a + c.items.filter((i) => i.file && i.selected).length, 0);
    const k = st.loaded.length;
    $('saveInfo').innerHTML = `Do pobrania: <b>${n} ${plural(n, 'pismo', 'pisma', 'pism')}</b> i <b>${k === 1 ? 'oś czasu' : `${k} osie czasu`}</b> · folder <b>${esc(dayFolder())}</b>`;
    const c = st.loaded[st.current];
    const anyOn = c.items.some((i) => i.file && i.selected);
    $('toggleAll').textContent = anyOn ? 'Odznacz wszystko' : 'Zaznacz wszystko';
  }
  $('toggleAll').addEventListener('click', () => {
    const c = st.loaded[st.current];
    const anyOn = c.items.some((i) => i.file && i.selected);
    c.items.forEach((i) => { if (i.file) i.selected = !anyOn; });
    renderCase();
  });

  // ---------- Zapis ----------
  $('aktaSave').addEventListener('click', async () => {
    $('aktaSave').disabled = true;
    $('aktaSteps').innerHTML = '';
    show('aktaProgress');
    const root = dayFolder();
    const tree = [];
    try {
      const fontCss = await embeddedFontCss().catch(() => '');
      await withApi(async (api) => {
        for (const c of st.loaded) {
          const folder = `${root}/${c.folder}`;
          const todo = c.items.filter((i) => i.file && i.selected);
          const saved = new Set();
          const s = step(`${c.signature}: zapisuję pisma (0 z ${todo.length})…`);
          for (const [i, it] of todo.entries()) {
            try {
              const buf = await api.forCtx(c.ctx || api.ctx).pdf(it.documentId);
              await save(folder, it.file, new Blob([buf], { type: 'application/pdf' }));
              saved.add(it.file);
            } catch (e) { if (e instanceof SessionError) throw e; }
            s(`${c.signature}: zapisuję pisma (${i + 1} z ${todo.length})…`);
          }
          const stem = `${yymmdd(warsawParts(new Date()))}-${c.folder}`;
          const extra = [[`${stem}_os_czasu.html`, new Blob([caseTimelineHtml(c, { fontCss, savedFiles: saved })], { type: 'text/html' })]];
          if (settings.formats.includes('md')) extra.push([`${stem}_akta.md`, caseMd(c, saved)]);
          if (settings.formats.includes('json')) extra.push([`${stem}_akta.json`, caseJson(c, saved)]);
          const events = sessionEvents([c]);
          if (settings.formats.includes('ics') && events.length) extra.push([`${stem}_posiedzenia.ics`, lwExport.ics(events, { name: c.signature })]);
          for (const [name, blob] of extra) await save(folder, name, blob);
          s(`${c.signature}: zapisane pisma ${saved.size} z ${todo.length} i oś czasu.${c.counts.wait ? ` Pominięte nieodebrane doręczenia: ${c.counts.wait}.` : ''}`);
          tree.push({ folder: c.folder, files: [...extra.map(([n]) => n), ...saved], missing: todo.length - saved.size });
        }
      });
      finishSteps();
      $('aktaTree').innerHTML = `<div><b>${esc(root)}</b></div>` + tree.map((t) => `<div class="s">${esc(t.folder)}</div>${t.files.slice(0, 6).map((f) => `<div class="f">${esc(f)}</div>`).join('')}${t.files.length > 6 ? `<div class="f small">i ${t.files.length - 6} kolejnych plików</div>` : ''}${t.missing ? `<div class="f fail">Nie udało się pobrać: ${t.missing}</div>` : ''}`).join('');
      show('aktaProgress', 'aktaDone');
    } catch (e) { fail(e); } finally { $('aktaSave').disabled = false; }
  });

  $('aktaShow').addEventListener('click', () => (lastDownloadId() ? chrome.downloads.show(lastDownloadId()) : chrome.downloads.showDefaultFolder()));
  $('aktaBack').addEventListener('click', () => show('aktaCase'));
  $('aktaNew').addEventListener('click', () => { show(); window.scrollTo(0, 0); });

  return { sessionChanged };
}
