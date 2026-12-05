import Link from "next/link";
import { Suspense } from "react";
import AnalyticsTour from "./AnalyticsTour";
import { requireSite } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
// Checklista ideiglenesen kikapcsolva (2026-11-18)
// import { checklistView } from "@/lib/seo/checks";
import { belowImpressionTarget, FUNNEL_LOCK_TEXT, growthNote, mapsBand, opportunityCards, rankBand, TARGET_IMPRESSIONS } from "@/lib/seo/copy";
import { buildFunnels } from "@/lib/seo/funnel";
import { reportPeriod } from "@/lib/seo/period";
import { getLiveFunnel, getSearchTrendWithTraffic } from "@/lib/seo/search-trend";
import { getCtaClicks, getVercelBreakdowns } from "@/lib/vercel-analytics";
import { ctaButtonsOf } from "@/lib/seo/cta";
import { frameUrl } from "@/lib/site-env";
import { BreakdownCards } from "@/components/analytics/BreakdownCards";
import { readSnapshot } from "@/lib/seo/snapshot";
import { DEFAULT_DEMO_VARIANT, DEMO_VARIANTS, demoProjectId, fakeMonthlySnapshot, isDemoId } from "@/lib/demo/seo-demo";
import { compareMilestone } from "@/lib/seo/stats";
import { addSeoMilestone, deleteSeoMilestone, publishSeoReport } from "./actions";
// import { SeoChecklist } from "./SeoChecklist";
import { KEYWORD_SECTION_SITES, keywordView } from "@/lib/seo/keywords";
import { readKeywordMonthly, readKeywordSnapshots } from "@/lib/seo/keyword-sync";
import { monthlyPositionView } from "@/lib/seo/monthly";
import { TREND_RANGES } from "@/lib/seo/trend";
import { CtaPreview } from "./CtaPreview";
import { KeywordList } from "./KeywordList";
import { MonthlyPositions } from "./MonthlyPositions";
import { FunnelViewBar, FunnelViewProvider, RangePanes } from "./FunnelView";
import { SearchTrendChart } from "./SearchTrendChart";
import { SeoFunnel } from "./SeoFunnel";

export const metadata = { title: "Analitika" };

const CARD = "rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
// Ennél kevesebb nem márkás keresésből nem érdemes listát mutatni: a Google kis forgalomnál a legtöbbet elrejti.
const MIN_QUERIES_TO_SHOW = 5;
const KEYWORDS_SHOWN = 5;
// Ideiglenesen csak a tölcsér látszik. true: visszajön a növekedési mondat, a helyezések, a keresések és a javaslatok.
const SHOW_DETAILS = false;

const nf = new Intl.NumberFormat("hu-HU");
const dateFmt = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long", day: "numeric", timeZone: "Europe/Budapest" });

export default async function AnalyticsPage({ params, searchParams }) {
  const [{ site: slug }, { demo }] = await Promise.all([params, searchParams]);
  const { site } = await requireSite(slug);
  // Demo oldal (automoso-demo): kamu adat, a felső kapcsoló választja a változatot.
  const variant = isDemoId(site.vercel_project_id) ? (DEMO_VARIANTS[demo] ? demo : DEFAULT_DEMO_VARIANT) : null;
  const supabase = await createClient();
  const [{ data: report, error }, { data: isAdmin }] = await Promise.all([
    supabase
      .from("seo_reports")
      .select("id, period_start, status, error, data, findings, tasks, published_at")
      .eq("site_id", site.id)
      .order("period_start", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.rpc("seo_is_superadmin"),
  ]);
  if (error) console.error("SEO riport:", error);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold">Analitika</h1>
            <AnalyticsTour />
          </div>
          <p className="mt-1 text-sm text-zinc-500">Hogyan találnak meg a Google-ben, és mit csinálnak a weboldalon</p>
        </div>
        {/* Kulcsszavak kezelése gomb ideiglenesen kikapcsolva (2026-11-18)
        {isAdmin === true && (
          <Link href={`/${site.slug}/analitika/kulcsszavak`} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
            Kulcsszavak kezelése
          </Link>
        )} */}
      </div>

      {variant && <DemoSwitch slug={site.slug} active={variant} />}

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          A riport most nem elérhető. Próbáld újra pár perc múlva.
        </div>
      ) : (
        <Report site={site} report={report} variant={variant} />
      )}
    </div>
  );
}

