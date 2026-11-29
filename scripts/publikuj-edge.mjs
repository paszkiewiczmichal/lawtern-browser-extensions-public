// Publikacja paczki w Microsoft Edge Add-ons przez API v1.1.
// Zmienne: EDGE_PRODUCT_ID, EDGE_CLIENT_ID, EDGE_API_KEY. Użycie: node scripts/publikuj-edge.mjs <plik.zip> [notatka]
import { readFileSync } from 'node:fs';

const [zip, notes = 'Aktualizacja wtyczki.'] = process.argv.slice(2);
const { EDGE_PRODUCT_ID: product, EDGE_CLIENT_ID: client, EDGE_API_KEY: key } = process.env;
if (!zip || !product || !client || !key) { console.error('Brak pliku albo zmiennych EDGE_*.'); process.exit(1); }

const base = `https://api.addons.microsoftedge.microsoft.com/v1/products/${product}/submissions`;
const headers = { Authorization: `ApiKey ${key}`, 'X-ClientID': client };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(url, what) {
  for (let i = 0; i < 60; i++) {
    const r = await fetch(url, { headers });
    const body = await r.json().catch(() => ({}));
    if (body.status === 'Succeeded') return body;
    if (body.status === 'Failed') throw new Error(`${what}: ${JSON.stringify(body.errors || body.message || body)}`);
    await sleep(10000);
  }
  throw new Error(`${what}: brak odpowiedzi po 10 minutach`);
}

const up = await fetch(`${base}/draft/package`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/zip' }, body: readFileSync(zip) });
if (up.status !== 202) throw new Error(`Wysyłka paczki: HTTP ${up.status} ${await up.text()}`);
await waitFor(`${base}/draft/package/operations/${up.headers.get('location')}`, 'Wysyłka paczki');
console.log('Paczka przyjęta.');

const pub = await fetch(base, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ notes }) });
if (pub.status !== 202) throw new Error(`Publikacja: HTTP ${pub.status} ${await pub.text()}`);
await waitFor(`${base}/operations/${pub.headers.get('location')}`, 'Publikacja');
console.log('Wysłano do certyfikacji Microsoft.');
