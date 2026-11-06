import "server-only";
import { buildTasks } from "./checks.js";
import { crawlSite } from "./crawl.js";
import { collectSerp, collectVolumes } from "./dataforseo.js";
import { getGscData } from "./gsc.js";
import { historyStart } from "./period.js";
import { buildFindings } from "./rules.js";
import { mergeMeasurements, planMeasurements, withoutExcluded } from "./serp.js";
import { buildSnapshot } from "./snapshot.js";
import { buildMonthlyRows } from "./stats.js";
import { getSeoHistory, getSeoTraffic } from "./traffic.js";

// A cron egy futása: adatgyűjtés, szabályok, mentés. Service-role kulcs nincs: a publishable kulccsal
// hívott RPC-k a SEO_WRITER_SECRET-et ellenőrzik.
const SITE_CONCURRENCY = 3;

async function rpc(name, body) {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_secret: process.env.SEO_WRITER_SECRET, ...body }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Adatbázis-hiba (${name}): ${res.status}`);
  return json;
}

const message = (error) => error?.message ?? "ismeretlen hiba";

// Csak az hív fizetős API-t, amire nincs friss tárolt adat.
async function serpFor(site, now) {
  const stored = site.measurements ?? [];
  const plan = planMeasurements(site.keywords, stored, now);
  let measured = [];
  let volumes = null;
  let cost = 0;
  let failed = 0;
  let failureMessage = null;

  if (plan.measure.length) {
    const result = await collectSerp({ ...site, keywords: plan.measure });
    measured = result.data.keywords;
    cost += result.cost;
    failed += result.failed;
    failureMessage = result.failureMessage;
  }
  if (plan.volume.length) {
    try {
      const result = await collectVolumes(plan.volume);
      volumes = result.volumes;
      cost += result.cost;
    } catch (error) {
      failed += 1;
      failureMessage ??= message(error);
    }
  }

  const { rows, keywords } = mergeMeasurements({
    wanted: site.keywords, stored, measured, volumes, volumeKeywords: plan.volume, now: new Date(now).toISOString(),
  });
  const data = { locationLabel: site.location_label, keywords: withoutExcluded(keywords, site.excluded_domains) };
  if (rows.length) {
    await rpc("seo_save_keyword_measurements", { p_site: site.site_id, p_location: site.location_code, p_rows: rows });
    await rpc("seo_save_serp", { p_site: site.site_id, p_location: site.location_code, p_data: data, p_cost: cost });
  }
  const dates = keywords.map((k) => k.measuredAt).filter(Boolean).sort();
  return { data: { ...data, runAt: dates.at(-1) ?? null }, cost, failed, failureMessage };
}

// A riport hónapjának forgalma az adatcsomagba kerül. Vercel-projekt nélkül null.
async function collectTraffic(site, period, today) {
  if (!site.vercel_project_id) return null;
  const project = {
    projectId: site.vercel_project_id,
    teamId: site.vercel_team_id,
    conversions: (site.cta_buttons ?? []).filter((name) => typeof name === "string"),
  };
  const [current, previous, history] = await Promise.all([
    getSeoTraffic(project, period.start, period.end),
    getSeoTraffic(project, period.prevStart, period.prevEnd),
    getSeoHistory(project, historyStart(period.end, today), period.end),
  ]);
  return { current, previous, history };
}

// Lezárt hónapok mentése. Fizetős API-t nem hív.
async function saveMonthlyStats(site, gsc, history, period, today) {
  const rows = buildMonthlyRows({ gsc, history, reportMonth: period.start.slice(0, 7), currentMonth: today.slice(0, 7) });
  if (rows.length) await rpc("seo_save_monthly_stats", { p_site: site.site_id, p_rows: rows });
}

async function runSite(site, period, now) {
  const errors = [];
  const today = new Date(now).toISOString().slice(0, 10);
  let gsc = null;
  let serp = null;
  let traffic = null;
  let pages = null;
  let cost = 0;
  let serpFailures = 0;
  let serpFailureMessage = null;

  if (site.gsc_property) {
    try {
      gsc = await getGscData(site.gsc_property, period, site.brand_terms);
    } catch (error) {
      errors.push(message(error));
    }
  }
  if (site.keywords.length) {
    try {
      const result = await serpFor(site, now);
      serp = result.data;
      cost = result.cost;
      serpFailures = result.failed;
      serpFailureMessage = result.failureMessage;
    } catch (error) {
      errors.push(message(error));
    }
  }
  try {
    traffic = await collectTraffic(site, period, today);
  } catch (error) {
    errors.push(`Forgalom: ${message(error)}`);
  }
  if (site.site_url) {
    try {
      pages = await crawlSite(site.site_url);
    } catch (error) {
      errors.push(`Oldalbejárás: ${message(error)}`);
    }
  }
  try {
    await saveMonthlyStats(site, gsc, traffic?.history ?? null, period, today);
  } catch (error) {
    errors.push(`Havi statisztika: ${message(error)}`);
  }
  if (!site.gsc_property && !site.keywords.length) errors.push("Nincs adatforrás beállítva.");
  if (serpFailures) errors.push(`${serpFailures} DataForSEO-mérés nem sikerült (${serpFailureMessage}).`);

  const status = !gsc && !serp ? "failed" : errors.length ? "partial" : "ok";
  const snapshot = buildSnapshot({ site, period, gsc, serp, traffic, pages, now: new Date(now).toISOString() });
  await rpc("seo_save_report", {
    p_site: site.site_id,
    p_start: period.start,
    p_end: period.end,
    p_status: status,
    p_error: errors.join(" ") || null,
    p_data: snapshot,
    p_findings: buildFindings(serp?.keywords),
    p_tasks: buildTasks(snapshot),
  });
  return { slug: site.slug, status, cost, errors };
}

// Egy site hibája nem állítja meg a többit.
export async function runSeoCron(period, slug) {
  const now = Date.now();
  const sites = (await rpc("seo_list_sites", {})).filter((site) => !slug || site.slug === slug);
  const queue = [...sites];
  const results = [];
  const worker = async () => {
    while (queue.length) {
      const site = queue.shift();
      try {
        results.push(await runSite(site, period, now));
      } catch (error) {
        console.error(`SEO cron (${site.slug}):`, error);
        results.push({ slug: site.slug, status: "failed", cost: 0, errors: [message(error)] });
      }
    }
  };
  await Promise.all(Array.from({ length: SITE_CONCURRENCY }, worker));
  return results;
}
