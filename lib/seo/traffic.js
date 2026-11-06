import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { odata, query } from "@/lib/vercel-analytics";
import { isGoogleHost } from "./funnel.js";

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

  const range = { since: `${start}T00:00:00.000Z`, until: `${end}T23:59:59.000Z`, limit: 100 };
  const visits = (by, filter) => query("visits", project, { ...range, by, filter });
  const events = (filter) => query("events", project, { ...range, by: "environment", filter });

  const goals = project.conversions.length ? `eventName in (${project.conversions.map(odata).join(",")})` : null;
  const [allVisits, days, referrers, allEvents, eventSources, pageVisits, pageEvents] = await Promise.all([
    visits("environment"),
    visits("day"),
    visits("referrerHostname"),
    events(goals),
    query("events", project, { ...range, by: "referrerHostname", filter: goals }),
    visits("requestPath"),
    query("events", project, { ...range, by: "requestPath", filter: goals }),
  ]);

  const hosts = referrers.map((row) => row.referrerHostname).filter(isGoogleHost);
  const fromGoogle = hosts.length ? `referrerHostname in (${hosts.map(odata).join(",")})` : null;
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
    sources: eventSources,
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
  const hosts = referrers.map((row) => row.referrerHostname).filter(isGoogleHost);
  const fromGoogle = hosts.length ? `referrerHostname in (${hosts.map(odata).join(",")})` : null;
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
