// DataForSEO válaszok feldolgozása (tiszta függvények, a hálózat a dataforseo.js-ben van).

export const MAX_RANK = 20;
const MAX_COMPETITORS = 5;
const MAX_MAPS_COMPETITORS = 3;
const RANK_MAX_AGE_DAYS = 80; // A hónap 5-i futással ez 3 havonta egy mérést jelent.
const VOLUME_MAX_AGE_DAYS = 365; // Éves átlag, ritkán változik.
const DAY_MS = 86400000;

const normalizeDomain = (domain) => domain.toLowerCase().replace(/^www\./, "");

// Az organikus találatok nagy részénél a domain mező "google.com" (google.com/goto átirányítás),
// a valódi címet a breadcrumb adja. Ha ebből sem derül ki (pl. YouTube, Facebook) → null.
export function domainOf(item) {
  const match = (item.breadcrumb ?? "").match(/https?:\/\/([^\s/›]+)/);
  if (match) return normalizeDomain(match[1]);
  const domain = normalizeDomain(item.domain ?? "");
  if (!domain || domain === "google.com" || domain.endsWith(".google.com")) return null;
  return domain;
}

export const sameDomain = (domain, target) => domain === target || domain.endsWith(`.${target}`);

const isExcluded = (domain, excluded) => excluded.some((target) => sameDomain(domain, target));

export function parseOrganic(items = []) {
  return items
    .filter((item) => item.type === "organic")
    .map((item) => ({ rank: item.rank_group, domain: domainOf(item) }));
}

export function parseMaps(items = []) {
  return items.map((item) => ({
    rank: item.rank_group,
    domain: item.domain ? normalizeDomain(item.domain) : null,
    title: item.title ?? "",
  }));
}

// A mérések középső értéke. A hiányzó mérés (null) a lista végére kerül, páros számnál a
// rosszabbik középső számít. Ha ez is hiányzó → null.
export function medianRank(ranks) {
  if (!ranks.length) return null;
  const sorted = ranks.map((rank) => rank ?? Infinity).sort((a, b) => a - b);
  const value = sorted[Math.floor(sorted.length / 2)];
  return Number.isFinite(value) ? value : null;
}

function organicCompetitors(runs, ownDomain, excluded) {
  const seen = new Map();
  for (const run of runs) {
    const ownRank = run.find((r) => r.domain && sameDomain(r.domain, ownDomain))?.rank ?? null;
    const counted = new Set();
    for (const { rank, domain } of run) {
      if (!domain || counted.has(domain)) continue;
      if (sameDomain(domain, ownDomain) || isExcluded(domain, excluded)) continue;
      if (ownRank !== null && rank >= ownRank) continue;
      counted.add(domain);
      const entry = seen.get(domain) ?? { domain, runs: 0, rankSum: 0 };
      entry.runs += 1;
      entry.rankSum += rank;
      seen.set(domain, entry);
    }
  }
  // A sorrend futásonként ingadozik, ezért csak az számít, aki legalább 2 mérésben szerepel.
  const minRuns = Math.min(2, runs.length);
  return [...seen.values()]
    .filter((entry) => entry.runs >= minRuns)
    .sort((a, b) => a.rankSum / a.runs - b.rankSum / b.runs)
    .slice(0, MAX_COMPETITORS)
    .map((entry) => entry.domain);
}

function summarizeMaps(results, ownDomain, brandTerms, excluded) {
  const isOwn = (r) =>
    (r.domain && sameDomain(r.domain, ownDomain)) ||
    brandTerms.some((term) => r.title.toLowerCase().includes(term.toLowerCase()));
  const rank = results.find(isOwn)?.rank ?? null;
  const competitors = results
    .filter((r) => !isOwn(r) && (rank === null || r.rank < rank) && !(r.domain && isExcluded(r.domain, excluded)))
    .slice(0, MAX_MAPS_COMPETITORS)
    .map((r) => r.title);
  return { rank, competitors };
}

const olderThan = (date, days, now) => !date || now - new Date(date).getTime() >= days * DAY_MS;

// Mit kell fizetős hívással lekérni: amire nincs adat, vagy amelyik már elavult. Minden más a tárolt adatból jön.
export function planMeasurements(wanted, stored = [], now = Date.now()) {
  const byKeyword = new Map(stored.map((row) => [row.keyword, row]));
  return {
    measure: wanted.filter((keyword) => olderThan(byKeyword.get(keyword)?.measured_at, RANK_MAX_AGE_DAYS, now)),
    volume: wanted.filter((keyword) => olderThan(byKeyword.get(keyword)?.volume_at, VOLUME_MAX_AGE_DAYS, now)),
  };
}

// A tárolt és a friss adat összefésülése. rows: a változott sorok mentéshez; keywords: a riport listája.
// volumes null, ha a keresésszám-hívás nem futott vagy elbukott: ilyenkor a régi szám marad.
export function mergeMeasurements({ wanted, stored = [], measured = [], volumes = null, volumeKeywords = [], now }) {
  const previous = new Map(stored.map((row) => [row.keyword, row]));
  const fresh = new Map(measured.filter((k) => !k.error).map((k) => [k.keyword, k]));
  const fetched = new Map((volumes ?? []).map((v) => [v.keyword.toLowerCase(), v.volume]));
  const rows = [];
  const keywords = wanted.map((keyword) => {
    const old = previous.get(keyword);
    const result = fresh.get(keyword);
    const gotVolume = volumes !== null && volumeKeywords.includes(keyword);
    const row = {
      keyword,
      rank: result ? result.rank : old?.rank ?? null,
      measurements: result ? result.measurements : old?.measurements ?? null,
      competitors: result ? result.competitors : old?.competitors ?? null,
      maps: result ? result.maps : old?.maps ?? null,
      measured_at: result ? now : old?.measured_at ?? null,
      volume: gotVolume ? fetched.get(keyword.toLowerCase()) ?? null : old?.volume ?? null,
      volume_at: gotVolume ? now : old?.volume_at ?? null,
    };
    if (result || gotVolume) rows.push(row);
    const { measured_at: measuredAt, volume_at: volumeAt, ...rest } = row;
    return measuredAt ? { ...rest, measuredAt, volumeAt } : { keyword, error: true, volume: row.volume, volumeAt };
  });
  return { rows, keywords };
}

// A kizárási lista a korábbi mérésekre is hat, így bővítése után nem kell újra fizetni a mérésért.
export function withoutExcluded(keywords, excluded = []) {
  return keywords.map((k) => (k.competitors
    ? { ...k, competitors: k.competitors.filter((domain) => !isExcluded(domain, excluded)) }
    : k));
}

// Egy kulcsszó összegzése: organicRuns = parseOrganic listák, mapsRun = parseMaps lista vagy null.
export function summarizeKeyword({ keyword, organicRuns, mapsRun, ownDomain, brandTerms = [], excluded = [] }) {
  const ranks = organicRuns.map(
    (run) => run.find((r) => r.domain && sameDomain(r.domain, ownDomain))?.rank ?? null
  );
  const rank = medianRank(ranks);
  return {
    keyword,
    rank,
    measurements: ranks,
    competitors: organicCompetitors(organicRuns, ownDomain, excluded),
    maps: mapsRun ? summarizeMaps(mapsRun, ownDomain, brandTerms, excluded) : null,
  };
}
