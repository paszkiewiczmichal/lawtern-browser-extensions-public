// Nazwy plików z pism portalu:
// - daty jako RR.MM.DD (sortują się chronologicznie), normalizowane w miejscu;
// - myślnik tylko bezpośrednio po dacie, poza tym słowa łączy "_";
// - polskie znaki na ASCII, rozszerzenie bez zmian;
// - opcjonalnie skróty typowych słów (postanowienie -> post, doręczone przez portal -> DPP);
// - przy kolizji kolejne pliki dostają (1), (2) przed rozszerzeniem.

const MONTHS = {
  stycznia: 1, lutego: 2, marca: 3, kwietnia: 4, maja: 5, czerwca: 6,
  lipca: 7, sierpnia: 8, września: 9, wrzesnia: 9, października: 10, pazdziernika: 10, listopada: 11, grudnia: 12,
};
const pad = (n) => String(n).padStart(2, '0');
const yy = (y, m, d) => `${String(y).slice(-2)}.${pad(m)}.${pad(d)}`;
const valid = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2099;

// Skróty (opcja „Skracaj nazwy plików”). Kolejność ma znaczenie: frazy wielowyrazowe przed pojedynczymi słowami.
// Słowa dopasowujemy rdzeniem, więc obejmują odmiany (postanowienie, postanowienia, postanowieniem…).
const L = '\\p{L}';
const word = (stem) => new RegExp(`(?<!${L})${stem}${L}*`, 'giu');
const ABBREVIATIONS = [
  [new RegExp(`(?<!${L})(?:doręcz(?:one|enie|ono|ony|ona)(?:\\s+nam)?|dor\\.|odebrane)\\s+przez\\s+portal(?!${L})`, 'giu'), 'DPP'],
  [new RegExp(`(?<!${L})pism${L}*\\s+procesow${L}*`, 'giu'), 'PP'],
  [new RegExp(`(?<!${L})zamówieni${L}*\\s+poniżej\\s+progu(?!${L})`, 'giu'), 'zam_poniz'],
  [/spółk[aię] z ograniczoną odpowiedzialnością|spółk[aię] z o\.\s*o\.|sp\.\s*z\s*o\.\s*o\.?/giu, 'sp_z_oo'],
  [/spółk[aię] akcyjn[aą]|(?<!\p{L})S\.\s?A\.?(?=\s|$|[,;)_])/gu, 'SA'],
  [/spółk[aię] komandytow[aą]|(?<!\p{L})sp\.\s?k\.?(?=\s|$|[,;)_])/giu, 'sp_k'],
  [/spółk[aię] jawn[aą]|(?<!\p{L})sp\.\s?j\.?(?=\s|$|[,;)_])/giu, 'sp_j'],
  [word('pełnomocnictw'), 'peln'],
  [word('załącznik'), 'zal'],
  [word('informacj'), 'inf'],
  [word('postanowieni'), 'post'],
  [word('odpowied[zź]'), 'odp'],
  [word('zawiadomieni'), 'zawiad'],
  [word('porozumieni'), 'poroz'],
  [word('potwierdzeni'), 'potw'],
  [word('wezwani'), 'wezw'],
  [word('oświadczeni'), 'osw'],
  [word('zarządzeni'), 'zarz'],
  [word('uzasadnieni'), 'uzas'],
  [word('protok[oó]ł'), 'prot'],
  [word('faktur'), 'fakt'],
  [word('sprawozdani'), 'spraw'],
  [word('wyjaśnieni'), 'wyjas'],
  [word('decyzj'), 'dec'],
  [word('wypowiedzeni'), 'wypow'],
  [word('korespondencj'), 'koresp'],
  [word('apelacj'), 'apel'],
  [word('wiadomoś'), 'wiad'],
  [word('weryfikacj'), 'weryf'],
  [word('punktualnoś'), 'punkt'],
  [word('asortymentow'), 'asort'],
  [word('formularz'), 'form'],
  [word('zamówieni'), 'zam'],
  [word('aktualizacj'), 'aktual'],
  [word('zaświadczeni'), 'zasw'],
  [word('wierzytelnoś'), 'wierzyt'],
  [word('uchwał'), 'uchw'],
  [word('doręczeni'), 'dorecz'],
  [new RegExp(`(?<!${L})wnios(?:ek|k${L}*)`, 'giu'), 'wnio'],
  [word('przystąpieni'), 'przyst'],
  [word('przyjęci'), 'przyj'],
  [word('odstąpieni'), 'odstap'],
  [/(^|[\s_])Bank(?=$|[\s_])/g, '$1'],
];

const ASCII = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z', Ą: 'A', Ć: 'C', Ę: 'E', Ł: 'L', Ń: 'N', Ó: 'O', Ś: 'S', Ź: 'Z', Ż: 'Z' };

function normalizeDates(s) {
  return s
    // 30 lipca 2026 (r.)
    .replace(/(\d{1,2})\s+([a-ząćęłńóśźż]+)\s+(\d{4})(?:\s*r\.)?/gi, (m, d, mon, y) => {
      const mm = MONTHS[mon.toLowerCase()];
      return mm && valid(+y, mm, +d) ? yy(y, mm, d) : m;
    })
    // 2026-07-30
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => (valid(+y, +mo, +d) ? yy(y, mo, d) : m))
    // 30.07.2026 / 30-07-2026
    .replace(/\b(\d{1,2})[.-](\d{1,2})[.-](\d{4})\b/g, (m, d, mo, y) => (valid(+y, +mo, +d) ? yy(y, mo, d) : m));
}

/** Bezpieczna nazwa pliku. `base` bez rozszerzenia, `ext` z kropką, `abbreviate` włącza skróty. */
export function fileSafeName(base, ext, { abbreviate = false } = {}) {
  let s = String(base);
  if (abbreviate) for (const [re, to] of ABBREVIATIONS) s = s.replace(re, to);
  s = normalizeDates(s);
  s = s.replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, (c) => ASCII[c]);
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); // pozostałe znaki diakrytyczne (np. ő)
  s = s.replace(/[^A-Za-z0-9._]+/g, '_'); // spacje, myślniki, ukośniki, nawiasy, cudzysłowy
  s = s.replace(/_+/g, '_').replace(/^_+|_+$/g, '').replace(/_\./g, '.');
  s = s.replace(/(\d{2}\.\d{2}\.\d{2})_/g, '$1-'); // myślnik tylko bezpośrednio po dacie
  return `${s.slice(0, 180)}${ext}`;
}

/** Rozwiązanie kolizji: pierwszy bez zmian, kolejne z (1), (2) przed rozszerzeniem. */
export function uniqueName(name, used) {
  if (!used.has(name)) { used.add(name); return name; }
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 1; ; i++) {
    const candidate = `${stem}(${i})${ext}`;
    if (!used.has(candidate)) { used.add(candidate); return candidate; }
  }
}
