import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { demoVariant, fakeVercelQuery, isDemoId } from "@/lib/demo/seo-demo";
import { closedSnapshot } from "@/lib/analytics/snapshot";
import { countsByEvent } from "@/lib/seo/cta";
import { isGoogleHost } from "@/lib/seo/funnel";
import { dayChunks } from "@/lib/analytics/daily-core";

// Vercel Web Analytics (REST API) for the Analitika (keresés + forgalom) page. The token stays on the server
// (VERCEL_API_TOKEN): the browser only ever gets the aggregated numbers.
// Endpoints: /v1/query/web-analytics/{visits|events}/aggregate — `by` max 2 dimensions,
// default filter = production only, `limit` caps groups (the rest → "Others").

const API = "https://api.vercel.com/v1/query/web-analytics";

export async function query(kind, { projectId, teamId }, params) {
  // Demo oldal (automoso-demo): kamu adat a valódi API helyett.
  if (isDemoId(projectId)) return fakeVercelQuery(kind, demoVariant(projectId), params);
  const token = process.env.VERCEL_API_TOKEN;
  if (!token) throw new Error("VERCEL_API_TOKEN nincs beállítva");
  const qs = new URLSearchParams({ projectId });
  if (teamId) qs.set("teamId", teamId);
  for (const [key, value] of Object.entries(params)) {
    for (const v of [value].flat()) if (v != null) qs.append(key, String(v));
  }
  const res = await fetch(`${API}/${kind}/aggregate?${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(`Vercel API ${res.status}: ${body?.error?.message ?? res.statusText}`);
  }
  return (await res.json()).data ?? [];
}

// OData string literal: quotes doubled.
export const odata = (s) => `'${String(s).replaceAll("'", "''")}'`;

// Google-forrás szűrő a referrer-sorokból (by: referrerHostname): OData filter, vagy null, ha nem jött senki a Google-ből.
export function googleFilterFrom(referrers) {
  const hosts = referrers.map((row) => row.referrerHostname).filter(isGoogleHost);
  return hosts.length ? `referrerHostname in (${hosts.map(odata).join(",")})` : null;
}

// Ugyanez egy időszakra (1 Vercel-kérés). range: { since, until }.
export async function googleFilter(project, range) {
  return googleFilterFrom(await query("visits", project, { ...range, by: "referrerHostname", limit: 100 }));
}

// Napi bontás (by: day) egy időszakra: a Vercel kérésenként max. 62 napot ad, ezért darabokban kérjük.
export async function queryByDay(kind, project, start, end, filter) {
  const parts = await Promise.all(dayChunks(start, end).map((range) => query(kind, project, { ...range, by: "day", limit: 100, filter })));
  return parts.flat();
}

const list = (rows, key) =>
  rows.map((r) => ({ label: r[key], value: r.pageviews, visitors: r.visitors })).sort((a, b) => b.value - a.value);

// Pages, referrers, countries, devices for an explicit date range (SEO page: the funnel's 30-day window).
export async function getVercelBreakdowns(project, start, end) {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 });
  cacheTag(`va:${project.projectId}`);

  // Lezárt ablak (a SEO-oldalon a vége a Google utolsó adatnapja): egyszer kérjük le, utána a DB-ből.
  return warmSnapshot(project, "breakdowns", start, end);
}

async function breakdownsForRange(project, start, end) {
  const range = { since: `${start}T00:00:00.000Z`, until: `${end}T23:59:59.000Z`, limit: 10 };
  const visits = (by) => query("visits", project, { ...range, by });
  const [pages, referrers, countries, devices] = await Promise.all([
    visits("requestPath"),
    visits("referrerHostname"),
    visits("country"),
    visits("deviceType"),
  ]);
  return {
    pages: list(pages, "requestPath"),
    referrers: list(referrers, "referrerHostname"),
    countries: list(countries, "country"),
    devices: list(devices, "deviceType"),
  };
}

