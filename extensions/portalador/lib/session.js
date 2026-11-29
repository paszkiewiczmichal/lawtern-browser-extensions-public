// Sesja portalu: token z zalogowanej karty i utrzymanie tej karty przy życiu.
//
// Dlaczego portal wylogowywał po użyciu wtyczki: aplikacja portalu ustawia licznik wylogowania
// na czas ważności swojego tokenu (ok. 15 minut) i przesuwa go tylko przy własnych zapytaniach.
// Zapytania wtyczki dostają nowe tokeny, ale karta portalu o nich nie wiedziała, więc po kwadransie
// bez klikania w portalu aplikacja usuwała token i wylogowywała.
// Teraz wtyczka zapisuje w karcie portalu najnowszy token, a po zakończeniu pracy odświeża tę kartę,
// jeśli stoi na stronie głównej albo na ekranie logowania (tam odświeżenie niczego nie psuje).
import { PORTAL } from './api.js';

const SAFE_TO_RELOAD = ['/', '/login'];

export async function readSession() {
  const tabs = await chrome.tabs.query({ url: `${PORTAL}/*` });
  for (const tab of tabs) {
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => ({
          token: (localStorage.getItem('authentication_token') || '').replace(/^"|"$/g, ''),
          ctx: (localStorage.getItem('currentAppeal') || 'gdansk').replace(/"/g, ''),
        }),
      });
      if (result?.token) return { ...result, tabId: tab.id };
    } catch { /* karta w trakcie ładowania */ }
  }
  return null;
}

function writeToken(tabId, token) {
  return chrome.scripting.executeScript({
    target: { tabId },
    func: (t) => { localStorage.setItem('authentication_token', t); return location.pathname; },
    args: [token],
  }).then((r) => r?.[0]?.result).catch(() => null);
}

/** Zwraca { onToken, finish }: onToken podaje się do PortalApi, finish() woła się po zakończeniu pracy. */
export function portalKeeper(session) {
  let latest = null;
  let timer = null;
  const onToken = (token) => {
    latest = token;
    clearTimeout(timer);
    timer = setTimeout(() => writeToken(session.tabId, latest), 400);
  };
  const finish = async () => {
    clearTimeout(timer);
    if (!latest) return;
    const path = await writeToken(session.tabId, latest);
    if (path && SAFE_TO_RELOAD.includes(path)) await chrome.tabs.reload(session.tabId).catch(() => {});
  };
  return { onToken, finish };
}
