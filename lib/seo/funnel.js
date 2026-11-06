// A SEO-tölcsér két nézetének számítása, a megjelenített szöveg nélküli adatforrásokból.
import { monthsUntil } from "./period.js";

const GOOGLE_APP = "com.google.android.googlequicksearchbox";
const OWN_ADMIN = "analytics.webvulcano.hu";

export function isGoogleHost(host) {
  return host === GOOGLE_APP || /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host ?? "");
}

function sourceLabel(host) {
  if (!host) return "Közvetlen vagy ismeretlen";
  if (host === "Others") return "Egyéb";
  if (isGoogleHost(host)) return "Google";
  if (/(^|\.)bing\.com$/.test(host)) return "Bing";
  if (/(^|\.)facebook\.com$/.test(host)) return "Facebook";
  if (/(^|\.)instagram\.com$/.test(host)) return "Instagram";
  if (/(^|\.)linkedin\.com$|^com\.linkedin\.android$/.test(host)) return "LinkedIn";
  return host;
}

// Gombnyomások forrásonként. A saját admin előnézete nem ügyfél-forrás.
export function groupSources(rows = []) {
  const totals = new Map();
  for (const row of rows) {
    if (row.referrerHostname === OWN_ADMIN || !row.count) continue;
    const label = sourceLabel(row.referrerHostname);
    totals.set(label, (totals.get(label) ?? 0) + row.count);
  }
  return [...totals].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
}

// Arány csak értelmes esetben: nullával nem osztunk, és 100% fölött a két forrás nem összevethető.
function rate(part, whole) {
  if (part === null || whole === null || !whole || part > whole) return null;
  return part / whole;
}

// Az előző hónap csak akkor összevethető, ha a mérés már a hónap első napján futott.
const comparable = (previous, prevStart) => (previous?.measuredFrom === prevStart ? previous : null);

// A mérés első hónapja előtt null (nincs mérés), utána a hiányzó hónap valódi 0.
const firstMonthOf = (monthly) => Object.keys(monthly).filter((month) => monthly[month] > 0).sort()[0] ?? null;
const series = (months, monthly, firstMonth) =>
  months.map((month) => ({ month, value: !monthly || !firstMonth || month < firstMonth ? null : monthly[month] ?? 0 }));

function impressionStep(channels, months) {
  const sum = (key) => (channels.some((c) => c[key] === null) ? null : channels.reduce((total, c) => total + c[key], 0));
  const monthly = {};
  for (const channel of channels) {
    for (const [month, value] of Object.entries(channel.monthly)) monthly[month] = (monthly[month] ?? 0) + value;
  }
  return {
    key: "impressions",
    label: channels.length === 1 ? `${channels[0].label}-megjelenés` : "Megjelenés",
    value: sum("current"),
    previous: sum("previous"),
    series: series(months, monthly, firstMonthOf(monthly)),
  };
}

function funnel({ channels, labels, slice, traffic, previous, history, months, showEntryRate }) {
  const top = impressionStep(channels, months);
  const visitors = traffic ? traffic[slice].visitors : null;
  const clickers = traffic ? traffic[slice].clickers : null;
  const historySeries = (metric) => series(months, history?.[slice][metric], history?.firstMonth);
  return {
    steps: [
      top,
      { key: "visitors", label: labels.visitors, value: visitors, previous: previous ? previous[slice].visitors : null, series: historySeries("visitors") },
      { key: "clicks", label: labels.clicks, value: traffic ? traffic[slice].clicks : null, previous: previous ? previous[slice].clicks : null, series: historySeries("clicks") },
    ],
    entryRate: showEntryRate ? rate(visitors, top.value) : null,
    clickRate: rate(clickers, visitors),
  };
}

// A régebbi riportban nincs havi sor: akkor a riport két hónapja látszik, a többi „nincs mérés”.
function googleMonthly(gsc, period) {
  if (!gsc) return {};
  if (gsc.monthly) return gsc.monthly;
  return { [period.prevStart.slice(0, 7)]: gsc.previous.impressions, [period.start.slice(0, 7)]: gsc.current.impressions };
}

// channels: a megjelenést adó csatornák. Új csatorna (pl. Cégprofil) ide kerül, a Google-nézet csak a Google-t számolja.
export function buildFunnels({ gsc, current, previous, history = null, period }) {
  const channels = [
    { key: "google", label: "Google", current: gsc?.current.impressions ?? null, previous: gsc?.previous.impressions ?? null, monthly: googleMonthly(gsc, period) },
  ];
  // Hónap közben indult a mérés, ha az első látogatás késői, és az előző hónapban még semmi nem volt.
  const partial = Boolean(current?.measuredFrom && current.measuredFrom > period.start && !previous?.all.visitors);
  const earlier = partial ? null : comparable(previous, period.prevStart);

  // A grafikon a riport hónapjáig tart, és az első mért hónapnál kezdődik, így nincs fölösleges üres sáv.
  const reportMonth = period.start.slice(0, 7);
  const firsts = [...channels.map((c) => firstMonthOf(c.monthly)), history?.firstMonth].filter(Boolean);
  const earliest = firsts.sort()[0] ?? reportMonth;
  const months = monthsUntil(reportMonth).filter((month) => month >= earliest);

  const shared = { traffic: current, previous: earlier, history, months };
  return {
    partialFrom: partial ? current.measuredFrom : null,
    hasTraffic: Boolean(current),
    google: funnel({
      ...shared,
      channels: channels.filter((c) => c.key === "google"),
      labels: { visitors: "Látogató a Google-ből", clicks: "Gombnyomás a Google-ből" },
      slice: "google",
      showEntryRate: !partial,
    }),
    total: funnel({
      ...shared,
      channels,
      labels: { visitors: "Összes látogató", clicks: "Összes gombnyomás" },
      slice: "all",
      showEntryRate: false, // A látogatók más forrásból is jönnek, a megjelenéshez mért arány félrevezető lenne.
    }),
  };
}
