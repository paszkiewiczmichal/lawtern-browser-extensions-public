// Oś czasu sprawy jako samodzielny plik HTML (otwiera się bez portalu i bez internetu).
// Tokeny Lawtern; kolor sygnałowy tylko jako status (doręczenie przez portal, czeka na odbiór).
import { shortDate } from './akta.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// [etykieta, styl etykiety, kolor kropki]
export const KIND = {
  doc: ['Pismo', 'color:#2b5680', '#8ca5cc'],
  dpp: ['Doręczone przez portal', 'color:#a32c2c', '#a32c2c'],
  wait: ['Czeka na odbiór', 'color:#98501c', '#98501c'],
  ses: ['Posiedzenie', 'color:#12294c', '#12294c'],
  act: ['Czynność', 'color:#2b5680', '#d7e6f4'],
  dor: ['Doręczenie', 'color:#2b5680', '#b3cfe5'],
};
export const kindOf = (it) => (it.kind === 'doc' && it.viaPortal ? 'dpp' : it.kind);

export function partiesHtml(c) {
  if (!c.parties.length) return '<span class="muted">Strony: brak danych w portalu</span>';
  return c.parties.map((p) => `<div class="party"><span class="muted">${esc(cap(p.role))}:</span> ${
    p.list.map((x) => `<b>${esc(x.name)}</b>${x.reps.length ? `<span class="muted">, pełn. ${esc(x.reps.join('; '))}</span>` : ''}`).join('; ')}</div>`).join('');
}

export function caseTimelineHtml(c, { fontCss = '', generatedAt = new Date(), savedFiles = new Set() } = {}) {
  let month = '';
  const rows = c.items.map((it) => {
    const [tag, tagStyle, dot] = KIND[kindOf(it)];
    const head = it.month !== month ? `<div class="m" data-m>${esc(it.month)}</div>` : '';
    month = it.month;
    const file = it.file && savedFiles.has(it.file) ? `<div class="f"><a href="${encodeURI(it.file)}">${esc(it.file)}</a></div>` : '';
    return `${head}<div class="it" data-cat="${it.cat}">
      <div class="d">${esc(it.dateText)}</div>
      <div class="dot"><span style="background:${dot}"></span></div>
      <div><span class="tag" style="${tagStyle}">${tag}</span><div class="t">${esc(it.title)}</div>
      ${it.detail ? `<div class="x">${esc(it.detail)}</div>` : ''}${file}</div></div>`;
  }).join('');
  const chip = (cat, label, n) => `<button type="button" data-f="${cat}"${cat === 'all' ? ' class="on"' : ''}>${label} <span>${n}</span></button>`;

  return `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.signature)}, oś czasu</title>
<style>${fontCss}
body{margin:0;background:#f5f9ff;color:#12294c;font:400 15px/1.6 Archivo,"Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;font-variant-numeric:lining-nums tabular-nums}
.w{max-width:900px;margin:0 auto;padding:44px 24px 56px}
.muted{color:#2b5680}
.card{background:#fff;border:1px solid rgba(0,22,47,.12);border-radius:8px}
h1{margin:4px 0 0;font:600 32px/1.15 Newsreader,Georgia,serif;color:#00162f}
.meta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-top:18px}
.meta span{display:block;font-size:13px;color:#2b5680}
.meta b{font-weight:400;color:#00162f}
.party{margin-top:4px}.party b{font-weight:600;color:#00162f}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin:20px 0 12px}
.chips button{font:inherit;font-size:14px;padding:6px 12px;border:1px solid rgba(0,22,47,.5);border-radius:999px;background:#fff;color:#12294c;cursor:pointer}
.chips button.on{background:#12294c;border-color:#12294c;color:#fff}
.chips button span{opacity:.75}
.m{padding:18px 24px 4px;font-weight:600;font-size:14px;color:#2b5680}
.it{display:grid;grid-template-columns:96px 12px minmax(0,1fr);gap:0 16px;padding:12px 24px;border-top:1px solid #e6edf5}
.it .d{color:#2b5680;font-size:14px}
.dot span{display:block;width:8px;height:8px;border-radius:50%;margin-top:7px}
.tag{font-size:13px;font-weight:600}
.t{font-weight:600;color:#00162f}
.x{margin-top:4px;line-height:1.6}
.t,.x,.f{overflow-wrap:anywhere}
.f{margin-top:6px;font-size:14px}.f a{color:#1a3d63;text-underline-offset:3px}
.foot{font-size:13px;color:#2b5680;margin-top:16px}
a:focus-visible,.chips button:focus-visible{outline:2px solid #4a7fa7;outline-offset:2px}
@media (max-width:640px){.meta{grid-template-columns:1fr 1fr}.it{grid-template-columns:80px 10px minmax(0,1fr)}}
@media print{.chips{display:none}body{background:#fff}}
</style></head><body><div class="w">
<div class="muted">Oś czasu sprawy</div>
<div class="card" style="padding:24px;margin-top:8px">
  <div class="muted">${esc(c.court)}${c.department ? `, ${esc(c.department)}` : ''}</div>
  <h1>${esc(c.signature)}</h1>
  ${c.subject ? `<div style="margin-top:2px">${esc(c.subject)}</div>` : ''}
  <div class="meta">
    <div><span>Wpływ</span><b>${c.receiptDate ? shortDate(c.receiptDate) : '-'}</b></div>
    <div><span>Wartość</span><b>${c.value ? `${esc(c.value)} zł` : '-'}</b></div>
    <div><span>Sędzia</span><b>${esc(c.judge || '-')}</b></div>
    <div><span>Najbliższe posiedzenie</span><b>${c.nextSession ? `${esc(c.nextSession.dateText)}, ${esc(c.nextSession.title)}` : 'brak'}</b></div>
  </div>
  <div style="margin-top:16px;padding-top:12px;border-top:1px solid #e6edf5">${partiesHtml(c)}</div>
</div>
<div class="chips">${chip('all', 'Wszystko', c.items.length)}${chip('doc', 'Pisma', c.counts.doc)}${chip('act', 'Czynności', c.counts.act)}${chip('ses', 'Posiedzenia', c.counts.ses)}${chip('dor', 'Doręczenia', c.counts.dor)}</div>
<div class="card" style="padding:4px 0 8px">${rows || '<div class="it"><div></div><div></div><div class="muted">Brak zdarzeń w portalu.</div></div>'}</div>
<p class="foot">Stan z Portalu Informacyjnego na ${esc(shortDate(generatedAt))}. Przygotowane wtyczką El Portalador (Lawtern).</p>
</div>
<script>
document.querySelectorAll('.chips button').forEach(function(b){b.addEventListener('click',function(){
  var f=b.getAttribute('data-f');document.querySelectorAll('.chips button').forEach(function(x){x.classList.toggle('on',x===b)});
  document.querySelectorAll('.it').forEach(function(r){r.style.display=(f==='all'||r.getAttribute('data-cat')===f)?'':'none'});
  document.querySelectorAll('[data-m]').forEach(function(m){var n=m.nextElementSibling,vis=false;while(n&&!n.hasAttribute('data-m')){if(n.style.display!=='none')vis=true;n=n.nextElementSibling}m.style.display=vis?'':'none'});
})});
</script></body></html>`;
}

export { esc, cap };
