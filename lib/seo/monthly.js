// „Helyezés havonta”: lezárt hónaponkénti Search Console-keresések mentése és a táblázat nézete. Tiszta függvények.
import { isBrandQuery, MAX_KEYWORD_ROWS } from "./keywords.js";

// A Google 2–3 nappal késik: a hónap csak ennyi nappal a vége után számít lezártnak (addig hiányos lenne).
export const GSC_LAG_DAYS = 5;
// A Google kb. 16 hónapot őriz meg. A legrégebbi teljes hónaptól töltünk vissza.
export const GSC_HISTORY_MONTHS = 16;
// Egy cron-futás legfeljebb ennyi hónapot tölt le site-onként (a visszatöltés így néhány futásra oszlik).
export const MAX_MONTHS_PER_RUN = 6;
// A figyelt lista mellé ennyi nem márkás keresés kerül, a teljes megjelenés szerint.
export const TOP_QUERIES = 20;
// Ennél kevesebb megjelenésnél a havi átlag ingadozik: a cella halványabb.
export const LOW_IMPRESSIONS = 10;

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (date, days) => iso(new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86400000));
const lastDay = (month) => {
  const [y, m] = month.split("-").map(Number);
  return iso(new Date(Date.UTC(y, m, 0)));
};

// A menthető (lezárt, a Google által még megőrzött, teljes) hónapok "YYYY-MM" formában, a régebbivel kezdve.
export function closedMonths(today, historyMonths = GSC_HISTORY_MONTHS) {
  const [y, m, d] = today.split("-").map(Number);
  // A megőrzési határ utáni első teljes hónap (a határ hónapja már hiányos).
  const firstIndex = m - 1 - historyMonths + (d === 1 ? 0 : 1);
  const months = [];
  for (let i = firstIndex; ; i++) {
    const month = iso(new Date(Date.UTC(y, i, 1))).slice(0, 7);
    if (addDays(lastDay(month), GSC_LAG_DAYS) > today) break;
    months.push(month);
  }
  return months;
}

// A még nem mentett hónapok (régebbivel kezdve), legfeljebb `limit` darab. saved: "YYYY-MM-DD" dátumok.
export function missingMonths(today, saved = [], limit = MAX_MONTHS_PER_RUN) {
  const have = new Set(saved.map((date) => String(date).slice(0, 7)));
  return closedMonths(today).filter((month) => !have.has(month)).slice(0, limit);
}

export const monthRange = (month) => ({ start: `${month}-01`, end: lastDay(month) });

const norm = (text) => text.trim().toLowerCase();

// Csak a weboldal organikus találatai: a Cégprofil (térképes) linkje `http://`-vel van megadva, ezért a `http://` oldalak
// kimaradnak. Ha a Cégprofil-linket `https://`-re írják át, ez a szétválasztás megszűnik.
export const isOrganicPage = (url) => url.startsWith("https://");

const pathOf = (url) => {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
};

// GSC keresés × oldal sorokból keresésenként a fő oldal: a legtöbb megjelenést kapó organikus oldal (a Cégprofil-link
// nélkül). Az oldalankénti megjelenések összege túlszámol (egy keresésben több saját oldal is megjelenhet), az átlaguk
// pedig a mélyen rangsoroló mellékoldalak miatt torzít, ezért a helyezés és a megjelenés a fő oldalé. c: az összes
// organikus oldal kattintása. Csak Cégprofil-sorral rendelkező keresés nem kerül bele.
function mainPages(gscRows) {
  const byQuery = new Map();
  for (const row of gscRows) {
    const [query, page] = row.keys;
    if (!isOrganicPage(page)) continue;
    const entry = byQuery.get(query) ?? { c: 0, main: null };
    entry.c += row.clicks;
    if (!entry.main || row.impressions > entry.main.impressions) entry.main = { impressions: row.impressions, position: row.position, page };
    byQuery.set(query, entry);
  }
  return byQuery;
}

const roundPosition = (position) => Math.round(position * 10) / 10;

// A Cégprofil-link sorai keresésenként: megjelenés és a helyezés megjelenéssel súlyozott összege.
function profileRows(gscRows) {
  const byQuery = new Map();
  for (const row of gscRows) {
    const [query, page] = row.keys;
    if (isOrganicPage(page)) continue;
    const entry = byQuery.get(query) ?? { impressions: 0, weighted: 0 };
    entry.impressions += row.impressions;
    entry.weighted += row.impressions * row.position;
    byQuery.set(query, entry);
  }
  return byQuery;
}

