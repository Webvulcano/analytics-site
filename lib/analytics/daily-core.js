// Napi Vercel-forgalom a DB-ben: mit kell lekérni, és hogyan lesz belőle a tölcsér / grafikon adata. Tiszta függvények.
// A napi számok összeadhatók (a Vercel látogató-azonosítója naponta újraindul), így bármely időszak a napokból számolható.

const DAY = 86400000;
const time = (date) => new Date(`${date}T00:00:00Z`).getTime();
const iso = (t) => new Date(t).toISOString().slice(0, 10);

// A Vercel (Pro) 366 napra enged vissza; ennél régebbit nem tárolunk.
export const LOOKBACK_DAYS = 365;
// Az utolsó napokat mindig újra lekérjük: a Vercel utólag még pontosíthat.
export const REFRESH_DAYS = 3;
// Napi bontásban a Vercel kérésenként max. 62 napot ad.
export const CHUNK_DAYS = 60;

// Egy időszak napi bontású Vercel-kérésekre bontva (darabonként max. CHUNK_DAYS nap): [{ since, until }].
export function dayChunks(start, end) {
  const out = [];
  for (let t = time(start), last = time(end); t <= last; t += CHUNK_DAYS * DAY) {
    const to = Math.min(t + (CHUNK_DAYS - 1) * DAY, last);
    out.push({ since: new Date(t).toISOString(), until: `${iso(to)}T23:59:59.000Z` });
  }
  return out;
}

export const FIELDS = ["visitors", "pageviews", "visitors_google", "cta", "cta_visitors", "cta_google", "cta_google_visitors"];

// A lekérendő időszakok: a hiányzó napok [today−365, tegnap] között, plusz az utolsó 3 nap (ha ma még nem
// frissült – a pótló futások így nem kérik újra), összefüggő darabokban, darabonként max. 60 nap.
// freshDays: a ma már frissített napok.
export function syncRanges(storedDays, today, freshDays = []) {
  const stored = new Set(storedDays);
  const fresh = new Set(freshDays);
  const last = time(today) - DAY;
  const first = time(today) - LOOKBACK_DAYS * DAY;
  const refreshFrom = last - (REFRESH_DAYS - 1) * DAY;
  const ranges = [];
  let open = null;
  for (let t = first; t <= last; t += DAY) {
    const date = iso(t);
    const needed = (t >= refreshFrom && !fresh.has(date)) || !stored.has(date);
    if (needed && open && (t - time(open.start)) / DAY < CHUNK_DAYS) {
      open.end = date;
    } else if (needed) {
      open = { start: date, end: date };
      ranges.push(open);
    } else {
      open = null;
    }
  }
  return ranges;
}

// A Vercel napi sorai (timestamp + visitors/pageviews vagy count/visitors) napi DB-sorokká; a hiányzó nap 0.
export function dailyRows(start, end, { visits = [], googleVisits = [], events = [], googleEvents = [] }) {
  const byDay = (rows) => new Map(rows.map((row) => [row.timestamp.slice(0, 10), row]));
  const [v, gv, e, ge] = [visits, googleVisits, events, googleEvents].map(byDay);
  const out = [];
  for (let t = time(start); t <= time(end); t += DAY) {
    const day = iso(t);
    out.push({
      day,
      visitors: v.get(day)?.visitors ?? 0,
      pageviews: v.get(day)?.pageviews ?? 0,
      visitors_google: gv.get(day)?.visitors ?? 0,
      cta: e.get(day)?.count ?? 0,
      cta_visitors: e.get(day)?.visitors ?? 0,
      cta_google: ge.get(day)?.count ?? 0,
      cta_google_visitors: ge.get(day)?.visitors ?? 0,
    });
  }
  return out;
}

// Az időszak hiányzó napjai összefüggő darabokban (darabonként max. CHUNK_DAYS nap): [{ start, end }].
export function missingRanges(rows, start, end) {
  const days = new Set((rows ?? []).map((row) => row.day));
  const ranges = [];
  let open = null;
  for (let t = time(start); t <= time(end); t += DAY) {
    const date = iso(t);
    if (days.has(date)) {
      open = null;
    } else if (open && (t - time(open.start)) / DAY < CHUNK_DAYS) {
      open.end = date;
    } else {
      open = { start: date, end: date };
      ranges.push(open);
    }
  }
  return ranges;
}

const firstMeasured = (rows) => rows.find((row) => row.pageviews > 0)?.day ?? null;
const sum = (rows, field) => rows.reduce((total, row) => total + (row[field] ?? 0), 0);

// A getSeoTraffic élő válaszának alakja, de oldalbontás (pages) nélkül: a napi sorokban nincs. A hiányzó kulcs
// = „nincs bontás” (nem üres lista); aki oldalbontást kér, a getSeoTraffic-et siteId nélkül hívja (havi riport).
export function trafficFromRows(rows) {
  return {
    all: { visitors: sum(rows, "visitors"), clicks: sum(rows, "cta"), clickers: sum(rows, "cta_visitors") },
    google: { visitors: sum(rows, "visitors_google"), clicks: sum(rows, "cta_google"), clickers: sum(rows, "cta_google_visitors") },
    measuredFrom: firstMeasured(rows),
  };
}

// Ugyanaz az alak, mint a getSeoDailyTraffic élő válasza.
export function dailyFromRows(rows) {
  const map = (field) => Object.fromEntries(rows.map((row) => [row.day, row[field] ?? 0]));
  return { measuredFrom: firstMeasured(rows), visitors: map("visitors"), clicks: map("cta"), googleClicks: map("cta_google") };
}
