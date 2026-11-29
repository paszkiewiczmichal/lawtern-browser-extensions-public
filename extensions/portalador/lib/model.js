// Składanie raportu: pisma -> sprawy -> punkty z treścią i nazwą pliku.
import { fileSafeName, uniqueName } from './naming.js';
import { documentTitle, documentDate, excerpt, addresseeFromName, addresseeFromDelivery, tidyName, cleanName } from './extract.js';

const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const pad = (n) => String(n).padStart(2, '0');

// Data w strefie Europe/Warsaw (portal podaje UTC: "2026-10-27T23:00:00Z" to 28.10).
export function warsawParts(date) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(date)).reduce((a, x) => ({ ...a, [x.type]: x.value }), {});
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute };
}

export const yymmdd = ({ year, month, day }) => `${String(year).slice(2)}.${pad(month)}.${pad(day)}`;
export const longDate = ({ year, month, day }) => `${day} ${MONTHS[month - 1]} ${year} r.`;
export const shortDateTime = (d) => { const p = warsawParts(d); return `${pad(p.day)}.${pad(p.month)}.${p.year}, ${pad(p.hour)}:${pad(p.minute)}`; };

// Nazwa pliku: "26.10.28-I_C_177_26_przez_portal_postanowienie_Kowalski.pdf"
// (ze skrótami: "26.10.28-I_C_177_26_DPP_post_Kowalski.pdf").
export function fileName(dateParts, signature, title, who, viaPortal, abbreviate = false) {
  const via = viaPortal ? (abbreviate ? ' doręczone przez portal' : ' przez portal') : '';
  return fileSafeName(`${yymmdd(dateParts)} ${signature}${via} ${title.toLowerCase()}${who ? ` ${who}` : ''}`, '.pdf', { abbreviate });
}

function partiesLine(parties) {
  // Strony bez pełnomocników, zgrupowane po roli: "powód: X; pozwany: Y, Z"
  const byRole = new Map();
  for (const p of parties || []) {
    if (p.parentId) continue;
    const role = (p.role || 'strona').toLowerCase();
    if (!byRole.has(role)) byRole.set(role, []);
    byRole.get(role).push(tidyName(p.name));
  }
  return [...byRole].map(([role, names]) => ({ role, names }));
}

/**
 * @param docs        rekordy z /v3/documents/delivery-info
 * @param deliveries  rekordy z /v3/deliveries (do adresata i informacji, czy doręczono nam)
 * @param lawsuits    Map lawsuitId -> {lawsuit, parties}
 * @param texts       Map documentId -> tekst PDF
 */
/**
 * To samo pismo wysłane do kilku stron: ta sama sprawa, data i nazwa (bez dopisku o adresacie).
 * Zostaje egzemplarz użytkownika (doręczony mu albo z jego nazwiskiem), a gdy go nie ma, pierwszy.
 * Zwraca {drop: Set documentId, others: Map documentId zachowanego -> etykiety pozostałych adresatów}.
 */
