import "server-only";
import { isDemoId } from "@/lib/demo/seo-demo";
import { getGscQueries, getGscQueryPages } from "./gsc.js";
import { KEYWORD_COMPARE_DAYS, keywordRows } from "./keywords.js";
import { mainPagePositions, missingMonths, monthRange, organicRows } from "./monthly.js";
import { rpc } from "./rpc.js";
import { getSearchTrend } from "./search-trend.js";
import { funnelWindows, TREND_RANGES } from "./trend.js";

// Napi kulcsszólista-mentés (a reggeli analytics-sync cron hívja). Minden GSC-s ügyfélnél fut (előzmény gyűlik),
// a SEO-oldalon egyelőre csak a KEYWORD_SECTION_SITES-ban lévők látják. A ma már mentett site kimarad
// (a cron 03–05 UTC között háromszor fut). A GSC ingyenes, nincs Vercel-keret.

export const readKeywordSnapshots = (siteId) =>
  rpc("seo_keyword_snapshots_read", { p_site: siteId, p_compare_days: KEYWORD_COMPARE_DAYS });

async function syncSite(site, today) {
  const existing = await readKeywordSnapshots(site.site_id);
  const ranges = Object.keys(TREND_RANGES).filter((key) => existing?.[key]?.latest?.taken_on !== today);
  if (!ranges.length) return { saved: 0 };
  // Ugyanazok az ablakok, mint a tölcséré és a grafikoné (az utolsó GSC-adatos napig).
  const days = await getSearchTrend(site.slug);
  for (const key of ranges) {
    const { current } = funnelWindows(days, today, TREND_RANGES[key].days);
    const { total, rows } = await getGscQueries(site.gsc_property, current.start, current.end);
    // A helyezés a keresés fő oldaláé, a Cégprofil-link nélkül (mint a „Helyezés havonta”-ban).
    const positions = mainPagePositions(await getGscQueryPages(site.gsc_property, current.start, current.end));
    await rpc("seo_keyword_snapshot_save", {
      p_site: site.site_id,
      p_taken_on: today,
      p_range: key,
      p_start: current.start,
      p_end: current.end,
      p_impressions: Math.round(total.impressions),
      p_clicks: Math.round(total.clicks),
      p_rows: keywordRows(rows, site.brand_terms ?? [], positions),
    });
  }
  return { saved: ranges.length };
}

export const readKeywordMonthly = (siteId) => rpc("seo_keyword_monthly_read", { p_site: siteId });

// Lezárt hónapok mentése a „Helyezés havonta” táblázathoz: a weboldal organikus helyezése keresésenként. Első futásokkor a Google által megőrzött
// hónapokat tölti vissza (futásonként legfeljebb MAX_MONTHS_PER_RUN), utána havonta egyet.
async function syncMonthly(site, today) {
  const saved = await rpc("seo_keyword_monthly_months", { p_site: site.site_id });
  const months = missingMonths(today, saved ?? []);
  for (const month of months) {
    const { start, end } = monthRange(month);
    // Csak a weboldal organikus helyezése (a Cégprofil-link sorai nélkül), Lehel döntése 2026-11-30.
    const rows = organicRows(await getGscQueryPages(site.gsc_property, start, end), site.brand_terms ?? []);
    await rpc("seo_keyword_monthly_save", {
      p_site: site.site_id,
      p_month: start,
      p_impressions: Math.round(rows.reduce((sum, row) => sum + row.i, 0)),
      p_clicks: Math.round(rows.reduce((sum, row) => sum + row.c, 0)),
      p_rows: rows,
    });
  }
  return months.length;
}

export async function runKeywordSync(slug = null) {
  const today = new Date().toISOString().slice(0, 10);
  const sites = (await rpc("seo_list_sites", {})).filter(
    (site) => site.gsc_property && !isDemoId(site.gsc_property) && (!slug || site.slug === slug),
  );
  const results = [];
  for (const site of sites) {
    // A napi lista és a havi mentés független: az egyik hibája nem állítja meg a másikat.
    const result = { slug: site.slug };
    try {
      Object.assign(result, await syncSite(site, today));
    } catch (error) {
      console.error(`Kulcsszó-mentés (${site.slug}):`, error);
      result.error = error?.message ?? "ismeretlen hiba";
    }
    try {
      result.months = await syncMonthly(site, today);
    } catch (error) {
      console.error(`Havi kulcsszó-mentés (${site.slug}):`, error);
      result.error = [result.error, `havi: ${error?.message ?? "ismeretlen hiba"}`].filter(Boolean).join("; ");
    }
    results.push(result);
  }
  return results;
}
