import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { demoProjectId, demoVariant, fakeGscDaily, isDemoId } from "@/lib/demo/seo-demo";
import { getGscDaily } from "./gsc.js";
import { rpc } from "./rpc.js";
import { getSeoDailyTraffic, getSeoTraffic } from "./traffic.js";
import { fillDays, funnelWindows, TREND_RANGES, trendStart, withTraffic } from "./trend.js";

// Élő Search Console-lekérés a SEO-oldal grafikonjához, 12 óráig tárolva. A Google 2–3 nappal késik,
// ennél sűrűbb frissítés nem ad új adatot. A property a seo_settings-ben van, amit a tag RLS-sel nem olvas,
// ezért a cron író RPC-je adja (csak szerveren fut). A hívó előtte a requireSite-tal ellenőrzi a jogosultságot.
const VERCEL_MAX_DAYS = 365;

// variant: csak a demo oldalon (a demo-kapcsoló), máshol null.
export async function getSearchTrend(slug, variant = null) {
  "use cache";
  cacheLife({ stale: 3600, revalidate: 43200, expire: 86400 });
  cacheTag(`gsc:${slug}`);

  const sites = await rpc("seo_list_sites", {});
  const property = sites.find((site) => site.slug === slug)?.gsc_property;
  if (!property) return null;
  const today = new Date().toISOString().slice(0, 10);
  const start = trendStart(today);
  if (isDemoId(property)) return fillDays(fakeGscDaily(demoVariant(demoProjectId(variant)), start, today), start);
  return fillDays(await getGscDaily(property, start, today), start);
}

// A tölcsér élő adatai mindhárom időszakra: a Google-oldal a grafikon napi adatából, a látogató és a
// gombnyomás a Vercelből, ugyanarra az ablakra és az előtte lévő, ugyanolyan hosszúra. Egy forrás hibája
// csak a saját részét üríti ki. A Vercel 366 napnál régebbit nem ad: az 1 éves előző ablak üres.
// A Vercel 366 napnál régebbit nem ad: az 1 éves ablak eleje ehhez igazodik.
function vercelWindowOf(current) {
  if (!current) return null;
  const vercelLimit = new Date(Date.now() - VERCEL_MAX_DAYS * 86400000).toISOString().slice(0, 10);
  return { start: current.start < vercelLimit ? vercelLimit : current.start, end: current.end };
}

// A SEO-oldal Látogatók-listáinak ablakai (ugyanazok, mint a tölcséré) – a reggeli cron ezekre készít pillanatképet.
export async function seoListWindows(slug) {
  let days = null;
  try {
    days = await getSearchTrend(slug);
  } catch (error) {
    console.error("SEO-listák ablaka (Google):", error);
  }
  const today = new Date().toISOString().slice(0, 10);
  return Object.values(TREND_RANGES).map((range) => vercelWindowOf(funnelWindows(days, today, range.days).current)).filter(Boolean);
}

async function liveWindow(days, project, length, today) {
  const { current, previous, hasSearch } = funnelWindows(days, today, length);
  const gsc = hasSearch && current
    ? { current: { impressions: current.impressions, clicks: current.clicks }, previous: previous && { impressions: previous.impressions, clicks: previous.clicks } }
    : null;
  const vercelLimit = new Date(Date.now() - VERCEL_MAX_DAYS * 86400000).toISOString().slice(0, 10);
  const prevVercel = previous && previous.start >= vercelLimit ? previous : null;
  const vercelWindow = vercelWindowOf(current);
  let traffic = null;
  if (project && current) {
    try {
      const [now, before] = await Promise.all([
        getSeoTraffic(project, vercelWindow.start, vercelWindow.end),
        prevVercel ? getSeoTraffic(project, prevVercel.start, prevVercel.end) : null,
      ]);
      traffic = { current: now, previous: before };
    } catch (error) {
      console.error("SEO tölcsér (Vercel):", error);
    }
  }
  return { window: current, previousWindow: previous, vercelWindow, gsc, traffic };
}

const variantOf = (project) => (isDemoId(project?.projectId) ? demoVariant(project.projectId) : null);

export async function getLiveFunnel(slug, project) {
  let days = null;
  try {
    days = await getSearchTrend(slug, variantOf(project));
  } catch (error) {
    console.error("SEO tölcsér (Google):", error);
  }
  const today = new Date().toISOString().slice(0, 10);
  const keys = Object.keys(TREND_RANGES);
  const results = await Promise.all(keys.map((key) => liveWindow(days, project, TREND_RANGES[key].days, today)));
  return Object.fromEntries(keys.map((key, i) => [key, results[i]]));
}

// A grafikon napjai a Vercel napi adatával (látogató, gombnyomás) kiegészítve. A Vercel 366 napnál régebbit nem ad:
// az ennél korábbi napok null (nincs mérés). Vercel-hiba esetén a grafikon a gombnyomás nélkül is megjelenik.
export async function getSearchTrendWithTraffic(slug, project) {
  const days = await getSearchTrend(slug, variantOf(project));
  if (!days?.length || !project) return days && withTraffic(days, null);
  const end = days[days.length - 1].date;
  const limit = new Date(Date.now() - VERCEL_MAX_DAYS * 86400000).toISOString().slice(0, 10);
  const start = days[0].date > limit ? days[0].date : limit;
  try {
    const vercel = await getSeoDailyTraffic(project, start, end);
    const from = vercel.measuredFrom && vercel.measuredFrom > start ? vercel.measuredFrom : start;
    return withTraffic(days, { ...vercel, measuredFrom: vercel.measuredFrom ? from : null });
  } catch (error) {
    console.error("SEO grafikon (Vercel):", error);
    return withTraffic(days, null);
  }
}
