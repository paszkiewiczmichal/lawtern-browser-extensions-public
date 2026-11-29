// Zapis plików w Pobranych i fonty osadzane w raportach HTML (wspólne dla raportu dnia i akt sprawy).
let lastId = null;
export const lastDownloadId = () => lastId;

// ---------- Zapis do Pobranych ----------
// Nazwę i folder wskazuje też background.js (onDeterminingFilename), bo inne rozszerzenia
// potrafią nadpisać parametr filename i Chrome zapisuje wtedy plik pod nazwą z blob: URL.
export async function save(folder, name, blob) {
  const url = URL.createObjectURL(blob);
  await chrome.storage.session.set({ [`dl:${url}`]: `${folder}/${name}` });
  return new Promise((resolve, reject) => {
    chrome.downloads.download({ url, filename: `${folder}/${name}`, conflictAction: 'uniquify', saveAs: false }, (id) => {
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      if (chrome.runtime.lastError || id === undefined) reject(new Error(chrome.runtime.lastError?.message || 'Nie udało się zapisać pliku.'));
      else { lastId = id; resolve(id); }
    });
  });
}

// Fonty Lawtern (Archivo, Newsreader) osadzone w raporcie HTML, żeby wyglądał tak samo po otwarciu z folderu.
// Źródło: shared/export.js, ładowany w raport.html przed modułami.
export const embeddedFontCss = () => globalThis.lwExport.reportFontCss();