// A helyezések keresésenként (Lehel döntései, 2026-12-05), a Kulcsszavak listának és a havi mentésnek:
// p: a fő oldal helyezése (Google nézet), null ha csak a Cégprofil jelent meg; i: a fő oldal megjelenése (0, ha nincs);
// pa: a fő oldal és a Cégprofil-link sorai együtt, megjelenéssel súlyozva (Összesített nézet); ia: ezek megjelenése.
function positionsByQuery(gscRows) {
  const main = mainPages(gscRows);
  const profile = profileRows(gscRows);
  const result = new Map();
  for (const query of new Set([...main.keys(), ...profile.keys()])) {
    const entry = main.get(query);
    const page = entry?.main;
    const gbp = profile.get(query);
    const i = page?.impressions ?? 0;
    const ia = i + (gbp?.impressions ?? 0);
    const weighted = (page ? page.impressions * page.position : 0) + (gbp?.weighted ?? 0);
    result.set(query, {
      p: page ? roundPosition(page.position) : null,
      pa: ia > 0 ? roundPosition(weighted / ia) : null,
      i,
      ia,
      c: entry?.c ?? 0,
      page: page?.page ?? null,
    });
  }
  return result;
}

// Keresés → { p, pa } a Kulcsszavak listához.
export function keywordPositions(gscRows) {
  return new Map([...positionsByQuery(gscRows)].map(([query, { p, pa }]) => [query, { p, pa }]));
}

// A havi mentés sorai. Mentett forma: q, i (fő oldal megjelenése), ia (fő oldal + Cégprofil), c (organikus kattintás),
// p (fő oldal helye, null ha csak Cégprofil), pa (fő oldal + Cégprofil), pg (a fő oldal útvonala vagy null), b (márkanév).
// A csak Cégprofilon megjelent keresések is bekerülnek (Összesített nézet, Lehel 2026-12-05).
export function monthlyRows(gscRows, brandTerms = []) {
  return [...positionsByQuery(gscRows)]
    .map(([q, { p, pa, i, ia, c, page }]) => ({ q, i, ia, c, p, pa, pg: page ? pathOf(page) : null, b: isBrandQuery(q, brandTerms) }))
    .sort((a, b) => b.ia - a.ia || b.c - a.c || a.q.localeCompare(b.q))
    .slice(0, MAX_KEYWORD_ROWS);
}

// A táblázat nézete a mentett hónapokból (seo_keyword_monthly_read). total: Összesített nézet (fő oldal + Cégprofil),
// különben Google nézet (fő oldal). Régi mentésben (pa / ia nélkül) az Összesített is a fő oldalé.
// Sorok: előbb a figyelt kulcsszavak a lista sorrendjében (adat nélkül is), utána a TOP_QUERIES legtöbbet
// megjelent nem márkás keresés. Cella: { position, impressions, clicks, page, low } vagy null (abban a hónapban nem jelent meg).
export function monthlyPositionView({ months = [], keywords = [], brand_terms: brandTerms = [] } = {}, { total = false } = {}) {
  if (!months.length) return null;
  const columns = months.map((m) => String(m.month).slice(0, 7));
  const byQuery = new Map();
  months.forEach((m, index) => {
    for (const row of m.rows) {
      const position = total ? (row.pa ?? row.p) : row.p;
      if (position === null || position === undefined) continue;
      const impressions = total ? (row.ia ?? row.i) : row.i;
      const key = norm(row.q);
      if (!byQuery.has(key)) byQuery.set(key, { query: row.q, brand: Boolean(row.b), total: 0, cells: Array(months.length).fill(null) });
      const entry = byQuery.get(key);
      entry.total += impressions;
      entry.cells[index] = { position, impressions, clicks: row.c, page: row.pg ?? null, low: impressions < LOW_IMPRESSIONS };
    }
  });

  const tracked = [...new Set(keywords.map(norm).filter(Boolean))];
  const trackedSet = new Set(tracked);
  const trackedRows = tracked.map((key) => ({
    ...(byQuery.get(key) ?? { query: key, brand: false, total: 0, cells: Array(months.length).fill(null) }),
    tracked: true,
  }));
  const isBrand = (query) => brandTerms.some((term) => term && norm(query).includes(norm(term)));
  const topRows = [...byQuery.entries()]
    .filter(([key, entry]) => !trackedSet.has(key) && !entry.brand && !isBrand(entry.query))
    .map(([, entry]) => entry)
    .sort((a, b) => b.total - a.total || a.query.localeCompare(b.query))
    .slice(0, TOP_QUERIES)
    .map((entry) => ({ ...entry, tracked: false }));

  return {
    columns,
    rows: [...trackedRows, ...topRows].map(({ query, tracked: isTracked, cells }) => ({ query, tracked: isTracked, cells })),
  };
}

// A cella színsávja: 1–3 (első helyek), 4–10 (első oldal), 11+ (első oldal után).
export function positionBand(position) {
  if (position === null || position === undefined) return null;
  if (position < 3.5) return "top";
  if (position < 10.5) return "page1";
  return "beyond";
}
