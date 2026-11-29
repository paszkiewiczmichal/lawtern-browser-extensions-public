// Karta wtyczki: pokazuje już otwartą albo otwiera nową. `zapytanie` np. "?nr=GD1M%2012345&start=1".
// runtime.getContexts nie wymaga uprawnienia "tabs"; Firefox go nie ma, więc tam zawsze nowa karta.
async function otworzKarte(zapytanie = '') {
  const baza = chrome.runtime.getURL('app.html');
  const kontekst = chrome.runtime.getContexts
    ? (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find((c) => c.documentUrl?.startsWith(baza))
    : null;
  if (kontekst && kontekst.tabId >= 0) {
    await chrome.tabs.update(kontekst.tabId, { active: true, ...(zapytanie ? { url: baza + zapytanie } : {}) });
    await chrome.windows.update(kontekst.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: baza + zapytanie });
  }
}

chrome.action.onClicked.addListener(() => otworzKarte());

// Zaznaczony numer księgi na dowolnej stronie: prawy przycisk, „Pobierz księgę w El Wieczystador”.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'pobierz-kw', title: 'Pobierz księgę w El Wieczystador', contexts: ['selection'] });
});
chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === 'pobierz-kw') otworzKarte(`?nr=${encodeURIComponent(info.selectionText || '')}&start=1`);
});
