// pdf.js dzieli wiersz na kawałki, czasem w środku słowa ("Wydzia" + "ł"). Spację wstawiamy tylko
// tam, gdzie na stronie jest rzeczywista przerwa, a nowy wiersz tam, gdzie zmienia się wysokość.
export function joinItems(items) {
  let out = '';
  let prev = null;
  for (const it of items) {
    if (!it.str) { if (it.hasEOL) out += '\n'; continue; }
    const [a, b, , , x, y] = it.transform;
    const size = Math.hypot(a, b) || it.height || 10;
    if (prev) {
      if (Math.abs(y - prev.y) > size * 0.5) out += '\n';
      else {
        const gap = x - prev.end;
        if (gap > size * 0.18 && !/\s$/.test(out) && !/^\s/.test(it.str)) out += ' ';
      }
    }
    out += it.str;
    prev = { y, end: x + it.width };
    if (it.hasEOL) { out += '\n'; prev = null; }
  }
  return out;
}

