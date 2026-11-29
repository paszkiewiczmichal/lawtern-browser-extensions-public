// Akta sprawy: wyszukiwanie spraw i składanie osi czasu z danych portalu.
import { cleanName, tidyName, addresseeFromName, addresseeFromDelivery } from './extract.js';
import { fileSafeName, uniqueName } from './naming.js';
import { warsawParts, yymmdd } from './model.js';
import { APPEALS, appealName, mapLimit, PARALLEL } from './api.js';

const MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
const pad = (n) => String(n).padStart(2, '0');
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export const shortDate = (d) => { const p = warsawParts(d); return `${pad(p.day)}.${pad(p.month)}.${p.year}`; };
const timeOf = (d) => { const p = warsawParts(d); return `${pad(p.hour)}:${pad(p.minute)}`; };
const monthLabel = (d) => { const p = warsawParts(d); return `${MONTHS[p.month - 1]} ${p.year}`; };

// "I C 177 / 26" -> "I C 177/26". Wielkość liter zostaje, bo repertoria bywają mieszane (GNc, ACa).
export function normalizeSignature(s) {
  return String(s).trim().replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ');
}

export const parseSignatures = (text) => [...new Set(String(text).split(/[\n;,]+/).map((s) => s.trim()).filter(Boolean).map(normalizeSignature))];

/** Wyszukiwanie: po sygnaturach albo po nazwisku/nazwie strony. Zwraca listę spraw (unikalne id). */
export async function searchCases(api, mode, query, onProgress = () => {}) {
  const found = new Map();
  const hits = new Set();
  const sigs = mode === 'sygnatura' ? parseSignatures(query) : [];
  let done = 0;
  await mapLimit(APPEALS, PARALLEL, async ([ctx]) => {
    const a = api.forCtx(ctx);
    const add = (r) => found.set(`${ctx}:${r.id}`, { ...r, ctx });
    if (mode === 'sygnatura') {
      for (const sig of sigs) {
        let rows = await a.searchBySignature(sig);
        if (!rows.length && sig !== sig.toUpperCase()) rows = await a.searchBySignature(sig.toUpperCase());
        if (rows.length) hits.add(sig);
        rows.forEach(add);
      }
    } else {
      (await a.searchByParty(query.trim())).forEach(add);
    }
    onProgress(++done, APPEALS.length);
  });
  const notFound = sigs.filter((s) => !hits.has(s));
  const cases = [...found.entries()].map(([key, r]) => ({
    key,
    id: r.id,
    ctx: r.ctx,
    appeal: appealName(r.ctx),
    signature: r.signature,
    court: r.courtName,
    department: r.departmentName || '',
    subject: (r.subject || '').replace(/^SLPS\s+\S+\s+/i, ''),
    finished: !!r.finishDate,
    receiptDate: r.receiptDate,
    parties: (r.lawsuitParties || []).map((p) => ({ name: tidyName(p.name), type: p.type })),
  }));
  const order = (ctx) => APPEALS.findIndex(([c]) => c === ctx);
  cases.sort((a, b) => order(a.ctx) - order(b.ctx) || String(b.receiptDate || '').localeCompare(String(a.receiptDate || '')));
  return { cases, notFound };
}

const isReceived = (x) => !!x && (x.status === 'DELIVERED' || !!x.deliveryDate);

