import "server-only";
import { isDemoId } from "@/lib/demo/seo-demo";
import { ctaButtonsOf } from "@/lib/seo/cta";
import { rpc } from "@/lib/seo/rpc";
import { googleFilter, odata, query, snapshotValid, warmSnapshot } from "@/lib/vercel-analytics";
import { hasSnapshot } from "./snapshot.js";
import { dailyFromRows, dailyRows, LOOKBACK_DAYS, missingRanges, syncRanges, trafficFromRows } from "./daily-core.js";

// Napi Vercel-forgalom a DB-ben (analytics_daily). A napi szinkron menti a lezárt napokat,
// a SEO-oldal innen olvas; csak hiányzó napnál kér élőben a Verceltől.

const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
// Egy futás legfeljebb ennyi Vercel-kérést indít (óránként 400 a keret); a maradék a következő futásra marad.
const MAX_REQUESTS_PER_RUN = 250;
const REQUESTS_PER_RANGE = 5;
// Egy hiányzó pillanatkép becsült ára: Látogatók-lista 4 kérés.
const BREAKDOWNS_COST = 4;
// SEO „Gombok” szekció ablakonként: 5 kérés (forrás + esemény és esemény×hely, összes és Google).
const CTA_COST = 5;

const projectOf = (site) => ({
  projectId: site.vercel_project_id,
  teamId: site.vercel_team_id,
  conversions: (site.cta_buttons ?? []).filter((name) => typeof name === "string"),
});

// Egy (max. 60 napos) időszak napi sorai: 5 Vercel-kérés.
async function fetchRange(project, start, end) {
  const range = { since: `${start}T00:00:00.000Z`, until: `${end}T23:59:59.000Z` };
  const goals = project.conversions.length ? `eventName in (${project.conversions.map(odata).join(",")})` : null;
  const fromGoogle = await googleFilter(project, range);
  const byDay = (kind, filter) => query(kind, project, { ...range, by: "day", limit: 100, filter });
  const [visits, events, googleVisits, googleEvents] = await Promise.all([
    byDay("visits"),
    byDay("events", goals),
    fromGoogle ? byDay("visits", fromGoogle) : [],
    fromGoogle ? byDay("events", goals ? `${goals} and ${fromGoogle}` : fromGoogle) : [],
  ]);
  return dailyRows(start, end, { visits, googleVisits, events, googleEvents });
}

async function readRows(siteId, start, end) {
  return (await rpc("analytics_read_daily", { p_site: siteId, p_start: start, p_end: end })) ?? [];
}

// Egy site szinkronja: a hiányzó napok (első futáskor 366 nap) és az utolsó 3 nap.
// meter: { left } a még indítható kérések; a kérést indítás előtt vonja le, így hibánál is elszámolja.
async function syncSite(site, today, meter) {
  const project = projectOf(site);
  const first = iso(new Date(`${today}T00:00:00Z`).getTime() - LOOKBACK_DAYS * DAY);
  const yesterday = iso(new Date(`${today}T00:00:00Z`).getTime() - DAY);
  const rows = await readRows(site.site_id, first, yesterday);
  // A ma már frissített napokat a pótló futás nem kéri újra.
  const fresh = rows.filter((row) => String(row.synced_at).slice(0, 10) === today).map((row) => row.day);
  const ranges = syncRanges(rows.map((row) => row.day), today, fresh);
  let days = 0;
  for (const { start, end } of ranges) {
    if (REQUESTS_PER_RANGE > meter.left) return { days, pending: true };
    meter.left -= REQUESTS_PER_RANGE;
    const rows = await fetchRange(project, start, end);
    await rpc("analytics_save_daily", { p_site: site.site_id, p_rows: rows });
    days += rows.length;
  }
  return { days, pending: false };
}

