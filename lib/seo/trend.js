// A Google-keresés grafikon adatai: napi sorok kitöltése és időszakra vágása. Tiszta függvények.

const DAY = 86400000;
const iso = (time) => new Date(time).toISOString().slice(0, 10);
const time = (date) => new Date(`${date}T00:00:00Z`).getTime();

export const TREND_RANGES = {
  "1m": { label: "1 hónap", days: 30, step: 1 },
  "3m": { label: "3 hónap", days: 91, step: 1 },
  "1y": { label: "1 év", days: 364, step: 7 },
};
export const DEFAULT_TREND_RANGE = "1m";
export const TREND_DAYS = 364;

// A lekérés első napja. Egy hét ráhagyás a Google késése miatt, hogy az 1 év nézet első hete is teljes legyen.
export const trendStart = (endDate) => iso(time(endDate) - (TREND_DAYS + 6) * DAY);

// Minden nap szerepel, a hiányzó nap 0 (a Google a nulla napot nem adja vissza).
// A vége az utolsó napi adat, mert a Google 2–3 nappal késik: a mai napig nullákkal zárna.
export function fillDays(rows, startDate) {
  if (!rows.length) return [];
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const last = rows.reduce((max, row) => (row.date > max ? row.date : max), rows[0].date);
  const days = [];
  for (let t = time(startDate); t <= time(last); t += DAY) {
    const date = iso(t);
    const row = byDate.get(date);
    days.push({ date, impressions: row?.impressions ?? 0, clicks: row?.clicks ?? 0 });
  }
  return days;
}

// A Vercel napi adata a napokhoz: conversions (gombnyomás a Google-ből), visitorsAll, conversionsAll.
// A mérés kezdete előtt (vagy Vercel-adat nélkül) null, utána a hiányzó nap 0.
export const VERCEL_FIELDS = ["conversions", "visitorsAll", "conversionsAll"];

export function withTraffic(days, vercel) {
  return days.map((day) => {
    const measured = Boolean(vercel?.measuredFrom) && day.date >= vercel.measuredFrom;
    const value = (map) => (measured ? map?.[day.date] ?? 0 : null);
    return { ...day, conversions: value(vercel?.googleClicks), visitorsAll: value(vercel?.visitors), conversionsAll: value(vercel?.clicks) };
  });
}

// Az utolsó 30 nap a megelőző 90 nap havi (30 napos) átlagához képest. Kevesebb adatnál null.
// pct: törtszám (0,12 = +12%), null ha az átlag 0.
const COMPARE_DAYS = 30;
const BASE_DAYS = 90;

export function monthComparison(days, fields = ["impressions", "clicks"]) {
  if (days.length < COMPARE_DAYS + BASE_DAYS) return null;
  const current = days.slice(-COMPARE_DAYS);
  const base = days.slice(-(COMPARE_DAYS + BASE_DAYS), -COMPARE_DAYS);
  const sum = (list, field) => list.reduce((total, day) => total + day[field], 0);
  // Ha az időszakban van mérés nélküli nap, nincs összevetés (a hiányos átlag félrevezetne).
  const compare = (field) => {
    if ([...base, ...current].some((day) => day[field] == null)) return null;
    const average = sum(base, field) / (BASE_DAYS / COMPARE_DAYS);
    return { average: Math.round(average), pct: average ? sum(current, field) / average - 1 : null };
  };
  return Object.fromEntries(fields.map((field) => [field, compare(field)]));
}

// A tölcsér két ablaka: az utolsó 30 nap (ugyanaz, mint a grafikon 1 hónapos nézete) és az előtte lévő 30 nap.
// A vége a Google utolsó adatnapja; Google-adat nélkül a tegnapi nap. Az előző ablak null, ha nincs rá teljes adat.
export const WINDOW_DAYS = 30;

const windowOf = (days, endIndex, length) => {
  if (endIndex - length < 0) return null;
  const chunk = days.slice(endIndex - length, endIndex);
  const sum = (field) => chunk.reduce((total, day) => total + day[field], 0);
  return { start: chunk[0].date, end: chunk[chunk.length - 1].date, impressions: sum("impressions"), clicks: sum("clicks") };
};

// length: az ablak napjai (1 hónap 30, 3 hónap 91, 1 év 364 – a grafikonnal azonos).
export function funnelWindows(days, today, length = WINDOW_DAYS) {
  if (!days?.length) {
    const end = iso(time(today) - DAY);
    const start = iso(time(end) - (length - 1) * DAY);
    const prevEnd = iso(time(start) - DAY);
    return { current: { start, end }, previous: { start: iso(time(prevEnd) - (length - 1) * DAY), end: prevEnd }, hasSearch: false };
  }
  return { current: windowOf(days, days.length, length), previous: windowOf(days, days.length - length, length), hasSearch: true };
}

// Az időszak pontjai a végétől visszafelé. Heti bontásnál egy pont 7 nap összege.
export function trendSeries(days, rangeKey) {
  const range = TREND_RANGES[rangeKey] ?? TREND_RANGES[DEFAULT_TREND_RANGE];
  const recent = days.slice(-range.days);
  const points = [];
  for (let end = recent.length; end > 0; end -= range.step) {
    const chunk = recent.slice(Math.max(0, end - range.step), end);
    points.unshift({
      start: chunk[0].date,
      end: chunk[chunk.length - 1].date,
      impressions: chunk.reduce((sum, day) => sum + day.impressions, 0),
      clicks: chunk.reduce((sum, day) => sum + day.clicks, 0),
      // Vercel-mezők: mérés nélküli napokból null; részben mért hétnél a mért napok összege.
      ...Object.fromEntries(VERCEL_FIELDS.map((field) => [
        field,
        chunk.some((day) => day[field] != null) ? chunk.reduce((sum, day) => sum + (day[field] ?? 0), 0) : null,
      ])),
    });
  }
  return points;
}
