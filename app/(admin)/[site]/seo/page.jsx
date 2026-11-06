import Link from "next/link";
import { requireSite } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { checklistView } from "@/lib/seo/checks";
import { belowImpressionTarget, FUNNEL_LOCK_TEXT, growthNote, mapsBand, opportunityCards, rankBand, TARGET_IMPRESSIONS } from "@/lib/seo/copy";
import { buildFunnels, groupSources } from "@/lib/seo/funnel";
import { reportPeriod } from "@/lib/seo/period";
import { readSnapshot } from "@/lib/seo/snapshot";
import { compareMilestone } from "@/lib/seo/stats";
import { addSeoMilestone, deleteSeoMilestone, publishSeoReport } from "./actions";
import { SeoChecklist } from "./SeoChecklist";
import { SeoFunnel } from "./SeoFunnel";

export const metadata = { title: "SEO" };

const CARD = "rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
// Ennél kevesebb nem márkás keresésből nem érdemes listát mutatni: a Google kis forgalomnál a legtöbbet elrejti.
const MIN_QUERIES_TO_SHOW = 5;
const KEYWORDS_SHOWN = 5;
// Ideiglenesen csak a tölcsér látszik. true: visszajön a növekedési mondat, a helyezések, a keresések és a javaslatok.
const SHOW_DETAILS = false;

const nf = new Intl.NumberFormat("hu-HU");
const monthFmt = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long", timeZone: "UTC" });
const dateFmt = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long", day: "numeric", timeZone: "Europe/Budapest" });

export default async function SeoPage({ params }) {
  const { site: slug } = await params;
  const { site } = await requireSite(slug);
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
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">SEO</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {report ? `Havi riport: ${monthFmt.format(new Date(`${report.period_start}T00:00:00Z`))}` : "Hogyan találnak meg a Google-ben"}
          </p>
        </div>
        {isAdmin === true && (
          <Link href={`/${site.slug}/seo/kulcsszavak`} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
            Kulcsszavak kezelése
          </Link>
        )}
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          A riport most nem elérhető. Próbáld újra pár perc múlva.
        </div>
      ) : !report ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900">
          Az első riport hamarosan elkészül.
        </div>
      ) : (
        <Report site={site} report={report} />
      )}
    </div>
  );
}

function Report({ site, report }) {
  const { gsc, serp, traffic } = readSnapshot(report.data);
  const failed = report.status === "failed";
  return (
    <div className="space-y-6">
      {!report.published_at && <DraftNotice slug={site.slug} report={report} failed={failed} />}
      {!failed && (
        <>
          <Overview site={site} report={report} gsc={gsc} serp={serp} traffic={traffic} />
          {SHOW_DETAILS && (
            <>
              {serp && <GoogleRanking serp={serp} />}
              {serp && <BusinessProfile serp={serp} />}
              {gsc?.queries?.length >= MIN_QUERIES_TO_SHOW && <Queries queries={gsc.queries} />}
              <Opportunities findings={report.findings} keywords={serp?.keywords} />
              <p className="text-xs text-zinc-500">
                Forrás: Google Search Console, Vercel Web Analytics és Google-találatok lekérdezése. A találati sorrend naponta változik, ezért a helyezések tájékoztató jellegűek, konkrét helyezést senki nem tud garantálni.
              </p>
            </>
          )}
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
        <p className="font-medium">{failed ? "A riport nem készült el." : "Vázlat: az ügyfél még nem látja."}</p>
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

function Section({ title, subtitle, children }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {subtitle && <p className="text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function Sources({ sources }) {
  const max = Math.max(1, ...sources.map((source) => source.count));
  return (
    <Section title="Honnan jönnek a megkeresések" subtitle="Gombnyomások forrásonként. A telefonra koppintás nem mindig jelent valódi hívást, ezért ez becslés.">
      <ul className={`${CARD} space-y-3`}>
        {sources.map((source) => (
          <li key={source.label} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-words">{source.label}</span>
              <span className="font-medium tabular-nums">{nf.format(source.count)}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div className="h-2 rounded-full bg-zinc-800 dark:bg-zinc-200" style={{ width: `${(source.count / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Section>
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
    <Section title="Előtte és utána" subtitle="Mennyit változott a statisztika egy-egy munka indulása óta. A szezon is mozgatja a számokat.">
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

async function Overview({ site, report, gsc, serp, traffic }) {
  const period = reportPeriod(report.period_start.slice(0, 7));
  const ctaNames = (site.cta_buttons ?? []).filter((name) => typeof name === "string");
  const { current = null, previous = null, history = null } = traffic ?? {};
  const funnels = buildFunnels({ gsc, current, previous, history, period });
  const sources = groupSources(current?.sources);
  const impressions = gsc?.current.impressions ?? null;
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
  const tasks = report.tasks ?? [];
  const overrides = overridesResult.data ?? [];
  const views = { website: checklistView(tasks, overrides, "website", canEdit) };
  if (canEdit) views.gbp = checklistView(tasks, overrides, "gbp", canEdit);

  const funnelSection = (
    <Section title="A megjelenéstől a gombnyomásig" subtitle="Az elmúlt hónapban">
      {gsc || current ? (
        <div className={`${CARD} space-y-4`}>
          {!locked && funnels.partialFrom && (
            <p className="text-sm text-amber-800 dark:text-amber-300">
              A látogatómérés kezdete: {dateFmt.format(new Date(`${funnels.partialFrom}T12:00:00Z`))} Ezért a látogatók és a gombnyomások nem a teljes hónapot fedik le.
            </p>
          )}
          {!locked && !funnels.hasTraffic && (
            <p className="text-sm text-zinc-500">A látogatók és a gombnyomások most nem érhetők el.</p>
          )}
          <SeoFunnel funnels={funnels} ctaNames={ctaNames} lockText={locked ? FUNNEL_LOCK_TEXT : null} milestones={milestones} />
          {SHOW_DETAILS && growth && <p className="text-sm font-medium">{growth}</p>}
        </div>
      ) : (
        <p className={`${CARD} text-sm text-zinc-500`}>Ehhez a hónaphoz nincs keresési adat.</p>
      )}
    </Section>
  );
  const reached = impressions !== null && !locked;

  return (
    <>
    {reached && funnelSection}
    {locked && <Goal impressions={impressions} series={funnels.google.steps[0].series} />}
    {tasks.length > 0 && <SeoChecklist slug={site.slug} views={views} canEdit={canEdit} />}
    {!reached && funnelSection}
    {sources.length > 0 && <Sources sources={sources} />}
    {serp?.keywords?.length > 0 && <Keywords keywords={serp.keywords} />}
    <Milestones slug={site.slug} milestones={milestones} stats={statsResult.data ?? []} locked={locked} canEdit={canEdit} />
    </>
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
