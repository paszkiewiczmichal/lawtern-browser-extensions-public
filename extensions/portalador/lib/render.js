// Wyjście raportu dnia: treść maila (tekst i HTML do schowka), raport HTML i Markdown.
// Kolory i kroje z tokenów Lawtern (shared/lawtern.css). Kolor sygnałowy tylko jako status pisma.
import { longDate, shortDateTime } from './model.js';

export const T = {
  page: '#f5f9ff', card: '#ffffff', sunken: '#eaf2fb', line: 'rgba(0,22,47,.12)', lineSolid: '#dbe3ec',
  strong: '#00162f', body: '#12294c', muted: '#2b5680', faint: '#3b6789', link: '#1a3d63',
  error: '#a32c2c', warn: '#98501c', navy300: '#8ca5cc',
  // Pojedyncze cudzysłowy: wartości trafiają do atrybutu style="…".
  ui: "Archivo, 'Helvetica Neue', Helvetica, Arial, sans-serif",
  display: "Newsreader, Georgia, 'Times New Roman', serif",
};

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const plural = (n, one, few, many) => {
  if (n === 1) return one;
  const d = n % 10, t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
};
export const points = (s) => (/^1\. /.test(s) ? s.split(/ (?=\d+\. )/) : s ? [s] : []);

// Strony z raportu dnia ({role, names}) albo z akt sprawy ({role, list: [{name}]}).
const partyNames = (p) => p.names || (p.list || []).map((x) => x.name);
export const partiesText = (c) => (c.parties.length ? c.parties.map((p) => `${cap(p.role)}: ${partyNames(p).join(', ')}`).join('. ') : '');
export const courtText = (c) => `${c.court}${c.department ? `, ${c.department}` : ''}`;
export const sessionText = (x) => `${shortDateTime(x.date)}, ${x.procedure.toLowerCase()}${x.room ? `, sala ${x.room}` : ''}`;
export const PENDING = 'Doręczenie czeka na odbiór w portalu (przycisk Odbierz). Wtyczka go nie odebrała i nie pobrała pisma.';
export const portalText = (it) => `doręczone przez portal${it.receivedAt ? `, odebrane ${shortDateTime(it.receivedAt)}` : ''}`;
const metaText = (it) => [it.viaPortal ? portalText(it) : null, it.addressee ? `adresat: ${it.addressee}` : null].filter(Boolean).join(', ');

// ---------- Mail: zwykły tekst ----------
export function mailText(r) {
  if (!r.count) return `Od ${shortDateTime(r.since)} w portalu nie pojawiły się nowe pisma.`;
  const out = [`Odebrane z portalu i zapisane w folderze ${r.folder}:`, ''];
  for (const c of r.cases) {
    out.push(`${c.signature}, ${courtText(c)}`);
    if (c.parties.length) out.push(partiesText(c));
    if (c.sessions?.length) out.push(`Najbliższe posiedzenie: ${sessionText(c.sessions[0])}`);
    for (const it of c.items) {
      const meta = metaText(it);
      out.push(`${it.no}. ${it.title} z ${it.docDate}${meta ? ` (${meta})` : ''}`);
      if (it.pending) { out.push(`   ${PENDING}`); continue; }
      if (it.excerpt) points(it.excerpt).forEach((p) => out.push(`   ${p}`));
      if (it.copiesNote) out.push(`   ${it.copiesNote}`);
      out.push(`   Plik: ${it.file}`);
    }
    out.push('');
  }
  return out.join('\n').trim();
}

// ---------- Mail: HTML do wklejenia w Outlooku (style inline; Archivo, gdy jest w systemie) ----------
export function mailHtml(r) {
  if (!r.count) return `<p style="font-family:${T.ui}">${esc(mailText(r))}</p>`;
  const p = (style, html) => `<p style="margin:0;font-family:${T.ui};font-size:14px;line-height:1.55;color:${T.body};${style}">${html}</p>`;
  const cases = r.cases.map((c) => [
    p('margin-top:18px', `<b style="color:${T.strong}">${esc(c.signature)}</b> <span style="color:${T.muted}">${esc(courtText(c))}</span>`),
    c.parties.length ? p(`color:${T.muted}`, esc(partiesText(c))) : '',
    c.sessions?.length ? p(`color:${T.muted}`, `Najbliższe posiedzenie: ${esc(sessionText(c.sessions[0]))}`) : '',
    ...c.items.map((it) => {
      const head = `<b style="color:${T.strong}">${it.no}. ${esc(it.title)}</b> z ${esc(it.docDate)}`;
      if (it.pending) return p('margin-top:8px', `${head}<br><span style="color:${T.warn}">${esc(PENDING)}</span>`);
      const meta = metaText(it);
      const body = points(it.excerpt || '').map(esc).join('<br>');
      return p('margin-top:8px', [
        `${head}${meta ? ` <span style="color:${it.viaPortal ? T.error : T.muted}">(${esc(meta)})</span>` : ''}`,
        body,
        it.copiesNote ? `<span style="color:${T.muted}">${esc(it.copiesNote)}</span>` : '',
        `<span style="color:${T.muted};font-size:12.5px">Plik: ${esc(it.file)}</span>`,
      ].filter(Boolean).join('<br>'));
    }),
  ].join('')).join('');
  return `<div>${p('', `Odebrane z portalu i zapisane w folderze <b>${esc(r.folder)}</b>:`)}${cases}</div>`;
}

// ---------- Raport HTML zapisywany w folderze ----------
const dot = (color) => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${color};margin-right:8px;vertical-align:1px"></span>`;

