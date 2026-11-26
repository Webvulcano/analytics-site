// KAMU adat a demo oldalhoz (automoso-demo): a Vercel Web Analytics és a Search Console API helyett.
// Az API-hívás szintjén cserél, így a SEO- és az Analitika oldal valódi kódja fut rajta.
// Determinisztikus: ugyanarra a napra és kérésre mindig ugyanazt adja. Tiszta függvények.
//
// Bekapcsolás: sites.vercel_project_id = "prj_demo" és seo_settings.gsc_property = "sc-domain:demo.invalid"
// (a DB check-feltételei miatt valódi formátumú, de soha nem létező azonosítók).
// Változatok (a SEO-oldal demo-kapcsolója): nagy (500 felett), kicsi (500 alatt, lakat), uj (a mérés most indult).

export const DEMO_VARIANTS = {
  nagy: { label: "Nagy forgalom", impressions: 135, ctr: 0.055, vercelFromDaysAgo: null },
  kicsi: { label: "Kis forgalom (500 alatt)", impressions: 9, ctr: 0.06, vercelFromDaysAgo: null },
  uj: { label: "Mérés most indult", impressions: 135, ctr: 0.055, vercelFromDaysAgo: 12 },
};
export const DEFAULT_DEMO_VARIANT = "nagy";

const DEMO_PROJECT = "prj_demo";
const DEMO_PROPERTY = "sc-domain:demo.invalid";
export const isDemoId = (id) => id === DEMO_PROJECT || id === DEMO_PROPERTY || Boolean(id?.startsWith(`${DEMO_PROJECT}:`));
// A változat a projekt-azonosító végén: "prj_demo:kicsi".
export const demoVariant = (id) => {
  const name = id?.startsWith(`${DEMO_PROJECT}:`) ? id.slice(DEMO_PROJECT.length + 1) : null;
  return DEMO_VARIANTS[name] ? name : DEFAULT_DEMO_VARIANT;
};
export const demoProjectId = (variant) => `${DEMO_PROJECT}:${DEMO_VARIANTS[variant] ? variant : DEFAULT_DEMO_VARIANT}`;

const DAY = 86400000;
const time = (date) => new Date(`${date}T00:00:00Z`).getTime();
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const todayIso = () => new Date().toISOString().slice(0, 10);

// Az első mért nap: innen van Google- és (ha nincs külön megadva) Vercel-adat.
const DATA_FROM = "2025-06-01";
// A Google 3 nappal késik.
const GSC_LAG_DAYS = 3;