// Egy site hiányzó pillanatképei (Látogatók-listák és Gombok 3-3 ablaka), amíg a keret engedi.
// A meglévő (érvényes) pillanatképet nem kéri újra, így a pótló futás csak a kimaradtat csinálja meg.
async function warmSite(site, today, meter) {
  const project = { ...projectOf(site), siteId: site.site_id };
  // Dinamikus import: a search-trend → traffic → daily körkörös importot kerüli el.
  const { seoListWindows } = await import("@/lib/seo/search-trend");
  const hasCtaButtons = ctaButtonsOf(site).length > 0;
  const jobs = [
    ...(await seoListWindows(site.slug)).flatMap((window) => [
      { kind: "breakdowns", ...window, cost: BREAKDOWNS_COST },
      // Csak ha a manifestben vannak gombok (különben a szekció nem látszik).
      ...(hasCtaButtons ? [{ kind: "cta", ...window, cost: CTA_COST }] : []),
    ]),
  ];
  let pending = false;
  for (const { kind, start, end, cost } of jobs) {
    if (await hasSnapshot(project, kind, start, end, (stored) => snapshotValid(kind, stored))) continue;
    if (cost > meter.left) {
      pending = true;
      continue;
    }
    meter.left -= cost;
    // Cache nélkül (nem a "use cache"-es getterek): a memóriabeli találat nem hagyhatja ki a DB-mentést.
    await warmSnapshot(project, kind, start, end);
  }
  return { pending };
}

// A cron (03:00, pótlás 04:00 és 05:00 UTC). Két kör, site-onként sorban (a Vercel-keret miatt nem párhuzamosan):
// 1. mindenki napi számai (olcsó, a tölcsér és a grafikon ebből megy), 2. a pillanatképek a maradék keretből.
// Ha minden kész, a pótló futás nem kér a Verceltől. A demo oldal kimarad (kamu adat).
export async function runAnalyticsSync(slug = null) {
  const today = new Date().toISOString().slice(0, 10);
  const sites = (await rpc("analytics_list_sites", {})).filter((site) => (!slug || site.slug === slug) && !isDemoId(site.vercel_project_id));
  const results = new Map(sites.map((site) => [site.slug, { slug: site.slug }]));
  const meter = { left: MAX_REQUESTS_PER_RUN };
  let limited = false;
  const fail = (site, error, step) => {
    console.error(`Analitika-szinkron (${site.slug}, ${step}):`, error);
    results.get(site.slug).error = error?.message ?? "ismeretlen hiba";
    // Elfogyott a Vercel-keret: a többit a következő (pótló) futás csinálja.
    if (String(error?.message).includes("429")) limited = true;
  };

  for (const site of sites) {
    if (limited) break;
    try {
      const sync = await syncSite(site, today, meter);
      Object.assign(results.get(site.slug), { days: sync.days, syncPending: sync.pending });
    } catch (error) {
      fail(site, error, "napi számok");
    }
  }
  for (const site of sites) {
    if (limited) break;
    try {
      const warm = await warmSite(site, today, meter);
      results.get(site.slug).warmPending = warm.pending;
    } catch (error) {
      fail(site, error, "pillanatképek");
    }
  }
  return [...results.values()];
}

// Tárolt napi adat; a hiányzó napokat (pl. kimaradt cron) élőben pótolja, csak azokat kéri a Verceltől
// (összefüggő darabonként 5 kérés), és a lezárt napokat el is menti, hogy a következő betöltés már ne kérjen.
// null: nincs siteId (demo, havi riport) vagy a DB nem olvasható → a hívó a régi módon élőben kér.
async function storedRows(project, start, end) {
  if (!project.siteId || isDemoId(project.projectId)) return null;
  let rows;
  try {
    rows = await readRows(project.siteId, start, end);
  } catch (error) {
    console.error("Analitika (DB):", error);
    return null;
  }
  const ranges = missingRanges(rows, start, end);
  if (!ranges.length) return rows;
  const fetched = [];
  for (const range of ranges) fetched.push(...(await fetchRange(project, range.start, range.end)));
  const today = new Date().toISOString().slice(0, 10);
  const closed = fetched.filter((row) => row.day < today);
  if (closed.length) {
    try {
      await rpc("analytics_save_daily", { p_site: project.siteId, p_rows: closed });
    } catch (error) {
      console.error("Analitika (DB mentés):", error);
    }
  }
  return [...rows, ...fetched].sort((a, b) => (a.day < b.day ? -1 : 1));
}

export async function storedTraffic(project, start, end) {
  const rows = await storedRows(project, start, end);
  return rows && trafficFromRows(rows);
}

export async function storedDailyTraffic(project, start, end) {
  const rows = await storedRows(project, start, end);
  return rows && dailyFromRows(rows);
}
