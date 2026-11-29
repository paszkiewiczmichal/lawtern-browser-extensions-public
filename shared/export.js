// Wspólne eksporty wtyczek Lawtern: XLSX (bez zewnętrznej biblioteki), kalendarz ICS i fonty do raportów.
// Zwykły skrypt (nie moduł), bo El Wieczystador ładuje skrypty klasycznie; El Portalador czyta globalThis.lwExport.
(() => {
  const enc = new TextEncoder();

  // ---------- ZIP (bez kompresji: XLSX tego nie wymaga) ----------
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function zip(files) {
    const parts = [];
    const central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true);
      head.setUint16(4, 20, true);
      head.setUint16(6, 0x0800, true); // nazwy w UTF-8
      head.setUint32(14, crc, true);
      head.setUint32(18, data.length, true);
      head.setUint32(22, data.length, true);
      head.setUint16(26, name.length, true);
      parts.push(new Uint8Array(head.buffer), name, data);

      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true);
      cen.setUint16(6, 20, true);
      cen.setUint16(8, 0x0800, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, data.length, true);
      cen.setUint32(24, data.length, true);
      cen.setUint16(28, name.length, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const size = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, size, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  // ---------- XLSX ----------
  const x = (s) => String(s ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const col = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

  // Style komórek (nazwy używane w wierszach arkusza). Kolory z tokenów Lawtern.
  const STYLE = { default: 0, header: 1, wrap: 2, struck: 3, title: 4, meta: 5, section: 6, group: 7, item: 8, label: 9, sub: 10 };
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="8">
<font><sz val="11"/><color rgb="FF00162F"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FF00162F"/><name val="Calibri"/></font>
<font><strike/><sz val="11"/><color rgb="FF6B7F99"/><name val="Calibri"/></font>
<font><b/><sz val="16"/><color rgb="FF00162F"/><name val="Calibri"/></font>
<font><sz val="10"/><color rgb="FF2B5680"/><name val="Calibri"/></font>
<font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FF12294C"/><name val="Calibri"/></font>
<font><sz val="11"/><color rgb="FF2B5680"/><name val="Calibri"/></font>
</fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF2FB"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF12294C"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFD7E6F4"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="5" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" indent="1"/></xf>
<xf numFmtId="0" fontId="6" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" indent="1"/></xf>
<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="7" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

  // Arkusz: columns [{title, width}], rows: [wartości] albo {cells, style | styles, struck, merge, height}.
  // header: wiersz z tytułami kolumn (zamrożony, z filtrem); bez niego arkusz zaczyna się od pierwszego wiersza.
  function sheetXml({ columns, rows, header = true, gridlines = true }) {
    const cols = columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 16}" customWidth="1"/>`).join('');
    const cell = (v, r, c, s) => {
      const ref = `${col(c)}${r}`;
      if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
      if (v === '' || v == null) return s ? `<c r="${ref}" s="${s}"/>` : '';
      return `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
    };
    const off = header ? 2 : 1;
    const merges = [];
    const head = header ? `<row r="1" ht="20" customHeight="1">${columns.map((c, i) => cell(c.title, 1, i, STYLE.header)).join('')}</row>` : '';
    const body = rows.map((row, k) => {
      const r = k + off;
      const o = Array.isArray(row) ? { cells: row } : row;
      const base = STYLE[o.style] ?? (o.struck ? STYLE.struck : STYLE.wrap);
      const cells = o.merge ? [o.cells[0], ...Array(columns.length - 1).fill('')] : o.cells;
      if (o.merge && columns.length > 1) merges.push(`A${r}:${col(columns.length - 1)}${r}`);
      const ht = o.height ? ` ht="${o.height}" customHeight="1"` : '';
      return `<row r="${r}"${ht}>${cells.map((v, i) => cell(v, r, i, o.styles ? STYLE[o.styles[i]] ?? base : base)).join('')}</row>`;
    }).join('');
    const last = `${col(columns.length - 1)}${rows.length + 1}`;
    const view = header
      ? `<sheetView workbookViewId="0"${gridlines ? '' : ' showGridLines="0"'}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>`
      : `<sheetView workbookViewId="0"${gridlines ? '' : ' showGridLines="0"'}/>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews>${view}</sheetViews>
<cols>${cols}</cols><sheetData>${head}${body}</sheetData>${header && rows.length ? `<autoFilter ref="A1:${last}"/>` : ''}${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
</worksheet>`;
  }

  /** sheets: [{ name, columns: [{title, width}], rows: [[...] | {cells: [...], struck: bool}] }] */
  function xlsx(sheets, { title = '', creator = 'Lawtern' } = {}) {
    const safe = (n, i) => (String(n).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Arkusz${i + 1}`);
    const files = [
      { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
      { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
      { name: 'docProps/core.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(title)}</dc:title><dc:creator>${x(creator)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</dcterms:created></cp:coreProperties>` },
      { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(safe(s.name, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { name: 'xl/styles.xml', data: STYLES },
      ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
    ];
    return new Blob([zip(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // ---------- Kalendarz ICS ----------
  const icsText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const icsTime = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  // Linie dłuższe niż 75 bajtów zawijane według RFC 5545.
  function fold(line) {
    const out = [];
    let cur = '';
    let len = 0;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (len + b > 74) { out.push(cur); cur = ' '; len = 1; }
      cur += ch; len += b;
    }
    out.push(cur);
    return out.join('\r\n');
  }

  /** events: [{ uid, start, minutes = 60, title, location, description }] */
  function ics(events, { name = 'Lawtern' } = {}) {
    const now = icsTime(new Date());
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lawtern//Wtyczki przegladarki//PL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsText(name)}`];
    for (const e of events) {
      const end = new Date(+new Date(e.start) + (e.minutes || 60) * 60000);
      lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${now}`, `DTSTART:${icsTime(e.start)}`, `DTEND:${icsTime(end)}`,
        `SUMMARY:${icsText(e.title)}`);
      if (e.location) lines.push(`LOCATION:${icsText(e.location)}`);
      if (e.description) lines.push(`DESCRIPTION:${icsText(e.description)}`);
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return new Blob([lines.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar' });
  }

  // ---------- Fonty Lawtern do PDF i raportów HTML ----------
  const FONT_FILES = {
    'Archivo-Regular.ttf': 'shared/fonts/static/Archivo-Regular.ttf',
    'Archivo-SemiBold.ttf': 'shared/fonts/static/Archivo-SemiBold.ttf',
    'Newsreader-SemiBold.ttf': 'shared/fonts/static/Newsreader-SemiBold.ttf',
  };
  async function base64(path) {
    const buf = await (await fetch(chrome.runtime.getURL(path))).arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  let fontCache = null;
  function fonts() {
    if (!fontCache) {
      fontCache = Promise.all(Object.entries(FONT_FILES).map(async ([name, path]) => [name, await base64(path)]))
        .then(Object.fromEntries);
    }
    return fontCache;
  }
  /** CSS z osadzonymi fontami: raport HTML wygląda tak samo po otwarciu z dysku, bez internetu. */
  async function reportFontCss() {
    const f = await fonts();
    const face = (family, weight, file) => `@font-face{font-family:"${family}";font-weight:${weight};font-style:normal;src:url(data:font/ttf;base64,${f[file]}) format("truetype");}`;
    return face('Archivo', 400, 'Archivo-Regular.ttf') + face('Archivo', 600, 'Archivo-SemiBold.ttf') + face('Newsreader', 600, 'Newsreader-SemiBold.ttf');
  }

  globalThis.lwExport = { xlsx, ics, fonts, reportFontCss, zip, crc32 };
})();