// Seedelt véletlen 0..1 egy szöveges kulcsból (FNV-1a + mulberry-lépés).
function rnd(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  let t = (h + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
// Véletlenszerű kerekítés: kis átlagnál (0,3 gombnyomás/nap) is lesznek nem nulla napok.
const stoch = (value, key) => Math.floor(value + rnd(key));

// Autómosó: hétvégén több keresés, tavasszal–nyáron csúcs, lassú növekedés.
const WEEKDAY = [1.3, 0.85, 0.9, 0.9, 0.95, 1.1, 1.35]; // vasárnap..szombat
function level(date) {
  const t = time(date);
  const progress = Math.min(1, Math.max(0, (t - time(DATA_FROM)) / (time("2026-12-31") - time(DATA_FROM))));
  const month = new Date(t).getUTCMonth();
  const season = 1 + 0.18 * Math.sin((2 * Math.PI * (month - 2)) / 12);
  return (0.45 + 0.65 * progress) * season * WEEKDAY[new Date(t).getUTCDay()] * (0.82 + 0.36 * rnd(`noise:${date}`));
}

const vercelFrom = (variant) => {
  const days = DEMO_VARIANTS[variant].vercelFromDaysAgo;
  return days === null ? DATA_FROM : iso(time(todayIso()) - days * DAY);
};

// Egy nap alapszámai. A Vercel-részek null, ha aznap még nem volt mérés.
function dayBase(variant, date) {
  const v = DEMO_VARIANTS[variant];
  const impressions = stoch(v.impressions * level(date), `imp:${variant}:${date}`);
  const clicks = stoch(impressions * v.ctr * (0.8 + 0.4 * rnd(`ctr:${date}`)), `clk:${variant}:${date}`);
  if (date < vercelFrom(variant) || date > todayIso()) return { impressions, clicks, visitors: null, events: null };
  // A Vercel-látogató a GSC-kattintásnál több: más források (Facebook, közvetlen) és a Térkép is.
  const visitors = stoch((clicks + 0.4) * 2.2, `vis:${variant}:${date}`);
  return { impressions, clicks, visitors, events: visitors * 0.11 };
}

export function fakeGscDaily(variant, startDate, endDate) {
  const last = Math.min(time(endDate), time(todayIso()) - GSC_LAG_DAYS * DAY);
  const rows = [];
  for (let t = Math.max(time(startDate), time(DATA_FROM)); t <= last; t += DAY) {
    const date = iso(t);
    const { impressions, clicks } = dayBase(variant, date);
    if (impressions > 0) rows.push({ date, impressions, clicks });
  }
  return rows;
}

// Dimenziók és arányaik. A hivatkozók összege < 1: a közvetlen látogatás nem ad hivatkozó-sort.
const SHARES = {
  referrerHostname: [
    ["google.com", 0.48],
    ["com.google.android.googlequicksearchbox", 0.07],
    ["facebook.com", 0.13],
    ["instagram.com", 0.05],
    ["bing.com", 0.03],
  ],
  requestPath: [
    ["/", 0.48],
    ["/arak", 0.2],
    ["/szolgaltatasok", 0.14],
    ["/kapcsolat", 0.1],
    ["/blog/teli-autoapolas", 0.08],
  ],
  country: [
    ["HU", 0.93],
    ["AT", 0.03],
    ["DE", 0.02],
    ["RO", 0.02],
  ],
  deviceType: [
    ["mobile", 0.71],
    ["desktop", 0.26],
    ["tablet", 0.03],
  ],
  // Az első három a CTA (sites.cta_buttons), az utolsó érdeklődés, nem konverzió.
  eventName: [
    ["Telefonhívás", 0.5],
    ["Időpontfoglalás", 0.35],
    ["Email", 0.15],
    ["Árlista megnyitása", 0.6],
  ],
};

// OData-szűrő: "a in ('x','y') and b eq 'z'" → { a: ["x","y"], b: ["z"] }.
function parseFilter(filter) {
  const out = {};
  for (const part of (filter ?? "").split(" and ").filter(Boolean)) {
    const match = part.match(/^([\w/]+) (?:in|eq) (.*)$/);
    if (!match) continue;
    out[match[1]] = [...match[2].matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replaceAll("''", "'"));
  }
  return out;
}

const shareOf = (dimension, values) =>
  values ? SHARES[dimension].filter(([name]) => values.includes(name)).reduce((sum, [, share]) => sum + share, 0) : null;

// A Vercel /visits és /events aggregate válaszának utánzata. Két dimenziós bontásra (eventData) üres listát ad.
export function fakeVercelQuery(kind, variant, params) {
  const by = [params.by].flat()[0];
  if ([params.by].flat().length > 1 || by?.startsWith("eventData")) return [];
  const filters = parseFilter(params.filter);
  const isEvents = kind === "events";
  // Dimenziónként a szűrő aránya. Eseménynél szűrő nélkül minden esemény (az érdeklődés is) számít.
  const factor = (dimension) =>
    dimension === "eventName"
      ? isEvents ? shareOf("eventName", filters.eventName) ?? SHARES.eventName.reduce((sum, [, share]) => sum + share, 0) : 1
      : shareOf(dimension, filters[dimension]) ?? 1;
  // A bontás saját dimenzióját a csoport aránya adja, a többi szűrő szorzóként marad.
  const shareExcept = (skip) => ["eventName", "referrerHostname", "requestPath"].filter((d) => d !== skip).reduce((product, d) => product * factor(d), 1);
  const groups = SHARES[by] && (isEvents || by !== "eventName") ? SHARES[by].filter(([name]) => !filters[by] || filters[by].includes(name)) : null;
  const baseShare = shareExcept(null);
  const groupShare = (share) => share * shareExcept(by);

  const start = params.since.slice(0, 10);
  const end = params.until.slice(0, 10);
  const totals = new Map();
  const add = (key, row, count) => {
    const item = totals.get(key) ?? { ...row, count: 0 };
    item.count += count;
    totals.set(key, item);
  };
  for (let t = time(start); t <= time(end); t += DAY) {
    const date = iso(t);
    const base = dayBase(variant, date);
    if (base.visitors === null) continue;
    const amount = isEvents ? base.events : base.visitors;
    const tag = `${kind}:${variant}:${date}:${params.filter ?? ""}`;
    if (groups) {
      for (const [name, share] of groups) {
        add(name, { [by]: name }, stoch(amount * groupShare(share), `${tag}:${name}`));
      }
    } else if (by === "day" || by === "month") {
      const key = by === "day" ? date : date.slice(0, 7);
      add(key, { timestamp: `${by === "day" ? date : `${key}-01`}T00:00:00.000Z` }, stoch(amount * baseShare, tag));
    } else {
      add("production", { environment: "production" }, stoch(amount * baseShare, tag));
    }
  }
  const rows = [...totals.values()]
    .filter((row) => row.count > 0)
    .map(({ count, ...row }) =>
      isEvents
        ? { ...row, count, visitors: count - Math.floor(count * 0.15) }
        : { ...row, visitors: count, pageviews: Math.round(count * 1.7) }
    );
  if (by === "day" || by === "month") return rows.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return rows.sort((a, b) => (b.count ?? b.pageviews) - (a.count ?? a.pageviews)).slice(0, params.limit ?? 100);
}

// A havi riport sorozatai (popup-grafikonok) a kiválasztott változatra, a riport hónapjáig.
export function fakeMonthlySnapshot(variant, untilMonth, conversions) {
  const end = iso(time(`${untilMonth}-01`) + 40 * DAY).slice(0, 7);
  const lastDay = iso(time(`${end}-01`) - DAY);
  const monthly = {};
  const monthlyClicks = {};
  for (const row of fakeGscDaily(variant, DATA_FROM, lastDay)) {
    const month = row.date.slice(0, 7);
    monthly[month] = (monthly[month] ?? 0) + row.impressions;
    monthlyClicks[month] = (monthlyClicks[month] ?? 0) + row.clicks;
  }
  const range = { since: `${DATA_FROM}T00:00:00.000Z`, until: `${lastDay}T23:59:59.000Z`, by: "month" };
  const byMonth = (rows, field) => Object.fromEntries(rows.map((row) => [row.timestamp.slice(0, 7), row[field]]));
  const goals = `eventName in (${conversions.map((c) => `'${c}'`).join(",")})`;
  const google = "referrerHostname in ('google.com','com.google.android.googlequicksearchbox')";
  const visits = (filter) => fakeVercelQuery("visits", variant, { ...range, filter });
  const events = (filter) => fakeVercelQuery("events", variant, { ...range, filter });
  const all = visits();
  return {
    gsc: { monthly, monthlyClicks },
    traffic: {
      history: {
        firstMonth: all[0]?.timestamp.slice(0, 7) ?? null,
        all: { visitors: byMonth(all, "visitors"), clicks: byMonth(events(goals), "count") },
        google: { visitors: byMonth(visits(google), "visitors"), clicks: byMonth(events(`${goals} and ${google}`), "count") },
      },
    },
  };
}