// SEO-oldal „Gombok” szekciója: eseménynév szerinti darabszám egy ablakra, összesen és csak a Google-ből.
// Minden eseményt elment (nem csak a mostani gombokat), így a gomblista változása nem teszi elavulttá a pillanatképet.
// 3 Vercel-kérés; lezárt ablaknál egyszer, utána a DB-ből (a reggeli cron előre elkészíti).
export async function getCtaClicks(project, start, end) {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 });
  cacheTag(`va:${project.projectId}`);

  return warmSnapshot(project, "cta", start, end);
}

// v2: esemény@hely kulcsok is (a v1-es, csak eseménynév szerinti pillanatképet újraszámolja).
async function ctaClicksForRange(project, start, end) {
  const range = { since: `${start}T00:00:00.000Z`, until: `${end}T23:59:59.000Z`, limit: 100 };
  const fromGoogle = await googleFilter(project, range);
  // Eseménynév szerint + eseménynév × hely szerint (a hely nélküli sor, pl. a form, csak az előbbiben számít).
  const counts = async (filter) => {
    const params = filter ? { ...range, filter } : range;
    const [byName, byPlace] = await Promise.all([
      query("events", project, { ...params, by: "eventName" }),
      query("events", project, { ...params, by: ["eventName", "eventData/hely"] }),
    ]);
    return { ...countsByEvent(byPlace.filter((row) => row["eventData/hely"])), ...countsByEvent(byName) };
  };
  const [all, google] = await Promise.all([
    counts(null),
    fromGoogle ? counts(fromGoogle) : {},
  ]);
  return { v: 2, all, google };
}

// Egy gombsor nyomásai aloldalanként (melyik oldalon nyomták), a SEO-oldal CTA-listájához. Csak lekéréskor
// (a kiválasztott sorra), rövid cache-sel. button: ctaButtonsOf eleme (az esemény és a helyek onnan jönnek).
// google: csak a Google-ből érkezők nyomásai (ugyanaz a szűrés, mint a getCtaClicks google-számainál).
export async function getCtaPages(project, button, start, end, google = false) {
  "use cache";
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  cacheTag(`va:${project.projectId}`);

  const places = button.places ?? [];
  const range = { since: `${start}T00:00:00.000Z`, until: `${end}T23:59:59.000Z` };
  let filter = `eventName eq ${odata(button.event)}${places.length ? ` and eventData/hely in (${places.map(odata).join(",")})` : ""}`;
  if (google) {
    const fromGoogle = await googleFilter(project, range);
    if (!fromGoogle) return [];
    filter += ` and ${fromGoogle}`;
  }
  const rows = await query("events", project, {
    ...range,
    by: "requestPath",
    limit: 20,
    filter,
  });
  return rows
    .filter((row) => row.requestPath && row.requestPath !== "Others" && row.count > 0)
    .map((row) => ({ path: row.requestPath, count: row.count }))
    .sort((a, b) => b.count - a.count);
}

// Pillanatkép-fajták: mit számol élőben, és a tárolt adat még a mostani formátumú-e.
const SNAPSHOT_KINDS = {
  breakdowns: { compute: (project, start, end) => breakdownsForRange(project, start, end) },
  cta: { compute: (project, start, end) => ctaClicksForRange(project, start, end), valid: (stored) => stored?.v === 2 },
};

// Egy lezárt ablak pillanatképe (DB-ből, vagy élőben számolva és elmentve). Cache nélkül: a reggeli cron ezt hívja,
// így a memóriabeli "use cache"-találat nem hagyja ki a mentést.
export function warmSnapshot(project, kind, start, end) {
  const { compute, valid } = SNAPSHOT_KINDS[kind];
  return closedSnapshot(project, kind, start, end, () => compute(project, start, end), valid);
}

// A tárolt pillanatkép érvényes-e (a cron ezzel dönti el, kell-e újra számolni).
export function snapshotValid(kind, stored) {
  return Boolean(stored) && (SNAPSHOT_KINDS[kind].valid?.(stored) ?? true);
}
