import "server-only";
import { MAX_RANK, parseMaps, parseOrganic, summarizeKeyword } from "./serp.js";

// DataForSEO, Live mód: a Standard queue akár 45 perc is lehet, ami nem fér bele a cron futásába.
const API = "https://api.dataforseo.com/v3/serp/google";
const ADS_API = "https://api.dataforseo.com/v3/keywords_data/google_ads";
const HUNGARY = 2348;
// A találati sorrend futásonként erősen ingadozik, ezért kulcsszavanként több mérés kell.
const ORGANIC_RUNS = 3;
// A Live-hívások időnként elbuknak (pl. 40101 Internal SE Server Error), a sikerteleneket nem számlázzák.
// Ezért kulcsszón belül egymás után mérünk, és hibánál újrapróbáljuk.
const KEYWORD_CONCURRENCY = 2;
const RETRY_DELAYS_MS = [5000, 15000];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function authHeader() {
  const { DATAFORSEO_LOGIN: login, DATAFORSEO_PASSWORD: password } = process.env;
  if (!login || !password) throw new Error("DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD nincs beállítva");
  return `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`;
}

async function liveQuery(kind, keyword, locationCode, authorization) {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await liveRequest(kind, keyword, locationCode, authorization);
    } catch {
      await sleep(delay);
    }
  }
  return liveRequest(kind, keyword, locationCode, authorization);
}

async function liveRequest(kind, keyword, locationCode, authorization) {
  const res = await fetch(`${API}/${kind}/live/advanced`, {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify([{
      keyword, location_code: locationCode, language_code: "hu", device: "mobile", depth: MAX_RANK,
    }]),
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  const task = json?.tasks?.[0];
  if (!res.ok || task?.status_code !== 20000) {
    const code = task?.status_code ?? json?.status_code ?? res.status;
    const detail = task?.status_message ?? json?.status_message ?? res.statusText;
    throw new Error(`DataForSEO hiba: ${code} ${detail}`);
  }
  return { cost: task.cost ?? 0, items: task.result?.[0]?.items ?? [] };
}

async function adsRequest(endpoint, params, label) {
  const res = await fetch(`${ADS_API}/${endpoint}/live`, {
    method: "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/json" },
    body: JSON.stringify([{ ...params, location_code: HUNGARY, language_code: "hu" }]),
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  const task = json?.tasks?.[0];
  if (!res.ok || task?.status_code !== 20000) {
    throw new Error(`DataForSEO ${label}: ${task?.status_code ?? json?.status_code ?? res.status} ${task?.status_message ?? json?.status_message ?? res.statusText}`);
  }
  return { cost: task.cost ?? 0, rows: task.result ?? [] };
}

// Havi keresésszám Magyarországon (Google Ads, éves átlag). Egy hívás a teljes listára.
export async function collectVolumes(keywords) {
  const { cost, rows } = await adsRequest("search_volume", { keywords }, "keresésszám-hiba");
  return {
    cost,
    volumes: rows.map((row) => ({ keyword: row.keyword, volume: row.search_volume ?? null })),
  };
}

// Fizetős, hívásonként számláz. Szavakból, vagy ha nincs szó, a weboldal egészéből.
export function collectSuggestions({ seeds, siteUrl }) {
  if (seeds.length) return adsRequest("keywords_for_keywords", { keywords: seeds, sort_by: "search_volume" }, "javaslathiba");
  const target = new URL(siteUrl).hostname.replace(/^www\./, "");
  return adsRequest("keywords_for_site", { target, target_type: "site", sort_by: "search_volume" }, "javaslathiba");
}

async function measureKeyword(keyword, site, authorization) {
  const settled = [];
  for (const kind of [...Array(ORGANIC_RUNS).fill("organic"), "maps"]) {
    const [result] = await Promise.allSettled([liveQuery(kind, keyword, site.location_code, authorization)]);
    settled.push(result);
  }
  const ok = (result) => (result.status === "fulfilled" ? result.value : null);
  const organic = settled.slice(0, ORGANIC_RUNS).map(ok).filter(Boolean);
  const maps = ok(settled[ORGANIC_RUNS]);
  const cost = settled.reduce((sum, result) => sum + (ok(result)?.cost ?? 0), 0);
  const failed = settled.filter((result) => result.status === "rejected");

  if (!organic.length) {
    return { summary: { keyword, error: true }, cost, failed: failed.length, message: failed[0]?.reason?.message };
  }
  return {
    summary: summarizeKeyword({
      keyword,
      organicRuns: organic.map((run) => parseOrganic(run.items)),
      mapsRun: maps ? parseMaps(maps.items) : null,
      ownDomain: new URL(site.site_url).hostname.replace(/^www\./, ""),
      brandTerms: site.brand_terms,
      excluded: site.excluded_domains,
    }),
    cost,
    failed: failed.length,
    message: failed[0]?.reason?.message,
  };
}

// A teljes kulcsszólista mérése. Ha egy kulcsszó sem sikerül, hibát dob (nincs mit menteni).
export async function collectSerp(site) {
  const authorization = authHeader();
  const queue = [...site.keywords];
  const results = [];
  const worker = async () => {
    while (queue.length) results.push(await measureKeyword(queue.shift(), site, authorization));
  };
  await Promise.all(Array.from({ length: KEYWORD_CONCURRENCY }, worker));

  const order = new Map(site.keywords.map((keyword, index) => [keyword, index]));
  const keywords = results
    .map((result) => result.summary)
    .sort((a, b) => order.get(a.keyword) - order.get(b.keyword));
  if (keywords.every((k) => k.error)) {
    throw new Error(results.find((result) => result.message)?.message ?? "DataForSEO: egy kulcsszó sem sikerült");
  }
  return {
    data: { locationLabel: site.location_label, keywords },
    cost: results.reduce((sum, result) => sum + result.cost, 0),
    failed: results.reduce((sum, result) => sum + result.failed, 0),
    failureMessage: results.find((result) => result.message)?.message ?? null,
  };
}
