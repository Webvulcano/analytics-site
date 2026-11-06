// Az egységes havi adatcsomag: minden ügyfélnél ugyanaz a forma. A szabályok, a felület és később az AI
// is ebből dolgozik, nem közvetlenül a forrásokból. Tiszta függvények.

export const SNAPSHOT_VERSION = 1;

// Minden blokk azonos kerettel indul. Ami nincs, az "missing", soha nem 0.
const block = (source, data, measuredAt) =>
  data ? { source, status: "ok", measuredAt, ...data } : { source, status: "missing", measuredAt: null };

export function buildSnapshot({ site, period, gsc = null, serp = null, traffic = null, pages = null, now }) {
  return {
    schemaVersion: SNAPSHOT_VERSION,
    site: { slug: site.slug, url: site.site_url ?? null, location: site.location_label ?? null },
    period: { start: period.start, end: period.end },
    search: block("gsc", gsc, now),
    keywords: block("dataforseo", serp && { items: serp.keywords, locationLabel: serp.locationLabel }, serp?.runAt ?? null),
    traffic: block("vercel", traffic, now),
    pages: block("crawl", pages, now),
    profile: block(null, null, null),
  };
}

const present = (section) => (section?.status === "ok" ? section : null);

// A régi riportban { gsc, serp } van, Vercel- és oldaladat nélkül.
function upgrade(data) {
  return {
    schemaVersion: 0,
    search: data?.gsc ? { source: "gsc", status: "ok", ...data.gsc } : { source: "gsc", status: "missing" },
    keywords: data?.serp
      ? { source: "dataforseo", status: "ok", measuredAt: data.serp.runAt, items: data.serp.keywords, locationLabel: data.serp.locationLabel }
      : { source: "dataforseo", status: "missing" },
    traffic: { source: "vercel", status: "missing" },
    pages: { source: "crawl", status: "missing" },
    profile: { source: null, status: "missing" },
  };
}

// A felület ezeket a nézeteket használja. Hiányzó blokknál null.
export function readSnapshot(data) {
  const snapshot = data?.schemaVersion ? data : upgrade(data);
  const keywords = present(snapshot.keywords);
  return {
    snapshot,
    gsc: present(snapshot.search),
    serp: keywords && { keywords: keywords.items, locationLabel: keywords.locationLabel, runAt: keywords.measuredAt },
    traffic: present(snapshot.traffic),
    pages: present(snapshot.pages),
  };
}