function itemRow(it, last) {
  const line = last ? '' : `border-bottom:1px solid ${T.lineSolid};`;
  const head = `<div style="font-weight:600;color:${T.strong};line-height:1.4">${esc(it.title)}<span style="font-weight:400;color:${T.muted}"> z ${esc(it.docDate)}</span></div>`;
  const status = it.pending
    ? `<div style="margin-top:4px;color:${T.warn}">${dot(T.warn)}${esc(PENDING)}</div>`
    : it.viaPortal ? `<div style="margin-top:4px;color:${T.error}">${dot(T.error)}${esc(cap(portalText(it)))}</div>` : '';
  const adr = it.addressee ? `<div style="margin-top:4px;color:${T.muted};font-size:14px">Adresat: ${esc(it.addressee)}</div>` : '';
  const body = !it.pending && it.excerpt ? `<div style="margin-top:8px;line-height:1.7">${points(it.excerpt).map(esc).join('<br>')}</div>` : '';
  const copies = it.copiesNote ? `<div style="margin-top:6px;font-size:14px;color:${T.muted}">${esc(it.copiesNote)}</div>` : '';
  const file = it.file ? `<div style="margin-top:8px;font-size:13px;color:${T.muted}">Plik: <a href="${encodeURI(it.file)}" style="color:${T.link}">${esc(it.file)}</a></div>` : '';
  return `<tr>
    <td style="width:40px;padding:16px 0 16px 24px;vertical-align:top;color:${T.faint};${line}">${it.no}.</td>
    <td style="padding:16px 24px 16px 0;vertical-align:top;${line}">${head}${status}${adr}${body}${copies}${file}</td></tr>`;
}

const metric = (value, label, color = T.strong) => `<td style="background:${T.card};padding:16px 20px;vertical-align:top">
  <div style="font-size:13px;color:${T.muted}">${label}</div>
  <div style="font-family:${T.display};font-size:30px;font-weight:600;line-height:1.1;color:${color};margin-top:6px">${value}</div></td>`;

export function reportHtml(r, fontCss = '') {
  const cases = r.cases.map((c) => `
  <div style="background:${T.card};border:1px solid ${T.line};border-radius:8px;margin:0 0 16px;page-break-inside:avoid">
    <div style="padding:18px 24px 14px;border-bottom:1px solid ${T.lineSolid}">
      <div style="font-size:20px;font-weight:600;color:${T.strong}">${esc(c.signature)}</div>
      <div style="margin-top:2px;font-size:14px;color:${T.muted}">${esc(courtText(c))}</div>
      <div style="margin-top:10px;line-height:1.6">${c.parties.length
        ? c.parties.map((p) => `<span style="color:${T.muted}">${esc(cap(p.role))}:</span> ${esc(p.names.join(', '))}`).join('<br>')
        : `<span style="color:${T.muted}">Strony: brak danych w portalu</span>`}</div>
      ${c.sessions?.length ? `<div style="margin-top:8px;font-size:14px"><span style="color:${T.muted}">Najbliższe posiedzenie:</span> ${esc(sessionText(c.sessions[0]))}</div>` : ''}
    </div>
    <table style="border-collapse:collapse;width:100%">${c.items.map((it, i) => itemRow(it, i === c.items.length - 1)).join('')}</table>
  </div>`).join('');

  return `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(r.folder)}</title>
<style>${fontCss}@page{margin:14mm}@media print{body{background:#fff!important}}a{text-underline-offset:3px}a:focus-visible{outline:2px solid #4a7fa7;outline-offset:2px;border-radius:2px}</style></head>
<body style="margin:0;background:${T.page};font-family:${T.ui};font-size:15px;color:${T.body};-webkit-font-smoothing:antialiased;font-variant-numeric:lining-nums tabular-nums">
<div style="max-width:820px;margin:0 auto;padding:44px 24px 56px">
  <div style="margin-bottom:24px">
    <div style="font-size:14px;color:${T.muted}">Portal Informacyjny Sądów Powszechnych</div>
    <h1 style="margin:6px 0 0;font-family:${T.display};font-size:32px;line-height:1.15;font-weight:600;color:${T.strong}">Pisma z portalu, ${longDate(r.runDate)}</h1>
    <div style="margin-top:8px;color:${T.muted}">Opublikowane od ${shortDateTime(r.since)} do ${shortDateTime(r.until)}.</div>
  </div>
  <table style="border-collapse:separate;border-spacing:1px;width:100%;background:${T.lineSolid};border-radius:8px;margin-bottom:28px"><tr>
    ${metric(r.cases.length, `${plural(r.cases.length, 'Sprawa', 'Sprawy', 'Spraw')} z nowymi pismami`)}
    ${metric(r.count, `${plural(r.count, 'Pismo', 'Pisma', 'Pism')} w raporcie`)}
    ${metric(r.viaPortal, 'Doręczone przez portal', r.viaPortal ? T.error : T.strong)}
    ${r.pending ? metric(r.pending, 'Czekają na odbiór', T.warn) : ''}
  </tr></table>
  ${cases || `<div style="background:${T.card};border:1px solid ${T.line};border-radius:8px;padding:24px">W tym okresie nie pojawiły się nowe pisma.</div>`}
  <div style="margin-top:28px;font-size:13px;color:${T.muted}">Przygotowane wtyczką El Portalador (Lawtern) z danych Portalu Informacyjnego.</div>
</div></body></html>`;
}
