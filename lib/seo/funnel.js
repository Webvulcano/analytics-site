// A SEO-tölcsér két nézetének számítása, a megjelenített szöveg nélküli adatforrásokból.
const GOOGLE_APP = "com.google.android.googlequicksearchbox";

export function isGoogleHost(host) {
  return host === GOOGLE_APP || /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host ?? "");
}

// Arány csak értelmes esetben: nullával nem osztunk, és 100% fölött a két forrás nem összevethető.
function rate(part, whole) {
  if (part === null || whole === null || !whole || part > whole) return null;
  return part / whole;
}

// Az előző hónap csak akkor összevethető, ha a mérés már a hónap első napján futott.
const comparable = (previous, prevStart) => (previous?.measuredFrom === prevStart ? previous : null);

function impressionStep(channels) {
  const sum = (key) => (channels.some((c) => c[key] === null) ? null : channels.reduce((total, c) => total + c[key], 0));
  return {
    key: "impressions",
    label: channels.length === 1 ? `${channels[0].label}-megjelenés` : "Megjelenés",
    value: sum("current"),
    previous: sum("previous"),
  };
}

function funnel({ channels, labels, slice, traffic, previous, showEntryRate }) {
  const top = impressionStep(channels);
  const visitors = traffic ? traffic[slice].visitors : null;
  const clickers = traffic ? traffic[slice].clickers : null;
  return {
    steps: [
      top,
      { key: "visitors", label: labels.visitors, value: visitors, previous: previous ? previous[slice].visitors : null },
      { key: "clicks", label: labels.clicks, value: traffic ? traffic[slice].clicks : null, previous: previous ? previous[slice].clicks : null },
    ],
    entryRate: showEntryRate ? rate(visitors, top.value) : null,
    clickRate: rate(clickers, visitors),
  };
}

// channels: a megjelenést adó csatornák. Új csatorna (pl. Cégprofil) ide kerül, a Google-nézet csak a Google-t számolja.
export function buildFunnels({ gsc, current, previous, period }) {
  const channels = [
    { key: "google", label: "Google", current: gsc?.current.impressions ?? null, previous: gsc?.previous.impressions ?? null },
  ];
  // Hónap közben indult a mérés, ha az első látogatás késői, és az előző hónapban még semmi nem volt.
  const partial = Boolean(current?.measuredFrom && current.measuredFrom > period.start && !previous?.all.visitors);
  const earlier = partial ? null : comparable(previous, period.prevStart);
  const shared = { traffic: current, previous: earlier };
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
