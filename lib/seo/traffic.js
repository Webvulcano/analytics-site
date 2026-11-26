import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { googleFilter, googleFilterFrom, odata, query, queryByDay } from "@/lib/vercel-analytics";
import { storedDailyTraffic, storedTraffic } from "@/lib/analytics/daily";

const sumRows = (rows) => ({
  visitors: rows.reduce((total, row) => total + row.visitors, 0),
  clicks: rows.reduce((total, row) => total + (row.count ?? 0), 0),
});

// Látogatók és CTA-kattintások egy időszakra, minden forrásból és csak a Google-ből.
// A Vercel a kattintást annak a látogatásnak a forrásához köti, amelyből érkezett.
export async function getSeoTraffic(project, start, end) {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 });
  cacheTag(`va:${project.projectId}`);

  // A lezárt napok a DB-ből (napi szinkron); élőben csak akkor, ha valamelyik nap hiányzik.
  const stored = await storedTraffic(project, start, end);
  if (stored) return stored;

  const range = { since: `${start}T00:00:00.000Z`, until: `${end}T23:59:59.000Z`, limit: 100 };
  const visits = (by, filter) => query("visits", project, { ...range, by, filter });
  const events = (filter) => query("events", project, { ...range, by: "environment", filter });

  const goals = project.conversions.length ? `eventName in (${project.conversions.map(odata).join(",")})` : null;
  const [allVisits, days, referrers, allEvents, pageVisits, pageEvents] = await Promise.all([
    visits("environment"),
    queryByDay("visits", project, start, end),
    visits("referrerHostname"),
    events(goals),
    visits("requestPath"),
    query("events", project, { ...range, by: "requestPath", filter: goals }),
  ]);

  const fromGoogle = googleFilterFrom(referrers);
  const [googleVisits, googleEvents] = fromGoogle
    ? await Promise.all([
        visits("environment", fromGoogle),
        events(goals ? `${goals} and ${fromGoogle}` : fromGoogle),
      ])
    : [[], []];

  const slice = (visitRows, eventRows) => {
    const clicks = sumRows(eventRows);
    return { visitors: sumRows(visitRows).visitors, clicks: clicks.clicks, clickers: clicks.visitors };
  };
  const measured = days.filter((day) => day.pageviews > 0).map((day) => day.timestamp.slice(0, 10)).sort();

  return {
    all: slice(allVisits, allEvents),
    google: slice(googleVisits, googleEvents),
    measuredFrom: measured[0] ?? null,
    pages: pageVisits.map((page) => ({
      path: page.requestPath,
      visitors: page.visitors,
      clickers: pageEvents.find((row) => row.requestPath === page.requestPath)?.visitors ?? 0,
    })),
  };
}

const byMonth = (rows, field) =>
  Object.fromEntries(rows.map((row) => [row.timestamp.slice(0, 7), row[field] ?? 0]));

// Havi sorozatok a grafikonhoz, minden forrásból és csak a Google-ből.
export async function getSeoHistory(project, start, end) {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 });
  cacheTag(`va:${project.projectId}`);

  const range = { since: `${start}T00:00:00.000Z`, until: `${end}T23:59:59.000Z`, limit: 100 };
  const monthly = (kind, filter) => query(kind, project, { ...range, by: "month", filter });
  const goals = project.conversions.length ? `eventName in (${project.conversions.map(odata).join(",")})` : null;

  const [allVisits, allEvents, referrers] = await Promise.all([
    monthly("visits"),
    monthly("events", goals),
    query("visits", project, { ...range, by: "referrerHostname" }),
  ]);
  const fromGoogle = googleFilterFrom(referrers);
  const [googleVisits, googleEvents] = fromGoogle
    ? await Promise.all([monthly("visits", fromGoogle), monthly("events", goals ? `${goals} and ${fromGoogle}` : fromGoogle)])
    : [[], []];

  const measured = allVisits.filter((row) => row.visitors > 0).map((row) => row.timestamp.slice(0, 7)).sort();
  return {
    firstMonth: measured[0] ?? null,
    all: { visitors: byMonth(allVisits, "visitors"), clicks: byMonth(allEvents, "count") },
    google: { visitors: byMonth(googleVisits, "visitors"), clicks: byMonth(googleEvents, "count") },
  };
}

// Napi Vercel-adat a SEO-grafikonhoz: összes látogató, összes gombnyomás és a Google-ből jött gombnyomás.
// measuredFrom: az első nap, amikor volt látogatás; előtte nincs mérés (a grafikon nem nullát mutat).
// A Vercel Pro legfeljebb 366 napra enged vissza.
export async function getSeoDailyTraffic(project, start, end) {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 });
  cacheTag(`va:${project.projectId}`);

  const stored = await storedDailyTraffic(project, start, end);
  if (stored) return stored;

  const goals = project.conversions.length ? `eventName in (${project.conversions.map(odata).join(",")})` : null;
  const byDay = (kind, filter) => queryByDay(kind, project, start, end, filter);
  const [days, allEvents, fromGoogle] = await Promise.all([
    byDay("visits"),
    byDay("events", goals),
    googleFilter(project, { since: `${start}T00:00:00.000Z`, until: `${end}T23:59:59.000Z` }),
  ]);
  const googleEvents = fromGoogle ? await byDay("events", goals ? `${goals} and ${fromGoogle}` : fromGoogle) : [];
  const measured = days.filter((day) => day.pageviews > 0).map((day) => day.timestamp.slice(0, 10)).sort();
  const perDay = (rows, field) => Object.fromEntries(rows.map((row) => [row.timestamp.slice(0, 10), row[field] ?? 0]));
  return {
    measuredFrom: measured[0] ?? null,
    visitors: perDay(days, "visitors"),
    clicks: perDay(allEvents, "count"),
    googleClicks: perDay(googleEvents, "count"),
  };
}
