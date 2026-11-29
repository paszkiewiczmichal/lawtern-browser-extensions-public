// Dostęp do API Portalu Informacyjnego. Sprawdzone na żywym portalu 06.11.2026.
//
//   GET /{ctx}/api/v3/documents/delivery-info?page&size&sort=publicationDate,desc
//       -> [{documentId, documentName, courtName, fileName, signature, lawsuitId,
//            createDate, publicationDate, writingId, ...}]   (pisma; każde raz)
//   GET /{ctx}/api/v3/deliveries?page&size&sort=publicationDate,desc
//       -> [{id, signature, addresseeName, isAddressee, direction, publicationDate, ...}]
//   GET /{ctx}/api/v2/lawsuits/{lawsuitId}            -> {court, department, subject, ...}
//   GET /{ctx}/api/v2/parties/lawsuit?lawsuitId.equals={id} -> [{role, name, representatives[]}]
//   GET /doc/documents/web/{documentId}/download/pdf  -> PDF (także gdy oryginał to .doc/.rtf/.docx)
//
// Akta sprawy (sprawdzone na żywym portalu 09.11.2026):
//   GET /{ctx}/api/v3/lawsuits/light?signature.equals=… | partyName.contains=…  -> sprawy z dostępem kancelarii
//   GET /{ctx}/api/v3/documents?lawsuitId.equals={id}            -> pisma sprawy (stronicowane)
//   GET /{ctx}/api/proceeding-views?caseId.equals={id}           -> czynności (UWAGA: caseId, nie lawsuitId)
//   GET /{ctx}/api/court-sessions/lawsuit?lawsuitId.equals={id}  -> posiedzenia
//   GET /{ctx}/api/v3/lawsuits/{id}/deliveries                   -> doręczenia sprawy
//   Inne nazwy filtrów portal po cichu ignoruje i zwraca wszystko, więc nie zmieniaj ich bez sprawdzenia.
//
// Token sesji pochodzi z localStorage zalogowanej karty portalu. Wtyczka nie zna hasła.
// Każda odpowiedź API niesie w nagłówku Authorization nowy token (ważny ok. 15 minut).
// Wtyczka używa zawsze najnowszego i przekazuje go do karty portalu (onToken), żeby portal nie wylogował.

export const PORTAL = 'https://portal.wroclaw.sa.gov.pl';

export class SessionError extends Error {}

// Apelacje portalu. Jeden token działa we wszystkich (sprawdzone 13.11.2026), więc wtyczka przechodzi po każdej.
export const APPEALS = [
  ['gdansk', 'gdańska'], ['bialystok', 'białostocka'], ['katowice', 'katowicka'], ['krakow', 'krakowska'],
  ['lublin', 'lubelska'], ['lodz', 'łódzka'], ['poznan', 'poznańska'], ['rzeszow', 'rzeszowska'],
  ['szczecin', 'szczecińska'], ['warszawa', 'warszawska'], ['wroclaw', 'wrocławska'],
];
export const appealName = (ctx) => (APPEALS.find(([c]) => c === ctx) || [ctx, ctx])[1];

// Kilka zapytań naraz, ale nie wszystkie: portal ma limity, a token rotuje przy każdej odpowiedzi.
export const PARALLEL = 3;
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export class PortalApi {
  constructor(token, ctx, onToken, shared) {
    this.shared = shared || { token };
    this.ctx = ctx || 'gdansk';
    this.onToken = onToken || (() => {});
  }

  get token() { return this.shared.token; }
  set token(v) { this.shared.token = v; }

  // Ta sama sesja (wspólny, rotowany token), inna apelacja.
  forCtx(ctx) { return new PortalApi(null, ctx, this.onToken, this.shared); }

  takeToken(res) {
    const h = res.headers.get('Authorization') || '';
    if (h.startsWith('Bearer ') && h.length > 20) {
      this.token = h.slice(7);
      this.onToken(this.token);
    }
  }

  async request(path, { as = 'json', tries = 3 } = {}) {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(PORTAL + path, {
        credentials: 'include',
        headers: { Accept: as === 'json' ? 'application/json' : '*/*', Authorization: `Bearer ${this.token}` },
      });
      this.takeToken(res);
      if (res.status === 401) throw new SessionError('Portal wylogował sesję. Zaloguj się ponownie w karcie portalu, wróć tutaj i kliknij „Przygotuj raport” jeszcze raz.');
      // Portal potrafi chwilowo zwracać 502/503, więc ponawiamy z odstępem.
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < tries) {
        await new Promise((r) => setTimeout(r, 1500 * attempt));
        continue;
      }
      if (!res.ok) throw new Error(`Portal chwilowo nie odpowiada (błąd ${res.status}). Spróbuj ponownie za kilka minut.`);
      return as === 'json' ? res.json() : res.arrayBuffer();
    }
  }

  api(path) {
    return this.request(`/${this.ctx}/api${path}`);
  }

  // Strony od najnowszych, dopóki rekordy są nie starsze niż `since`.
  async listSince(path, since, size = 50, maxPages = 20) {
    const out = [];
    for (let page = 0; page < maxPages; page++) {
      const rows = await this.api(`${path}?page=${page}&size=${size}&sort=publicationDate,desc`);
      const fresh = rows.filter((r) => new Date(r.publicationDate) >= since);
      out.push(...fresh);
      if (rows.length < size || fresh.length < rows.length) break;
    }
    return out;
  }

  // Wszystkie strony listy (dla akt sprawy). Bezpiecznik: najwyżej maxPages stron.
  async listAll(path, sort, size = 100, maxPages = 30) {
    const out = [];
    const sep = path.includes('?') ? '&' : '?';
    for (let page = 0; page < maxPages; page++) {
      const rows = await this.api(`${path}${sep}page=${page}&size=${size}${sort ? `&sort=${sort}` : ''}`);
      const list = Array.isArray(rows) ? rows : (rows.content || []);
      out.push(...list);
      if (list.length < size) break;
    }
    return out;
  }

  searchBySignature(sig) { return this.api(`/v3/lawsuits/light?page=0&size=20&signature.equals=${encodeURIComponent(sig)}`); }
  searchByParty(name) { return this.listAll(`/v3/lawsuits/light?partyName.contains=${encodeURIComponent(name)}`, 'receiptDate,desc', 50, 4); }
  lawsuitDocuments(id) { return this.listAll(`/v3/documents?lawsuitId.equals=${id}`, 'createDate,desc'); }
  lawsuitProceedings(id) { return this.listAll(`/proceeding-views?caseId.equals=${id}`, 'date,desc'); }
  lawsuitSessions(id) { return this.listAll(`/court-sessions/lawsuit?lawsuitId.equals=${id}`, 'date,desc'); }
  lawsuitDeliveries(id) { return this.listAll(`/v3/lawsuits/${id}/deliveries`, 'publicationDate,desc'); }

  documentsSince(since) { return this.listSince('/v3/documents/delivery-info', since); }
  deliveriesSince(since) { return this.listSince('/v3/deliveries', since); }
  lawsuit(id) { return this.api(`/v2/lawsuits/${id}`); }
  parties(id) { return this.api(`/v2/parties/lawsuit?lawsuitId.equals=${id}`); }
  // Ścieżka z apelacją: samo /doc/… działa tylko dla apelacji, w której token był ostatnio odświeżony (sprawdzone 13.11.2026).
  pdf(documentId) { return this.request(`/${this.ctx}/doc/documents/web/${documentId}/download/pdf`, { as: 'binary' }); }
}
