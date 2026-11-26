import { Suspense } from "react";
import { requireSite } from "@/lib/dal";
import { getVercelAnalytics, parseRange } from "@/lib/vercel-analytics";
import { RangeTabs } from "@/components/analytics/Dashboard";
import AnalyticsView from "@/components/analytics/AnalyticsView";

export const metadata = { title: "Analitika" };

export default async function AnalyticsPage({ params, searchParams }) {
  const [{ site: slug }, { range }] = await Promise.all([params, searchParams]);
  const { site } = await requireSite(slug);
  const rangeKey = parseRange(range);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Analitika</h1>
          <p className="mt-1 text-sm text-zinc-500">Látogatók és konverziók a weboldalon, tegnapig (naponta reggel frissül)</p>
        </div>
        {site.vercel_project_id && <RangeTabs slug={site.slug} active={rangeKey} />}
      </div>

      {site.vercel_project_id ? (
        <Suspense key={rangeKey} fallback={<DashboardSkeleton />}>
          <AnalyticsData
            project={{
              // siteId: az adat a DB-pillanatképből jön (tegnapig, a reggeli cron készíti el).
              siteId: site.id,
              projectId: site.vercel_project_id,
              teamId: site.vercel_team_id,
              conversions: (site.cta_buttons ?? []).filter((c) => typeof c === "string"),
            }}
            rangeKey={rangeKey}
          />
        </Suspense>
      ) : (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900">
          Az analitika még nincs bekötve ehhez a weboldalhoz.
        </div>
      )}
    </div>
  );
}

async function AnalyticsData({ project, rangeKey }) {
  let data;
  try {
    data = await getVercelAnalytics(project, rangeKey, new Date().toISOString().slice(0, 10));
  } catch (err) {
    console.error("Vercel analytics:", err);
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
        Az analitika most nem elérhető. Próbáld újra pár perc múlva.
      </div>
    );
  }

  return <AnalyticsView data={data} rangeKey={rangeKey} />;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-40 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
    </div>
  );
}