/** Pobiera dane jednej sprawy i składa oś czasu. */
export async function loadCase(rootApi, base, { from, oneCopy = false, abbreviate = false } = {}) {
  const api = rootApi.forCtx ? rootApi.forCtx(base.ctx || rootApi.ctx) : rootApi;
  const [lawsuit, parties, docs, procs, sessions, deliveries] = await Promise.all([
    api.lawsuit(base.id).catch(() => null),
    api.parties(base.id).catch(() => []),
    api.lawsuitDocuments(base.id),
    api.lawsuitProceedings(base.id).catch(() => []),
    api.lawsuitSessions(base.id).catch(() => []),
    api.lawsuitDeliveries(base.id).catch(() => []),
  ]);
  const deliveryById = new Map(deliveries.map((d) => [d.id, d]));
  const now = Date.now();
  const items = [];
  const used = new Set();
  const sigName = base.signature;

  // Kim jest użytkownik: nazwiska adresatów doręczeń skierowanych do niego (isAddressee).
  const ourSurnames = new Set(deliveries.filter((x) => x.isAddressee && x.addresseeName)
    .map((x) => tidyName(x.addresseeName).split(' ').slice(-1)[0].toLowerCase()));
  const isOurs = (adr) => !!adr && adr.short && ourSurnames.has(adr.short.toLowerCase());

  const docItems = [];
  for (const d of docs) {
    const dlv = d.writingId ? deliveryById.get(d.writingId) : null;
    const pending = !!dlv && !isReceived(dlv);
    const viaPortal = !!dlv && dlv.direction === 'COURT_TO_USER' && dlv.isAddressee && isReceived(dlv);
    // Adresat egzemplarza: z nazwy nadanej przez sąd ("… - Kowalski Jan ( Pozwany )"), a gdy jej brak, z doręczenia.
    const fromName = addresseeFromName(d.documentName);
    const adr = fromName || (dlv?.addresseeName ? addresseeFromDelivery(dlv.addresseeName) : null);
    const baseName = cleanName(d.documentName).replace(/\.(pdf|docx?|rtf|odt|xml)$/i, '').replace(/\s+-\s+[^-]+\(\s*[^)]+\s*\)\s*$/, '');
    const title = cap(baseName.replace(/\.(pdf|docx?|rtf|odt|xml)$/i, '').replace(/_/g, ' '));
    const date = d.createDate || d.publicationDate;
    const who = adr ? ` ${adr.short}` : '';
    const via = viaPortal && !/przez portal/i.test(title) ? (abbreviate ? ' doręczone przez portal' : ' przez portal') : '';
    const file = pending ? null : uniqueName(fileSafeName(
      `${yymmdd(warsawParts(date))} ${sigName}${via} ${title.toLowerCase()}${who}`, '.pdf', { abbreviate }), used);
    const receivedAt = viaPortal ? dlv.deliveryDate || null : null;
    const adrLabel = adr ? `${adr.name}${adr.role ? ` (${adr.role})` : ''}` : null;
    docItems.push({
      kind: pending ? 'wait' : 'doc', cat: 'doc', date, title,
      detail: [adrLabel ? `Adresat: ${adrLabel}.` : '',
        pending ? 'Pismo z doręczenia, które czeka na odbiór w portalu (przycisk Odbierz). Nie zostanie pobrane.'
          : viaPortal ? `Doręczone przez portal${receivedAt ? `, odebrane ${shortDate(receivedAt)}, ${timeOf(receivedAt)}` : ''}.` : ''].filter(Boolean).join(' '),
      documentId: d.documentId ?? d.id, file, viaPortal, receivedAt,
      addressee: adr ? adr.short.toLowerCase() : '-', adrLabel: adrLabel || 'Bez adresata', ours: isOurs(adr) || viaPortal,
      copyKey: `${yymmdd(warsawParts(date))}|${baseName.toLowerCase()}`,
      selected: !pending && (!from || new Date(date) >= from),
    });
  }
  // Ten sam dokument wysłany do kilku stron: przy opcji "jeden egzemplarz" zostaje kopia użytkownika (albo pierwsza).
  const groups = new Map();
  for (const it of docItems) { if (!groups.has(it.copyKey)) groups.set(it.copyKey, []); groups.get(it.copyKey).push(it); }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    for (const it of g) { it.copies = g.length; it.detail = `${it.detail} Jeden z ${g.length} egzemplarzy tego pisma.`.trim(); }
    if (!oneCopy) continue;
    const keep = g.find((x) => x.ours && x.file) || g.find((x) => x.file);
    for (const it of g) if (it !== keep) it.selected = false;
  }
  items.push(...docItems);

  for (const p of procs) {
    const who = [p.sender && `nadawca: ${tidyName(p.sender)}`, p.receiver && `odbiorca: ${tidyName(p.receiver)}`].filter(Boolean).join(', ');
    items.push({ kind: 'act', cat: 'act', date: p.date, title: cap(p.name || 'Czynność'), detail: [who, p.comment].filter(Boolean).join('. ') });
  }
  for (const s of sessions) {
    const future = new Date(s.date) > now;
    items.push({
      kind: 'ses', cat: 'ses', date: s.date, future, sessionId: s.id, procedure: cap(s.procedure || 'Posiedzenie'), room: s.room || '',
      title: `${cap(s.procedure || 'Posiedzenie')}, ${timeOf(s.date)}${s.room ? `, sala ${s.room}` : ''}`,
      detail: [future ? 'Zaplanowane.' : '', s.result ? `Wynik: ${s.result}` : '', s.judge ? `Skład: ${s.judge}` : ''].filter(Boolean).join(' '),
    });
  }
  for (const d of deliveries) {
    const waiting = d.isAddressee && d.direction === 'COURT_TO_USER' && !isReceived(d);
    items.push({
      kind: waiting ? 'wait' : 'dor', cat: 'dor', date: d.publicationDate,
      title: `Doręczenie do: ${tidyName(d.addresseeName || d.receiverName || 'adresat nieznany')}`,
      detail: waiting ? 'Czeka na odbiór w portalu (przycisk Odbierz). Narzędzie go nie odebrało.'
        : d.deliveryDate ? `Odebrane ${shortDate(d.deliveryDate)}.` : (d.status ? `Status: ${d.status}.` : ''),
    });
  }
  items.sort((a, b) => new Date(b.date) - new Date(a.date));
  for (const it of items) { it.dateText = shortDate(it.date); it.month = monthLabel(it.date); }

  const byRole = new Map();
  for (const p of parties || []) {
    if (p.parentId) continue;
    const role = (p.role || 'strona').toLowerCase();
    if (!byRole.has(role)) byRole.set(role, []);
    byRole.get(role).push({ name: tidyName(p.name), reps: (p.representatives || []).map((r) => `${tidyName(r.name)}${r.role ? ` (${r.role.toLowerCase()})` : ''}`) });
  }
  // Adresaci grupowani po nazwisku; etykieta z rolą, jeśli sąd ją podał.
  const adrMap = new Map();
  for (const it of docItems) {
    const a = adrMap.get(it.addressee) || { key: it.addressee, name: it.adrLabel, count: 0, ours: false };
    if (it.adrLabel.includes('(') && !a.name.includes('(')) a.name = it.adrLabel;
    a.count += 1; a.ours = a.ours || it.ours;
    adrMap.set(it.addressee, a);
  }
  const addressees = [...adrMap.values()]
    .sort((a, b) => (b.ours - a.ours) || (a.key === '-') - (b.key === '-') || b.count - a.count);
  const next = items.filter((i) => i.kind === 'ses' && i.future).sort((a, b) => new Date(a.date) - new Date(b.date))[0] || null;

  return {
    ...base,
    court: lawsuit?.court || base.court,
    department: lawsuit?.department || base.department,
    subject: (lawsuit?.subject || base.subject || '').replace(/^SLPS\s+\S+\s+/i, ''),
    value: lawsuit?.value ? new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(lawsuit.value)) : null,
    judge: lawsuit?.judge || null,
    receiptDate: lawsuit?.receiptDate || base.receiptDate,
    parties: [...byRole].map(([role, list]) => ({ role, list })),
    items,
    addressees,
    nextSession: next,
    counts: {
      doc: items.filter((i) => i.cat === 'doc').length,
      act: items.filter((i) => i.cat === 'act').length,
      ses: items.filter((i) => i.cat === 'ses').length,
      dor: items.filter((i) => i.cat === 'dor').length,
      wait: items.filter((i) => i.kind === 'wait').length,
    },
    folder: fileSafeName(sigName, ''),
  };
}