export function copyGroups(docs, deliveries, pending = new Set()) {
  const dlv = new Map(deliveries.map((x) => [x.id, x]));
  const ours = new Set(deliveries.filter((x) => x.isAddressee && x.addresseeName)
    .map((x) => tidyName(x.addresseeName).split(' ').slice(-1)[0].toLowerCase()));
  const groups = new Map();
  for (const d of docs) {
    if (pending.has(d.documentId)) continue;
    const base = cleanName(d.documentName).replace(/\.(pdf|docx?|rtf|odt|xml)$/i, '')
      .replace(/\s+-\s+[^-]+\(\s*[^)]+\s*\)\s*$/, '').toLowerCase();
    const k = `${d.courtName}|${d.signature}|${yymmdd(warsawParts(d.createDate))}|${base}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  }
  const drop = new Set();
  const others = new Map();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const info = g.map((d) => {
      const x = d.writingId ? dlv.get(d.writingId) : null;
      const adr = addresseeFromName(d.documentName) || (x?.addresseeName ? addresseeFromDelivery(x.addresseeName) : null);
      const mine = (!!x && x.isAddressee && x.direction === 'COURT_TO_USER') || (!!adr && ours.has(adr.short.toLowerCase()));
      return { d, mine, label: adr ? `${adr.name}${adr.role ? ` (${adr.role})` : ''}` : 'inny adresat' };
    });
    const keep = info.find((i) => i.mine) || info[0];
    for (const i of info) if (i !== keep) drop.add(i.d.documentId);
    others.set(keep.d.documentId, info.filter((i) => i !== keep).map((i) => i.label));
  }
  return { drop, others };
}

export function buildReport({ docs, deliveries, lawsuits, texts, since, until, pending = new Set(), copies = null, abbreviate = false }) {
  const deliveryById = new Map(deliveries.map((d) => [d.id, d]));
  const cases = new Map();
  const usedNames = new Set();

  const sorted = [...docs].sort((a, b) => a.publicationDate.localeCompare(b.publicationDate));
  for (const d of sorted) {
    if (copies?.drop.has(d.documentId)) continue;
    const key = `${d.courtName}|${d.signature}`;
    if (!cases.has(key)) {
      const info = lawsuits.get(d.lawsuitKey ?? d.lawsuitId) || {};
      cases.set(key, {
        signature: d.signature,
        court: info.lawsuit?.court || d.courtName,
        department: info.lawsuit?.department || '',
        parties: partiesLine(info.parties),
        appeal: d.ctx || null,
        sessions: (info.sessions || []).filter((x) => new Date(x.date) > new Date())
          .sort((a, b) => new Date(a.date) - new Date(b.date))
          .map((x) => ({ id: x.id, date: x.date, procedure: x.procedure || 'Posiedzenie', room: x.room || '' })),
        items: [],
      });
    }
    if (pending.has(d.documentId)) {
      // Doręczenie nieodebrane: tylko informacja, bez pobierania pliku i bez treści.
      cases.get(key).items.push({
        documentId: d.documentId, kind: 'nieodebrane', pending: true,
        title: documentTitle(d.documentName, '').title,
        docDate: longDate(warsawParts(d.createDate)), viaPortal: false, addressee: null,
        excerpt: '', file: null, published: d.publicationDate,
      });
      continue;
    }
    const text = texts.get(d.documentId) || '';
    const { kind, title } = documentTitle(d.documentName, text);
    const delivery = d.writingId ? deliveryById.get(d.writingId) : null;
    const viaPortal = !!(delivery && delivery.direction === 'COURT_TO_USER' && delivery.isAddressee);
    const receivedAt = viaPortal ? (delivery.deliveryDate || null) : null;
    const adr = kind === 'doręczenie'
      ? (addresseeFromName(d.documentName) || (delivery?.addresseeName ? addresseeFromDelivery(delivery.addresseeName) : null))
      : null;
    const addressee = adr ? `${adr.name}${adr.role ? ` (${adr.role})` : ''}` : null;
    // Pismo przewodnie doręczenia nosi datę wytworzenia; w treści jest data doręczanego orzeczenia.
    const dd = (kind !== 'doręczenie' && documentDate(text)) || warsawParts(d.createDate);
    const fileDate = warsawParts(d.createDate);

    const name = uniqueName(fileName(fileDate, d.signature, title, adr?.short, viaPortal, abbreviate), usedNames);

    cases.get(key).items.push({
      documentId: d.documentId,
      title, kind,
      docDate: longDate(dd),
      viaPortal,
      receivedAt,
      addressee,
      excerpt: excerpt(text, kind),
      copiesNote: copies?.others.has(d.documentId)
        ? `To samo pismo wysłano też do: ${copies.others.get(d.documentId).join(', ')}. Pobrano tylko ten egzemplarz.` : '',
      file: name,
      published: d.publicationDate,
    });
  }

  // W sprawie: najpierw orzeczenia i pisma sądu, potem doręczenia (nasze przed kopiami dla innych).
  const rank = (it) => (it.kind === 'doręczenie' ? 1 : 0);
  for (const c of cases.values()) {
    c.items.sort((a, b) => rank(a) - rank(b) || (b.viaPortal - a.viaPortal) || a.published.localeCompare(b.published));
  }
  const list = [...cases.values()].map((c) => ({ ...c, viaPortal: c.items.some((i) => i.viaPortal), pending: c.items.some((i) => i.pending) }));
  list.sort((a, b) => (b.pending - a.pending) || (b.viaPortal - a.viaPortal) || a.court.localeCompare(b.court, 'pl') || a.signature.localeCompare(b.signature, 'pl'));

  // Numeracja od 1 w każdej sprawie.
  for (const c of list) c.items.forEach((it, i) => { it.no = i + 1; });
  const count = list.reduce((n, c) => n + c.items.length, 0);

  const now = warsawParts(until);
  return {
    folder: `${yymmdd(now)}-portal`,
    runDate: now,
    since, until,
    cases: list,
    count,
    viaPortal: list.reduce((n, c) => n + c.items.filter((i) => i.viaPortal).length, 0),
    pending: list.reduce((n, c) => n + c.items.filter((i) => i.pending).length, 0),
  };
}
