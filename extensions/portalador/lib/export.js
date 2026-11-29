// Eksport raportu dnia i akt sprawy do JSON, Markdown i kalendarza ICS.
// JSON ma pole "format" z wersją; zmiana struktury = nowa wersja.
import { longDate, shortDateTime } from './model.js';
import { shortDate } from './akta.js';
import { appealName } from './api.js';
import { courtText, partiesText, points, PENDING, portalText, sessionText } from './render.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);
const json = (data) => new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
const md = (lines) => new Blob([lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'], { type: 'text/markdown' });
// Podkreślniki zostają: w nazwach plików są wewnątrz słów, więc Markdown ich nie interpretuje.
const mdEsc = (s) => String(s ?? '').replace(/([\\`*[\]#|<>])/g, '\\$1');

// ---------- Raport dnia ----------
export function reportJson(r) {
  return json({
    format: 'lawtern.portalador.raport/1',
    generatedAt: new Date().toISOString(),
    range: { from: iso(r.since), to: iso(r.until) },
    folder: r.folder,
    totals: { cases: r.cases.length, documents: r.count, viaPortal: r.viaPortal, pending: r.pending },
    cases: r.cases.map((c) => ({
      signature: c.signature,
      court: c.court,
      department: c.department || null,
      appeal: c.appeal ? appealName(c.appeal) : null,
      parties: c.parties.map((p) => ({ role: p.role, names: p.names })),
      upcomingSessions: (c.sessions || []).map((x) => ({ date: iso(x.date), procedure: x.procedure, room: x.room || null })),
      documents: c.items.map((it) => ({
        no: it.no,
        title: it.title,
        kind: it.kind,
        documentDate: it.docDate,
        publishedAt: iso(it.published),
        viaPortal: !!it.viaPortal,
        receivedAt: iso(it.receivedAt),
        pendingReceipt: !!it.pending,
        addressee: it.addressee || null,
        excerpt: it.excerpt || null,
        otherCopies: it.copiesNote || null,
        file: it.file || null,
      })),
    })),
  });
}

export function reportMd(r) {
  const o = [`# Pisma z portalu, ${longDate(r.runDate)}`, '', `Opublikowane od ${shortDateTime(r.since)} do ${shortDateTime(r.until)}. Folder: ${r.folder}.`];
  if (!r.count) o.push('', 'W tym okresie nie pojawiły się nowe pisma.');
  for (const c of r.cases) {
    o.push('', `## ${mdEsc(c.signature)}`, '', mdEsc(courtText(c)));
    if (c.parties.length) o.push('', mdEsc(partiesText(c)));
    if (c.sessions?.length) o.push('', `Najbliższe posiedzenie: ${mdEsc(sessionText(c.sessions[0]))}`);
    for (const it of c.items) {
      o.push('', `${it.no}. **${mdEsc(it.title)}** z ${mdEsc(it.docDate)}`);
      const sub = [];
      if (it.pending) sub.push(PENDING);
      if (it.viaPortal) sub.push(portalText(it).replace(/^./, (x) => x.toUpperCase()));
      if (it.addressee) sub.push(`Adresat: ${it.addressee}`);
      if (!it.pending && it.excerpt) sub.push(...points(it.excerpt));
      if (it.copiesNote) sub.push(it.copiesNote);
      for (const s of sub) o.push(`   ${mdEsc(s)}`);
      if (it.file) o.push(`   Plik: \`${it.file}\``);
    }
  }
  return md(o);
}

/** Zaplanowane posiedzenia ze spraw raportu albo akt: [{ uid, start, title, location, description }] */
export function sessionEvents(cases) {
  const out = [];
  for (const c of cases) {
    const list = c.sessions || c.items?.filter((i) => i.kind === 'ses' && i.future).map((i) => ({ id: i.sessionId, date: i.date, procedure: i.procedure, room: i.room })) || [];
    for (const x of list) {
      out.push({
        uid: `${c.appeal || c.ctx || 'portal'}-${x.id || `${c.signature}-${x.date}`}@portalador.lawtern.com`.replace(/\s+/g, '_'),
        start: x.date,
        title: `${c.signature} ${x.procedure.toLowerCase()}`,
        location: [courtText(c), x.room ? `sala ${x.room}` : ''].filter(Boolean).join(', '),
        description: [partiesText(c), 'Dane z Portalu Informacyjnego Sądów Powszechnych. Sprawdź termin w portalu przed posiedzeniem.'].filter(Boolean).join('\n'),
      });
    }
  }
  return out;
}

// ---------- Akta sprawy ----------
const CATEGORY = { doc: 'document', act: 'activity', ses: 'session', dor: 'delivery' };

export function caseJson(c, savedFiles = new Set()) {
  return json({
    format: 'lawtern.portalador.akta/1',
    generatedAt: new Date().toISOString(),
    signature: c.signature,
    court: c.court,
    department: c.department || null,
    appeal: c.appeal || null,
    subject: c.subject || null,
    value: c.value || null,
    judge: c.judge || null,
    receivedAt: iso(c.receiptDate),
    finished: !!c.finished,
    parties: c.parties.map((p) => ({ role: p.role, members: p.list.map((x) => ({ name: x.name, representatives: x.reps })) })),
    nextSession: c.nextSession ? { date: iso(c.nextSession.date), title: c.nextSession.title } : null,
    counts: c.counts,
    timeline: c.items.map((it) => ({
      date: iso(it.date),
      category: CATEGORY[it.cat] || it.cat,
      title: it.title,
      detail: it.detail || null,
      viaPortal: !!it.viaPortal,
      receivedAt: iso(it.receivedAt),
      pendingReceipt: it.kind === 'wait',
      upcoming: !!it.future,
      file: it.file && savedFiles.has(it.file) ? it.file : null,
    })),
  });
}

export function caseMd(c, savedFiles = new Set()) {
  const o = [`# ${mdEsc(c.signature)}`, '', mdEsc(`${c.court}${c.department ? `, ${c.department}` : ''}`)];
  const meta = [
    c.subject && `Przedmiot: ${c.subject}`,
    c.receiptDate && `Wpływ: ${shortDate(c.receiptDate)}`,
    c.value && `Wartość: ${c.value} zł`,
    c.judge && `Sędzia: ${c.judge}`,
    `Stan: ${c.finished ? 'zakończona' : 'w toku'}`,
    c.nextSession && `Najbliższe posiedzenie: ${c.nextSession.dateText}, ${c.nextSession.title}`,
  ].filter(Boolean);
  o.push('', ...meta.map((m) => `- ${mdEsc(m)}`));
  if (c.parties.length) {
    o.push('', '## Strony', '');
    for (const p of c.parties) {
      o.push(`- ${mdEsc(p.role.replace(/^./, (x) => x.toUpperCase()))}: ${p.list.map((x) => `${mdEsc(x.name)}${x.reps.length ? ` (pełn. ${mdEsc(x.reps.join('; '))})` : ''}`).join(', ')}`);
    }
  }
  o.push('', '## Oś czasu');
  let month = '';
  for (const it of c.items) {
    if (it.month !== month) { o.push('', `### ${it.month}`, ''); month = it.month; }
    const file = it.file && savedFiles.has(it.file) ? ` Plik: \`${it.file}\`` : '';
    o.push(`- ${it.dateText} · ${mdEsc(it.title)}${it.detail ? `. ${mdEsc(it.detail)}` : ''}${file}`);
  }
  if (!c.items.length) o.push('', 'Brak zdarzeń w portalu.');
  o.push('', `Stan z Portalu Informacyjnego na ${shortDate(new Date())}.`);
  return md(o);
}
