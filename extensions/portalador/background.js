// Kliknięcie ikony otwiera ekran wtyczki albo przełącza na już otwarty.
// runtime.getContexts nie wymaga uprawnienia "tabs"; Firefox go nie ma, więc tam zawsze nowa karta.
chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('raport.html');
  const open = chrome.runtime.getContexts
    ? (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find((c) => c.documentUrl?.startsWith(url))
    : null;
  if (open && open.tabId >= 0) {
    await chrome.tabs.update(open.tabId, { active: true });
    await chrome.windows.update(open.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
});

// Wymuszenie nazwy i folderu dla plików zapisywanych przez wtyczkę (Chrome i Edge; Firefox nie ma tego zdarzenia).
// lib/files.js zapisuje oczekiwaną ścieżkę pod kluczem "dl:<blob URL>" w storage.session.
chrome.downloads.onDeterminingFilename?.addListener((item, suggest) => {
  if (item.byExtensionId !== chrome.runtime.id) return false;
  const key = `dl:${item.url}`;
  chrome.storage.session.get(key).then((got) => {
    const path = got[key];
    if (path) {
      suggest({ filename: path, conflictAction: 'uniquify' });
      chrome.storage.session.remove(key);
    } else {
      suggest();
    }
  });
  return true; // odpowiedź asynchroniczna
});