// Az előző naptári hónap (YYYY-MM): riport nélkül eddig tartanak a havi sorozatok.
const lastMonth = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
};

// Az oldal mindig látszik: a tölcsér, a grafikon, a gombok és a listák élő adatból mennek. A havi riport
// (ha van és az ügyfél láthatja: közzétett, vagy superadmin) csak a havi sorozatokat (popupok, mérföldkövek) adja.
function Report({ site, report, variant }) {
  const failed = report?.status === "failed";
  const snapshot = report && !failed ? readSnapshot(report.data) : null;
  const serp = snapshot?.serp ?? null;
  const reportMonth = report ? report.period_start.slice(0, 7) : lastMonth();
  // A demo havi sorozatai a kiválasztott változatból, hogy a popupok a tölcsérrel egyezzenek.
  // A riport többi mezője (pl. current/previous) marad, csak a sorozatok cserélődnek.
  const fake = variant && fakeMonthlySnapshot(variant, reportMonth, (site.cta_buttons ?? []).filter((c) => typeof c === "string"));
  const gsc = fake ? { ...snapshot?.gsc, ...fake.gsc } : snapshot?.gsc ?? null;
  const traffic = fake ? { ...snapshot?.traffic, ...fake.traffic } : snapshot?.traffic ?? null;
  return (
    <div className="space-y-6">
      {report && !report.published_at && <DraftNotice slug={site.slug} report={report} failed={failed} />}
      <Overview site={site} reportMonth={reportMonth} gsc={gsc} serp={serp} traffic={traffic} variant={variant} />
      {SHOW_DETAILS && (
        <>
          {serp && <GoogleRanking serp={serp} />}
          {serp && <BusinessProfile serp={serp} />}
          {gsc?.queries?.length >= MIN_QUERIES_TO_SHOW && <Queries queries={gsc.queries} />}
          <Opportunities findings={report?.findings} keywords={serp?.keywords} />
          <p className="text-xs text-zinc-500">
            Forrás: Google Search Console, Vercel Web Analytics és Google-találatok lekérdezése. A találati sorrend naponta változik, ezért a helyezések tájékoztató jellegűek, konkrét helyezést senki nem tud garantálni.
          </p>
        </>
      )}
    </div>
  );
}

// A vázlatot az RLS miatt csak a superadmin látja, így a gombot sem kell külön védeni a felületen.
function DraftNotice({ slug, report, failed }) {
  const publish = publishSeoReport.bind(null, slug, report.id);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
      <div>
        <p className="font-medium">{failed ? "A havi riport nem készült el." : "Vázlat: a havi riportot (havi sorozatok, mérföldkövek adatai) az ügyfél még nem látja."}</p>
        {report.error && <p className="mt-1">{report.error}</p>}
      </div>
      {!failed && (
        <form action={publish}>
          <button type="submit" className="rounded-lg bg-zinc-900 px-3 py-2 font-medium text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200">
            Közzététel
          </button>
        </form>
      )}
    </div>
  );
}

