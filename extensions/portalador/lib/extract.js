// Rozpoznanie pisma i wycięcie jego istoty z tekstu PDF. Same reguły tekstowe, bez AI.
// Pełna treść zawsze jest w załączonym PDF; wycinek ma tylko oszczędzić otwierania pliku.

const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

export const norm = (s) => String(s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

// "MJ-postanowienie (utworzono 28.10.2026)" -> "postanowienie"; "3 AGATA Doręczenie przez Portal" -> "Doręczenie przez Portal"
export function cleanName(name) {
  return norm(name)
    .replace(/\s*\(utworzono [\d.]+\)\s*$/i, '')
    .replace(/^\d+\s+[A-ZĄĆĘŁŃÓŚŹŻ]{2,}\s+/, '')
    .replace(/^[A-ZĄĆĘŁŃÓŚŹŻ]{1,3}[- ]+(?=[a-ząćęłńóśźż])/, '')
    .replace(/\s+czyste$/i, '')
    .trim();
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// "odpis postanowienia" -> "odpisu postanowienia" (dopełniacz po "Doręczenie")
const genitive = (s) => s.replace(/^odpis\b/i, 'odpisu').replace(/^wyrok\b/i, 'wyroku').replace(/^postanowienie\b/i, 'postanowienia')
  .replace(/^zarządzenie\b/i, 'zarządzenia').replace(/^nakaz\b/i, 'nakazu').replace(/^wezwanie\b/i, 'wezwania');

const KINDS = [
  ['nakaz zapłaty', /^nakaz zapłaty/i],
  ['postanowienie', /^postanowienie/i],
  ['zarządzenie', /^zarządzenie/i],
  ['wyrok', /^wyrok/i],
  ['protokół', /^protokół/i],
  ['wezwanie', /^wezwanie/i],
  ['zawiadomienie', /^zawiadomienie/i],
  ['uzasadnienie', /^uzasadnienie/i],
];

export function documentTitle(documentName, text) {
  const name = cleanName(documentName);
  const t = norm(text);
  // Pismo złożone przez kancelarię: portal dokleja "Metrykę pisma" z nadawcą.
  if (/^Metryka pisma\b/i.test(t) || /Nadawca pisma\b/i.test(t.slice(0, 600))) {
    return { kind: 'własne', title: cap(name.replace(/\.(pdf|docx?|rtf|odt)$/i, '').replace(/_/g, ' ')) };
  }
  // Pismo przewodnie doręczenia: tytuł bierzemy z treści, np. "doręcza odpis nakazu zapłaty".
  if (/^doręczenie/i.test(name) || /\bDORĘCZENIE\b/.test(t)) {
    const m = t.match(/doręcza\s+(?:Pan\w*\s+)?(odpis\w*\s+(?:nakazu zapłaty|[a-ząćęłńóśźż]+))/i)
      || name.match(/^doręczenie\s+(odpis\w*\s+\S+(?:\s+zapłaty)?|nakazu zapłaty)/i);
    if (m) return { kind: 'doręczenie', title: `Doręczenie ${genitive(m[1].toLowerCase())}` };
    return { kind: 'doręczenie', title: 'Doręczenie' };
  }
  for (const [kind, re] of KINDS) if (re.test(name)) return { kind, title: cap(kind) };
  return { kind: 'pismo', title: cap(name.replace(/\.(pdf|docx?|rtf|odt)$/i, '')) };
}

// Data pisma z treści ("Dnia 28 października 2026 r.", "Gdańsk, dnia 5 listopada 2026 r.").
export function documentDate(text) {
  const m = norm(text).match(/dnia\s+(\d{1,2})\s+([a-ząćęłńóśźż]+)\s+(\d{4})\s*r/i);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  if (month < 0) return null;
  return { day: +m[1], month: month + 1, year: +m[3] };
}

// Wycinek: od czasownika rozstrzygającego do końca zdania (zdań), z limitem długości.
const OPERATIVE = [
  /\b(postanawia\b.*)/i, /\b(orzeka\b.*)/i, /\b(zasądza\b.*)/i, /\b(nakazuje\b.*)/i,
  /\b(doręcza\b.*)/i, /\b(wzywa\b.*)/i, /\b(zawiadamia\b.*)/i,
];
const STOP = /\s(?:Przewodnicząc[ya]|Sędzia\b|SSR\b|SSO\b|SSA\b|[Rr]eferendarz\b|[Ss]tarszy referendarz|ref\. sądowy|Na zarządzenie|Z upoważnienia|[Pp]ouczenie|POUCZENIE|Kierownik [Ss]ekretariatu|st\. sekr\.|[Ss]ekretarz sądowy|Załącznik|Strona \d+ z \d+)/;

function cut(s, max = 520) {
  let out = s.split(STOP)[0].trim()
    // Formułka ze stronami powtarza nagłówek sprawy, więc ją pomijamy.
    .replace(/\s+w sprawie z (?:powództwa|wniosku)\b.*?(?=\.(?:\s|$)|$)/i, '');
  if (out.length > max) {
    const end = out.lastIndexOf('. ', max);
    out = end > 120 ? out.slice(0, end + 1) : `${out.slice(0, max).trim()}…`;
  }
  return out.replace(/\s+([.,;:])/g, '$1');
}

export function excerpt(text, kind) {
  const t = norm(text);
  if (!t || kind === 'własne') return '';
  if (kind === 'zarządzenie') {
    const m = t.match(/zarządzenie\s+(1\.\s.*)/i) || t.match(/zarządzenie\s+(.*)/i);
    if (m) return cut(m[1], 700);
  }
  for (const re of OPERATIVE) {
    const m = t.match(re);
    if (m) {
      const body = cut(m[1]);
      return `Sąd ${body.charAt(0).toLowerCase()}${body.slice(1)}`;
    }
  }
  // Brak czasownika rozstrzygającego: pierwsze zdania po nagłówku (sygnatury, adresy).
  const body = t.replace(/^.*?(?:sygn\.? akt\s+\S+\s+\S+\s+\S+)/i, '');
  return cut(body, 360);
}

// Skróty form prawnych i polskie cudzysłowy w nazwach stron.
export function tidyName(name) {
  return norm(name)
    .replace(/spółka z ograniczoną odpowiedzialnością/gi, 'sp. z o.o.')
    .replace(/spółka akcyjna/gi, 'S.A.')
    .replace(/spółka komandytowa/gi, 'sp.k.')
    .replace(/"([^"]+)"/g, '„$1”');
}

const isCompany = (n) => /sp\. z o\.o\.|S\.A\.|sp\.k\.|spółka|fundacja|stowarzyszenie|bank|gmina|skarb państwa/i.test(n);

// "doręczenie nakazu zapłaty nakaz. (referendarz) - Kowalski Jan ( Pozwany )"
//   -> { name: "Jan Kowalski", role: "pozwany", short: "Kowalski" }
// Portal podaje tu osoby w kolejności nazwisko, imię.
export function addresseeFromName(documentName) {
  const m = norm(documentName).replace(/\.(pdf|docx?|rtf|odt|xml)$/i, '').replace(/\s*\(utworzono [\d.]+\)\s*$/i, '').match(/ - (.+?) \( ?([^)]+?) ?\)$/);
  if (!m) return null;
  const raw = tidyName(m[1]);
  const role = m[2].toLowerCase();
  if (isCompany(raw)) return { name: raw, role, short: companyShort(raw) };
  const parts = raw.split(' ');
  return { name: [...parts.slice(1), parts[0]].join(' '), role, short: parts[0] };
}

// Adresat z doręczenia: "Jan Maria Kowalski" (imiona, nazwisko).
export function addresseeFromDelivery(name) {
  const raw = tidyName(name);
  return { name: raw, role: null, short: isCompany(raw) ? companyShort(raw) : raw.split(' ').slice(-1)[0] };
}

function companyShort(n) {
  return n.replace(/[„”]/g, '').split(/\s+(?:sp\. z o\.o\.|S\.A\.|sp\.k\.|spółka)(?=\s|$)/i)[0].replace(/\s+w\s+\S+$/, '').trim();
}
