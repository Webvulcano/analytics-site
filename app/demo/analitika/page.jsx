import { Suspense } from "react";
import { connection } from "next/server";
import { RangeTabs } from "@/components/analytics/Dashboard";
import AnalyticsView from "@/components/analytics/AnalyticsView";
import { getDemoAnalytics } from "@/lib/demo-analytics";
import { parseRange } from "@/lib/vercel-analytics";

export const metadata = { title: "Analitika (demó)" };

export default function DemoAnalyticsPage({ searchParams }) {
  return (
    <Suspense>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }) {
  await connection();
  const { range } = await searchParams;
  const rangeKey = parseRange(range);
  const data = getDemoAnalytics(rangeKey, new Date().toISOString().slice(0, 10));

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Analitika</h1>
          <p className="mt-1 text-sm text-zinc-500">Látogatók és konverziók a weboldalon</p>
        </div>
        <RangeTabs slug="demo" active={rangeKey} />
      </div>
      <AnalyticsView data={data} rangeKey={rangeKey} footer="Demó: kitalált adatok, nem valódi látogatók." />
    </div>
  );
}