// Csak a demo oldalon: a kamu adat változatai, hogy minden nézet kipróbálható legyen.
function DemoSwitch({ slug, active }) {
  return (
    <nav aria-label="Demo adat" className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50 p-2 text-sm dark:border-amber-800 dark:bg-amber-950">
      <span className="px-1 font-medium text-amber-900 dark:text-amber-200">Demo adat:</span>
      {Object.entries(DEMO_VARIANTS).map(([key, item]) => (
        <Link
          key={key}
          href={`/${slug}/analitika?demo=${key}`}
          aria-current={key === active ? "page" : undefined}
          className={`rounded-md px-3 py-1 font-medium ${key === active ? "bg-amber-900 text-white dark:bg-amber-200 dark:text-amber-950" : "text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900"}`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

function Section({ title, subtitle, tour, children }) {
  return (
    <section className="space-y-3" data-tour={tour}>
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {subtitle && <p className="text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function Keywords({ keywords }) {
  const sorted = [...keywords].sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1));
  const max = Math.max(1, ...sorted.map((k) => k.volume ?? 0));
  const row = (k) => (
    <li key={k.keyword} className="text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="min-w-0 break-words font-medium">{k.keyword}</span>
        <span className="text-xs text-zinc-500">{k.error ? "Nincs mérés" : rankBand(k.rank)}</span>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <div className="h-2 flex-1 rounded-full bg-zinc-100 dark:bg-zinc-800">
          {k.volume > 0 && <div className="h-2 rounded-full bg-zinc-800 dark:bg-zinc-200" style={{ width: `${(k.volume / max) * 100}%` }} />}
        </div>
        <span className="w-28 shrink-0 text-right text-xs tabular-nums text-zinc-500">{k.volume === null || k.volume === undefined ? "–" : `${nf.format(k.volume)} keresés/hó`}</span>
      </div>
    </li>
  );
  const rest = sorted.slice(KEYWORDS_SHOWN);
  return (
    <Section title="Kulcsszavak" subtitle="Hányan keresnek rájuk havonta Magyarországon, és hol jelensz meg">
      <div className={`${CARD} space-y-3`}>
        <ul className="space-y-3">{sorted.slice(0, KEYWORDS_SHOWN).map(row)}</ul>
        {rest.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-medium">További {rest.length} kulcsszó</summary>
            <ul className="mt-3 space-y-3">{rest.map(row)}</ul>
          </details>
        )}
      </div>
    </Section>
  );
}

const statValue = (value) => (value === null ? "–" : nf.format(value));
const monthsText = (count) => (count ? `${count} hónap átlaga` : "nincs adat");

function Milestone({ slug, milestone, stats, locked, canEdit }) {
  const { beforeMonths, afterMonths, metrics } = compareMilestone(stats, milestone.date);
  const remove = deleteSeoMilestone.bind(null, slug, milestone.id);
  return (
    <li className={`${CARD} space-y-3`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-medium">{milestone.title}</p>
          <p className="text-sm text-zinc-500">{dateFmt.format(new Date(`${milestone.date}T12:00:00Z`))}</p>
        </div>
        {canEdit && (
          <form action={remove}>
            <button type="submit" className="cursor-pointer text-sm text-zinc-500 underline hover:text-zinc-900 dark:hover:text-zinc-100">Törlés</button>
          </form>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
              <th scope="col" className="py-2 pr-3 font-medium">Havonta</th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">Előtte<span className="block font-normal">{monthsText(beforeMonths)}</span></th>
              <th scope="col" className="py-2 text-right font-medium">Utána<span className="block font-normal">{afterMonths ? monthsText(afterMonths) : "még nincs lezárt hónap"}</span></th>
            </tr>
          </thead>
          <tbody>
            {metrics.filter((metric) => !(locked && metric.traffic)).map((metric) => (
              <tr key={metric.key} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800">
                <td className="py-2 pr-3">{metric.label}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{statValue(metric.before)}</td>
                <td className="py-2 text-right tabular-nums">{statValue(metric.after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </li>
  );
}

function Milestones({ slug, milestones, stats, locked, canEdit }) {
  if (!milestones.length && !canEdit) return null;
  const add = addSeoMilestone.bind(null, slug);
  return (
    <Section tour="milestones" title="Előtte és utána" subtitle="Mennyit változott a statisztika egy-egy munka indulása óta.">
      {milestones.length > 0 && (
        <ul className="space-y-3">
          {milestones.map((milestone) => (
            <Milestone key={milestone.id} slug={slug} milestone={milestone} stats={stats} locked={locked} canEdit={canEdit} />
          ))}
        </ul>
      )}
      {canEdit && (
        <form action={add} className={`${CARD} flex flex-wrap items-end gap-3`}>
          <label className="text-sm">
            <span className="mb-1 block text-zinc-500">Dátum</span>
            <input type="date" name="date" required className="rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" />
          </label>
          <label className="min-w-48 flex-1 text-sm">
            <span className="mb-1 block text-zinc-500">Mi indult?</span>
            <input type="text" name="title" required maxLength={120} placeholder="Pl. első aloldal" className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900" />
          </label>
          <button type="submit" className="cursor-pointer rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200">
            Mérföldkő hozzáadása
          </button>
        </form>
      )}
    </Section>
  );
}

const shortMonth = new Intl.DateTimeFormat("hu-HU", { month: "short", timeZone: "UTC" });
const shortDay = new Intl.DateTimeFormat("hu-HU", { month: "short", day: "numeric", timeZone: "UTC" });
const windowLabel = ({ start, end }) => `${shortDay.format(new Date(`${start}T00:00:00Z`))} – ${shortDay.format(new Date(`${end}T00:00:00Z`))}`;

function Goal({ impressions, series }) {
  const months = series.filter((point) => point.value !== null).slice(-6);
  const max = Math.max(1, ...months.map((point) => point.value));
  return (
    <section className={CARD}>
      <h2 className="text-lg font-semibold">Első cél: havi {nf.format(TARGET_IMPRESSIONS)} Google-megjelenés</h2>
      <p className="mt-1 tabular-nums">
        <span className="text-3xl font-semibold">{nf.format(impressions)}</span>
        <span className="text-sm text-zinc-500"> / {nf.format(TARGET_IMPRESSIONS)}</span>
      </p>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800" role="progressbar" aria-valuemin={0} aria-valuemax={TARGET_IMPRESSIONS} aria-valuenow={Math.min(impressions, TARGET_IMPRESSIONS)} aria-label="Haladás a célhoz">
        <div className="h-full rounded-full bg-zinc-900 dark:bg-white" style={{ width: `${Math.min(100, (impressions / TARGET_IMPRESSIONS) * 100)}%` }} />
      </div>
      {months.length > 1 && (
        <div className="mt-4 flex gap-1.5">
          {months.map((point, index) => (
            <div key={point.month} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <div className="flex h-12 w-full items-end">
                <div className={`w-full rounded-t ${index === months.length - 1 ? "bg-zinc-900 dark:bg-white" : "bg-zinc-300 dark:bg-zinc-600"}`} style={{ height: `max(${(point.value / max) * 100}%, 2px)` }} />
              </div>
              <span className="text-xs tabular-nums text-zinc-500">{shortMonth.format(new Date(`${point.month}-01T00:00:00Z`))} {nf.format(point.value)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

async function Overview({ site, reportMonth, gsc, serp, traffic, variant }) {
  // A tölcsér élő: az utolsó 30 nap (a grafikon 1 hónapos nézetével azonos ablak) az előző 30 naphoz mérve.
  // A havi sorozatok (popup, célblokk) a riportból, naptári hónapra; riport nélkül üresek.
  const project = site.vercel_project_id
    // siteId: a tölcsér és a grafikon a DB-ben tárolt napi forgalomból olvas (lib/analytics/daily).
    ? { siteId: site.id, projectId: variant ? demoProjectId(variant) : site.vercel_project_id, teamId: site.vercel_team_id, conversions: (site.cta_buttons ?? []).filter((c) => typeof c === "string") }
    : null;
  const liveByRange = await getLiveFunnel(site.slug, project);
  const live = liveByRange["1m"];
  const funnelsByRange = Object.fromEntries(Object.entries(liveByRange).map(([key, item]) => {
    const period = item.window
      // A start a Vercel-ablak eleje (1 évnél a 366 napos korláthoz igazítva): ehhez méri, hogy a látogatómérés közben indult-e.
      ? { start: item.vercelWindow.start, end: item.window.end, prevStart: item.previousWindow?.start ?? null }
      : reportPeriod(reportMonth);
    return [key, buildFunnels({
      gsc: item.gsc && { ...item.gsc, monthly: gsc?.monthly ?? {}, monthlyClicks: gsc?.monthlyClicks ?? null },
      current: item.traffic?.current ?? null,
      previous: item.traffic?.previous ?? null,
      history: traffic?.history ?? null,
      period,
      seriesMonth: reportMonth,
    })];
  }));
  // Az 500-as határ havi cél: mindig az utolsó 30 napból számol, a kiválasztott időszaktól függetlenül.
  const impressions = live.gsc?.current.impressions ?? null;
  const locked = belowImpressionTarget(impressions);
  const growth = growthNote(gsc);
  const supabase = await createClient();
  const [statsResult, milestonesResult, adminResult, overridesResult] = await Promise.all([
    supabase.from("seo_monthly_stats").select("month, impressions, search_clicks, visitors_google, cta_google, traffic_partial").eq("site_id", site.id),
    supabase.from("seo_milestones").select("id, date, title").eq("site_id", site.id).order("date", { ascending: false }),
    supabase.rpc("seo_is_superadmin"),
    supabase.from("seo_task_overrides").select("key, override").eq("site_id", site.id),
  ]);
  if (statsResult.error || milestonesResult.error) console.error("SEO mérföldkövek:", statsResult.error ?? milestonesResult.error);
  if (overridesResult.error) console.error("SEO jelölések:", overridesResult.error);
  const milestones = milestonesResult.data ?? [];
  const canEdit = adminResult.data === true;
  // Weboldal + Cégprofil checklista ideiglenesen kikapcsolva (2026-11-18)
  // const tasks = report.tasks ?? [];
  // const overrides = overridesResult.data ?? [];
  // const views = { website: checklistView(tasks, overrides, "website", canEdit) };
  // if (canEdit) views.gbp = checklistView(tasks, overrides, "gbp", canEdit);

  const funnelSection = (
    <Section tour="funnel" title="A megjelenéstől a gombnyomásig">
      {live.gsc || live.traffic ? (
        <div className={`${CARD} space-y-4`}>
          <SeoFunnel funnelsByRange={funnelsByRange} lockText={locked ? FUNNEL_LOCK_TEXT : null} milestones={milestones} />
          {SHOW_DETAILS && growth && <p className="text-sm font-medium">{growth}</p>}
        </div>
      ) : (
        <p className={`${CARD} text-sm text-zinc-500`}>Ehhez az időszakhoz nincs keresési adat.</p>
      )}
    </Section>
  );
  return (
    <FunnelViewProvider>
    <FunnelViewBar notes={Object.fromEntries(Object.entries(liveByRange).filter(([, item]) => item.window).map(([key, item]) => [key, windowLabel(item.window)]))} />
    {funnelSection}
    {/* Első cél szekció kikapcsolva (2026-11-18)
    {locked && <Goal impressions={impressions} series={funnels.google.steps[0].series} />} */}
    {/* {tasks.length > 0 && <SeoChecklist slug={site.slug} views={views} canEdit={canEdit} />} */}
    {/* Cím nélkül: a felső Google / Összesített sáv mutatja, mit látsz. */}
    <section data-tour="trend">
      <Suspense fallback={<div className={`${CARD} h-72 animate-pulse`} />}>
        <SearchTrend slug={site.slug} project={project} />
      </Suspense>
    </section>
    {project && live.window && ctaButtonsOf(site).length > 0 && (
      <Section tour="cta" title="Melyik gomb hoz megkeresést?" subtitle="A weboldal gombjai és hányszor nyomták meg őket. Válassz gombot: az előnézet megmutatja, hol van.">
        <Suspense fallback={<div className={`${CARD} h-96 animate-pulse`} />}>
          <CtaSection site={site} project={project} liveByRange={liveByRange} />
        </Suspense>
      </Section>
    )}
    {/* Kulcsszavak: a gombok alatt, a Látogatók előtt (Lehel, 2026-11-18). */}
    {KEYWORD_SECTION_SITES.includes(site.slug) && (
      <Section tour="keywords" title="Kulcsszavak" subtitle="Ezekre a keresésekre jelent meg a weboldalad a Google-ben.">
        <Suspense fallback={<div className={`${CARD} h-72 animate-pulse`} />}>
          <KeywordSection siteId={site.id} />
        </Suspense>
      </Section>
    )}
    {/* Havi átlagos helyezés kulcsszavanként (Lehel, 2026-11-30): az ügyfél is látja, riport nélkül is. */}
    {KEYWORD_SECTION_SITES.includes(site.slug) && (
      <Section tour="monthly-positions" title="Helyezés havonta" subtitle="Hányadik helyen jelent meg átlagosan a weboldalad a Google-ben, hónapról hónapra.">
        <Suspense fallback={<div className={`${CARD} h-72 animate-pulse`} />}>
          <MonthlySection siteId={site.id} />
        </Suspense>
      </Section>
    )}
    {project && live.window && (
      <Section tour="visitors" title="Látogatók">
        <RangePanes
          panes={Object.fromEntries(Object.entries(liveByRange).filter(([, item]) => item.window).map(([key, item]) => [
            key,
            <Suspense key={key} fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />}>
              <Breakdowns project={project} window={item.vercelWindow} />
            </Suspense>,
          ]))}
        />
      </Section>
    )}
    {/* Előtte és utána (mérföldkövek): az oldal legalján (Lehel, 2026-11-18). */}
    <Milestones slug={site.slug} milestones={milestones} stats={statsResult.data ?? []} locked={locked} canEdit={canEdit} />
    </FunnelViewProvider>
  );
}

// Gombonkénti kattintás mindhárom időszakra (ugyanazok az ablakok, mint a tölcséré), pillanatképből.
// Egy időszak hibája csak a saját számait üríti ki („–”).
async function CtaSection({ site, project, liveByRange }) {
  const entries = await Promise.all(Object.entries(liveByRange).map(async ([key, item]) => {
    if (!item.vercelWindow) return [key, null];
    try {
      return [key, await getCtaClicks(project, item.vercelWindow.start, item.vercelWindow.end)];
    } catch (error) {
      console.error(`SEO gombok (${key}):`, error);
      return [key, null];
    }
  }));
  const windows = Object.fromEntries(entries);
  if (Object.values(windows).every((value) => value === null)) {
    return <p className={`${CARD} text-sm text-zinc-500`}>A gombok adatai most nem érhetők el. Próbáld újra később.</p>;
  }
  return (
    <div className={`${CARD} space-y-3`}>
      <CtaPreview
        origin={frameUrl(site)}
        buttons={ctaButtonsOf(site)}
        windows={windows}
        // Aloldalankénti bontás (lusta lekérés a kiválasztott sorra); a demóban nincs.
        pagesSlug={isDemoId(project.projectId) ? null : site.slug}
        periods={Object.fromEntries(Object.entries(liveByRange).map(([key, item]) => [key, item.vercelWindow ? { start: item.vercelWindow.start, end: item.vercelWindow.end } : null]))}
      />
      <p className="text-xs text-zinc-500">Forrás: Vercel Web Analytics (csak az éles oldal). Egy gombnyomás = egy kattintás a gombra.</p>
    </div>
  );
}

// A reggeli cron mentéséből (seo_keyword_snapshots), oldalbetöltéskor nincs Google-kérés.
async function KeywordSection({ siteId }) {
  let data;
  try {
    data = await readKeywordSnapshots(siteId);
  } catch (error) {
    console.error("SEO kulcsszavak:", error);
    return <p className={`${CARD} text-sm text-zinc-500`}>A kulcsszavak most nem érhetők el. Próbáld újra később.</p>;
  }
  const views = Object.fromEntries(Object.keys(TREND_RANGES).map((key) => [key, keywordView(data?.[key])]));
  return <KeywordList views={views} />;
}

// A reggeli cron havi mentéséből (seo_keyword_monthly), oldalbetöltéskor nincs Google-kérés.
async function MonthlySection({ siteId }) {
  let data;
  try {
    data = await readKeywordMonthly(siteId);
  } catch (error) {
    console.error("SEO havi helyezés:", error);
    return <p className={`${CARD} text-sm text-zinc-500`}>A havi helyezések most nem érhetők el. Próbáld újra később.</p>;
  }
  // Google: fő oldal; Összesített: fő oldal + Cégprofil (a felső kapcsoló választ, Lehel 2026-12-05).
  return <MonthlyPositions views={{ google: monthlyPositionView(data), total: monthlyPositionView(data, { total: true }) }} />;
}

// Ugyanaz a négy lista, mint az Analitika oldalon, a tölcsér 30 napos ablakára.
async function Breakdowns({ project, window }) {
  let data;
  try {
    data = await getVercelBreakdowns(project, window.start, window.end);
  } catch (error) {
    console.error("SEO látogatói listák:", error);
    return <p className={`${CARD} text-sm text-zinc-500`}>A látogatói adatok most nem érhetők el. Próbáld újra később.</p>;
  }
  return (
    <div className="space-y-3">
      <BreakdownCards data={data} collapsed={3} />
      <p className="text-xs text-zinc-500">Forrás: Vercel Web Analytics (csak az éles oldal), oldalmegtekintésben.</p>
    </div>
  );
}

// Élő Search Console-adat (12 órás tárolással), független a havi riporttól. Hiba esetén csak ez a blokk tűnik el.
async function SearchTrend({ slug, project }) {
  let days = null;
  try {
    days = await getSearchTrendWithTraffic(slug, project);
  } catch (error) {
    console.error("SEO grafikon:", error);
    return <p className={`${CARD} text-sm text-zinc-500`}>A Google-adat most nem érhető el. Próbáld újra később.</p>;
  }
  if (!days?.length) return <p className={`${CARD} text-sm text-zinc-500`}>Még nincs Google-keresési adat.</p>;
  return (
    <div className={CARD}>
      <SearchTrendChart days={days} />
    </div>
  );
}

function Pill({ label, value }) {
  return (
    <span className="rounded-md bg-zinc-100 px-2 py-1 text-xs dark:bg-zinc-800">
      <span className="text-zinc-500">{label}:</span> <span className="font-medium">{value}</span>
    </span>
  );
}

const measuredAt = (serp) => `${serp.locationLabel} környékéről mérve (${dateFmt.format(new Date(serp.runAt))}). Három havonta frissül.`;

function MeasuredKeywords({ measured, inTop, inTopLabel, children }) {
  return (
    <div className={CARD}>
      <p className="text-sm">
        Mért keresések: <span className="font-medium">{measured}</span> · {inTopLabel}: <span className="font-medium">{inTop}</span>
      </p>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium">Részletek keresésenként</summary>
        <ul className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-800">{children}</ul>
      </details>
    </div>
  );
}

function GoogleRanking({ serp }) {
  const rows = serp.keywords.filter((k) => !k.error);
  return (
    <Section title="Google-helyezés" subtitle={`A weboldalad a Google találatai között, ${measuredAt(serp)}`}>
      <MeasuredKeywords measured={rows.length} inTop={rows.filter((k) => k.rank !== null).length} inTopLabel="Az első 20 találatban">
        {rows.map((k) => (
          <li key={k.keyword} className="space-y-2 py-3 text-sm">
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{k.keyword}</span>
              <Pill label="Weboldal" value={rankBand(k.rank)} />
            </p>
            {k.competitors.length > 0 && (
              <p className="text-zinc-600 dark:text-zinc-300"><span className="text-zinc-500">Előtted:</span> {k.competitors.join(", ")}</p>
            )}
          </li>
        ))}
      </MeasuredKeywords>
    </Section>
  );
}

function BusinessProfile({ serp }) {
  const rows = serp.keywords.filter((k) => !k.error && k.maps);
  if (!rows.length) return null;
  return (
    <Section title="Google Cégprofil" subtitle={`A céged a térképes találatok között, ${measuredAt(serp)}`}>
      <MeasuredKeywords measured={rows.length} inTop={rows.filter((k) => k.maps.rank !== null).length} inTopLabel="A térképes első 20-ban">
        {rows.map((k) => (
          <li key={k.keyword} className="space-y-2 py-3 text-sm">
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{k.keyword}</span>
              <Pill label="Térkép" value={mapsBand(k.maps.rank)} />
            </p>
            {k.maps.competitors.length > 0 && (
              <div className="text-zinc-600 dark:text-zinc-300">
                <p className="text-zinc-500">Előtted:</p>
                <ul className="mt-1 space-y-1">
                  {k.maps.competitors.map((name) => <li key={name}>{name}</li>)}
                </ul>
              </div>
            )}
          </li>
        ))}
      </MeasuredKeywords>
    </Section>
  );
}

function Queries({ queries }) {
  return (
    <Section title="Amire már most megtalálnak" subtitle="Valós keresések az elmúlt hónapból, a céged neve nélkül">
      <ul className={`${CARD} divide-y divide-zinc-200 py-0 dark:divide-zinc-800`}>
        {queries.slice(0, 10).map((q) => (
          <li key={q.query} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <span className="font-medium">{q.query}</span>
            <span className="text-xs text-zinc-500">{rankBand(q.position > 20.5 ? null : Math.round(q.position))} · {nf.format(q.impressions)} megjelenés</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Opportunities({ findings, keywords }) {
  const cards = opportunityCards(findings, keywords);
  return (
    <Section title="Miben fejlődhetnénk" subtitle="A mérésekből ezek a következő lépések látszanak">
      {cards.length ? (
        <ul className="space-y-3">
          {cards.map((card) => (
            <li key={card.key} className={CARD}>
              <p className="font-medium">{card.title}</p>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{card.why}</p>
              <p className="mt-2 text-sm"><span className="font-medium">Mit lehet tenni:</span> {card.action}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className={`${CARD} text-sm text-zinc-500`}>Ebben a hónapban nincs új javaslat.</p>
      )}
    </Section>
  );
}
