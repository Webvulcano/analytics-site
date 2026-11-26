// A SEO-tölcsér két nézetének számítása, a megjelenített szöveg nélküli adatforrásokból.
import { monthsUntil } from "./period.js";

const GOOGLE_APP = "com.google.android.googlequicksearchbox";

export function isGoogleHost(host) {
  return host === GOOGLE_APP || /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host ?? "");
}

// Arány csak értelmes esetben: nullával nem osztunk, és 100% fölött a két forrás nem összevethető.
function rate(part, whole) {
  if (part === null || whole === null || !whole || part > whole) return null;
  return part / whole;
}

// Az előző időszak csak akkor összevethető, ha a mérés már az első napján futott. Kis forgalomnál az első nap
// lehet látogató nélküli: ilyenkor az számít, hogy a mérés egy korábbi hónapban indult-e (history.firstMonth).
const comparable = (previous, prevStart, history) => {
  if (!previous || !prevStart) return null;
  if (previous.measuredFrom === prevStart) return previous;
  return history?.firstMonth && history.firstMonth < prevStart.slice(0, 7) ? previous : null;
};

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

// searchVisitors: a Google-nézetben a látogató a Search Console kattintása (1 évre visszamenőleg is van adat).
// A gombnyomás mindig a Vercelből jön; a „nyomott gombot” arány a Vercel saját látogatóihoz mér, nem a GSC-hez,
// mert a két forrás nem ugyanazt a csoportot számolja. vercel: true jelöli a Vercel-lépéseket (hiányos mérésnél „Nincs adat”).
function funnel({ channels, labels, slice, traffic, previous, history, months, showEntryRate, searchVisitors = null }) {
  const top = impressionStep(channels, months);
  const vercelVisitors = traffic ? traffic[slice].visitors : null;
  const clickers = traffic ? traffic[slice].clickers : null;
  const historySeries = (metric) => series(months, history?.[slice][metric], history?.firstMonth);
  const visitorsStep = searchVisitors
    ? {
        key: "visitors",
        label: labels.visitors,
        value: searchVisitors.current,
        previous: searchVisitors.previous,
        series: series(months, searchVisitors.monthly, firstMonthOf(searchVisitors.monthly ?? {})),
        vercel: false,
      }
    : { key: "visitors", label: labels.visitors, value: vercelVisitors, previous: previous ? previous[slice].visitors : null, series: historySeries("visitors"), vercel: true };
  return {
    steps: [
      top,
      visitorsStep,
      { key: "clicks", label: labels.clicks, value: traffic ? traffic[slice].clicks : null, previous: previous ? previous[slice].clicks : null, series: historySeries("clicks"), vercel: true },
    ],
    entryRate: showEntryRate ? rate(visitorsStep.value, top.value) : null,
    clickRate: rate(clickers, vercelVisitors),
  };
}

// A régebbi riportban nincs havi sor: akkor a riport két hónapja látszik, a többi „nincs mérés”.
function googleMonthly(gsc, period) {
  if (!gsc) return {};
  if (gsc.monthly) return gsc.monthly;
  return { [period.prevStart.slice(0, 7)]: gsc.previous.impressions, [period.start.slice(0, 7)]: gsc.current.impressions };
}

// channels: a megjelenést adó csatornák. Új csatorna (pl. Cégprofil) ide kerül, a Google-nézet csak a Google-t számolja.
// period: a tölcsér ablaka (start, prevStart). seriesMonth: a havi sorozatok utolsó hónapja, alapból a period hónapja.
export function buildFunnels({ gsc, current, previous, history = null, period, seriesMonth = null }) {
  const channels = [
    { key: "google", label: "Google", current: gsc?.current.impressions ?? null, previous: gsc?.previous?.impressions ?? null, monthly: googleMonthly(gsc, period) },
  ];
  // Hónap közben indult a mérés, ha az első látogatás késői, és az előző hónapban még semmi nem volt.
  const partial = Boolean(current?.measuredFrom && current.measuredFrom > period.start && !previous?.all.visitors);
  const earlier = partial ? null : comparable(previous, period.prevStart, history);

  // A grafikon a riport hónapjáig tart, és az első mért hónapnál kezdődik, így nincs fölösleges üres sáv.
  const reportMonth = seriesMonth ?? period.start.slice(0, 7);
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
      showEntryRate: true,
      searchVisitors: gsc
        ? { current: gsc.current.clicks ?? null, previous: gsc.previous?.clicks ?? null, monthly: gsc.monthlyClicks ?? null }
        : null,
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
