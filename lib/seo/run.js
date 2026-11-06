import "server-only";
import { collectSerp } from "./dataforseo.js";
import { getGscData } from "./gsc.js";
import { buildFindings } from "./rules.js";
import { mergeKeywords, pendingKeywords, withoutExcluded } from "./serp.js";

// A cron egy futása: adatgyűjtés, szabályok, mentés. Service-role kulcs nincs: a publishable kulccsal
// hívott RPC-k a SEO_WRITER_SECRET-et ellenőrzik.
const SERP_MIN_DAYS = 80; // A hónap 5-i futással ez 3 havonta egy lekérdezést jelent.
const SITE_CONCURRENCY = 3;
const DAY_MS = 86400000;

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

async function serpFor(site, now) {
  const last = site.last_serp;
  const fresh = last && now - new Date(last.run_at).getTime() < SERP_MIN_DAYS * DAY_MS;
  const missing = fresh ? pendingKeywords(site.keywords, last.data.keywords) : [];
  const combine = (measured) => withoutExcluded(mergeKeywords(site.keywords, last.data.keywords, measured), site.excluded_domains);
  if (fresh && !missing.length) {
    return { data: { ...last.data, keywords: combine([]), runAt: last.run_at }, cost: 0, failed: 0, failureMessage: null };
  }

  // Csak az új és a korábban hibás kulcsszavakat méri, a sikereseket nem fizetjük ki kétszer.
  const { data, cost, failed, failureMessage } = await collectSerp(fresh ? { ...site, keywords: missing } : site);
  const merged = fresh ? { ...data, keywords: combine(data.keywords) } : data;
  await rpc("seo_save_serp", { p_site: site.site_id, p_location: site.location_code, p_data: merged, p_cost: cost });
  return { data: { ...merged, runAt: new Date(now).toISOString() }, cost, failed, failureMessage };
}

async function runSite(site, period, now) {
  const errors = [];
  let gsc = null;
  let serp = null;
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
  if (!site.gsc_property && !site.keywords.length) errors.push("Nincs adatforrás beállítva.");
  if (serpFailures) errors.push(`${serpFailures} DataForSEO-mérés nem sikerült (${serpFailureMessage}).`);

  const status = !gsc && !serp ? "failed" : errors.length ? "partial" : "ok";
  await rpc("seo_save_report", {
    p_site: site.site_id,
    p_start: period.start,
    p_end: period.end,
    p_status: status,
    p_error: errors.join(" ") || null,
    p_data: { gsc, serp },
    p_findings: buildFindings(serp?.keywords),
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
