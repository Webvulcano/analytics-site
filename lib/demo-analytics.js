import { RANGES } from "@/lib/vercel-analytics";

// KAMU analitika adat a /demo/analitika oldalhoz (bemutatóhoz). Ugyanaz az alak, mint getVercelAnalytics()-é.
// Determinisztikus (seedelt) → minden betöltésnél ugyanazt mutatja, a tartomány-váltás konzisztens.

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hétköznap erősebb, hétvégén gyengébb; lassú növekedés + időnkénti kiugrás (pl. hírlevél/hirdetés).
const WEEKDAY = [0.7, 1.05, 1.1, 1.12, 1.08, 0.95, 0.75]; // vasárnap..szombat

const PAGES = [
  ["/", 0.38],
  ["/szolgaltatasok", 0.15],
  ["/arak", 0.12],
  ["/kapcsolat", 0.1],
  ["/rolunk", 0.07],
  ["/blog/fogko-eltavolitas-mennyibe-kerul", 0.06],
  ["/szolgaltatasok/fogfeherites", 0.05],
  ["/blog/mikor-menj-fogorvoshoz", 0.04],
  ["/szolgaltatasok/implantatum", 0.03],
];
const REFERRERS = [
  ["google.com", 0.46],
  ["", 0.24],
  ["facebook.com", 0.11],
  ["instagram.com", 0.08],
  ["bing.com", 0.04],
  ["m.facebook.com", 0.03],
  ["duckduckgo.com", 0.02],
  ["Others", 0.02],
];
const COUNTRIES = [["HU", 0.91], ["AT", 0.03], ["DE", 0.02], ["SK", 0.01], ["RO", 0.01], ["Others", 0.02]];
const DEVICES = [["mobile", 0.64], ["desktop", 0.32], ["tablet", 0.04]];

// [esemény, cél?, arány a látogatókhoz, [[oldal, súly, [[hely, gomb, súly]...]]...]]
const EVENTS = [
  ["Időpontfoglalás", true, 0.042, [
    ["/", 0.5, [["Hero", "Időpontot kérek", 0.55], ["Fejléc", "Időpontfoglalás", 0.3], ["Lábléc", "Foglalj időpontot", 0.15]]],
    ["/arak", 0.3, [["Árlista", "Időpontot foglalok", 0.7], ["Fejléc", "Időpontfoglalás", 0.3]]],
    ["/szolgaltatasok/fogfeherites", 0.2, [["Ajánlat", "Kérek egy időpontot", 1]]],
  ]],
  ["Telefonhívás", true, 0.061, [
    ["/kapcsolat", 0.4, [["Elérhetőség", "+36 1 234 5678", 0.8], ["Térkép", "Hívás", 0.2]]],
    ["/", 0.4, [["Fejléc", "Hívás", 0.5], ["Hero", "Hívj most", 0.3], ["Lábléc", "+36 1 234 5678", 0.2]]],
    ["/arak", 0.2, [["Árlista", "Kérdésem van, hívok", 1]]],
  ]],
  ["Email küldés", true, 0.016, [
    ["/kapcsolat", 0.75, [["Elérhetőség", "info@mintafogaszat.hu", 0.65], ["Űrlap", "Üzenet küldése", 0.35]]],
    ["/", 0.25, [["Lábléc", "info@mintafogaszat.hu", 1]]],
  ]],
  ["Útvonaltervezés", false, 0.03, [
    ["/kapcsolat", 0.7, [["Térkép", "Útvonal Google Térképen", 1]]],
    ["/", 0.3, [["Lábléc", "Útvonaltervezés", 1]]],
  ]],
  ["Vélemények megnyitása", false, 0.014, [
    ["/", 0.6, [["Vélemények", "Összes vélemény", 1]]],
    ["/rolunk", 0.4, [["Csapat", "Google értékelések", 1]]],
  ]],
];

const share = (n, parts) => {
  const total = parts.reduce((s, p) => s + p[1], 0);
  let left = n;
  return parts.map(([k, w], i) => {
    const v = i === parts.length - 1 ? left : Math.round((n * w) / total);
    left -= v;
    return [k, Math.max(0, v)];
  });
};

export function getDemoAnalytics(rangeKey, today) {
  const { days } = RANGES[rangeKey];
  const rand = rng(20261110);
  const end = new Date(`${today}T00:00:00Z`);

  // Mindig a teljes 90 napot generáljuk, és abból vágjuk a tartományt → a 7/28/90 nap egymással egybevág.
  const all = Array.from({ length: 90 }, (_, i) => {
    const d = new Date(end.getTime() - (89 - i) * 86400000);
    const trend = 0.75 + (i / 89) * 0.5;
    const spike = rand() < 0.05 ? 1.6 + rand() * 0.8 : 1;
    const visitors = Math.round(52 * trend * WEEKDAY[d.getUTCDay()] * spike * (0.85 + rand() * 0.3));
    const pageviews = Math.round(visitors * (1.9 + rand() * 0.5));
    return { day: d.toISOString().slice(0, 10), pageviews, visitors };
  });
  const daily = all.slice(-days);
  const pageviews = daily.reduce((s, d) => s + d.pageviews, 0);
  const visitors = daily.reduce((s, d) => s + d.visitors, 0);

  const list = (parts, labelKey) =>
    share(pageviews, parts).map(([label, value]) => ({ label, value, visitors: Math.round(value * 0.52) })).filter((r) => r.value > 0 || labelKey);

  const conversions = EVENTS.map(([name, goal, rate, pages]) => {
    const count = Math.round(visitors * rate);
    const pageCounts = share(count, pages.map(([p, w]) => [p, w]));
    return {
      name,
      goal,
      count,
      visitors: Math.round(count * 0.82),
      keys: ["hely", "gomb"],
      pages: pageCounts
        .map(([path, c], i) => ({
          path,
          count: c,
          rows: share(c, pages[i][2].map(([hely, gomb, w]) => [`${hely}\u0000${gomb}`, w]))
            .map(([k, n]) => ({ values: k.split("\u0000"), count: n }))
            .filter((r) => r.count > 0)
            .sort((a, b) => b.count - a.count),
        }))
        .filter((p) => p.count > 0)
        .sort((a, b) => b.count - a.count),
    };
  }).sort((a, b) => b.goal - a.goal || b.count - a.count);

  const goals = conversions.filter((c) => c.goal);
  return {
    totals: {
      pageviews,
      visitors,
      converters: Math.round(goals.reduce((s, c) => s + c.visitors, 0) * 0.88),
      conversionClicks: goals.reduce((s, c) => s + c.count, 0),
      interest: conversions.filter((c) => !c.goal).reduce((s, c) => s + c.count, 0),
    },
    daily,
    pages: list(PAGES).map((r) => ({ ...r })),
    referrers: list(REFERRERS),
    countries: list(COUNTRIES),
    devices: list(DEVICES),
    conversions,
  };
}
