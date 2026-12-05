// Search Console-kulcsszólista: mentési formátum és a SEO-oldal nézete (Új / Eltűnt). Tiszta függvények.

// Az „Új” / „Eltűnt” jelölés ennyi nappal korábbi mentéshez mér.
export const KEYWORD_COMPARE_DAYS = 14;
export const MAX_KEYWORD_ROWS = 1000;
// A SEO-oldal Kulcsszavak szekciója egyelőre csak itt látszik (próba). A mentés minden GSC-s ügyfélnél fut.
export const KEYWORD_SECTION_SITES = ["stillsoulproduction", "hallasgondozo", "cyber-beaver"];

export const isBrandQuery = (query, brandTerms = []) =>
  brandTerms.some((term) => term && query.toLowerCase().includes(term.toLowerCase()));

// GSC query-sorokból a mentett forma: q (keresés), i (megjelenés), c (kattintás), p (átl. helyezés), b (márkanév),
// pa (összesített helyezés). positions (ld. monthly.js keywordPositions): ha megvan, p a fő oldalé (null, ha csak a
// Cégprofil jelent meg), pa a fő oldal + Cégprofil. Nélküle p a GSC keresésszintű átlaga, pa nincs.
export function keywordRows(gscRows, brandTerms = [], positions = null) {
  return gscRows
    .map((row) => ({
      q: row.keys[0],
      i: row.impressions,
      c: row.clicks,
      p: positions ? (positions.get(row.keys[0])?.p ?? null) : Math.round(row.position * 10) / 10,
      ...(positions && { pa: positions.get(row.keys[0])?.pa ?? null }),
      b: isBrandQuery(row.keys[0], brandTerms),
    }))
    .sort((a, b) => b.i - a.i || b.c - a.c || a.q.localeCompare(b.q))
    .slice(0, MAX_KEYWORD_ROWS);
}

// Egy időszak nézete a legfrissebb és az összevetési mentésből (seo_keyword_snapshots_read).
// Összevetés nélkül nincs Új / Eltűnt. hidden: a Google által elrejtett keresések megjelenése.
export function keywordView(entry) {
  const latest = entry?.latest;
  if (!latest) return null;
  const compare = entry.compare ?? null;
  const before = compare && new Set(compare.rows.map((row) => row.q));
  const now = new Set(latest.rows.map((row) => row.q));
  const shown = latest.rows.reduce((sum, row) => sum + row.i, 0);
  return {
    takenOn: latest.taken_on,
    compareOn: compare?.taken_on ?? null,
    start: latest.start_day,
    end: latest.end_day,
    impressions: latest.impressions,
    clicks: latest.clicks,
    hidden: Math.max(0, latest.impressions - shown),
    // Kattintás szerint csökkenő (Lehel döntése), egyenlőségnél megjelenés szerint.
    rows: [...latest.rows].sort((a, b) => b.c - a.c || b.i - a.i).map((row) => ({
      query: row.q,
      impressions: row.i,
      clicks: row.c,
      position: row.p,
      // Régi mentésben nincs pa: ott az Összesített is a p-t mutatja.
      positionTotal: row.pa === undefined ? row.p : row.pa,
      brand: Boolean(row.b),
      isNew: Boolean(before) && !before.has(row.q),
    })),
    gone: compare ? compare.rows.filter((row) => !now.has(row.q)).map((row) => row.q) : [],
  };
}

// Átlagos helyezés szövegesen. A GSC átlagot ad, ezért kerekítve, „körül”.
export function positionText(position) {
  if (position === null || position === undefined) return "–";
  if (position > 20.5) return "20. hely után";
  return `${Math.max(1, Math.round(position))}. hely körül`;
}
