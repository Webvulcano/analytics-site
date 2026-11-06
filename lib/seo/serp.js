// DataForSEO válaszok feldolgozása (tiszta függvények, a hálózat a dataforseo.js-ben van).

export const MAX_RANK = 20;
const MAX_COMPETITORS = 5;
const MAX_MAPS_COMPETITORS = 3;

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

// A beállított kulcsszavak közül azok, amelyekre nincs sikeres korábbi mérés: új vagy hibás kulcsszó.
export function pendingKeywords(wanted, previous = []) {
  const measured = new Set(previous.filter((k) => !k.error).map((k) => k.keyword));
  return wanted.filter((keyword) => !measured.has(keyword));
}

// A beállított lista és sorrend marad: a friss mérés felülírja a korábbit, a listából kivett kulcsszó kiesik.
export function mergeKeywords(wanted, previous, fresh) {
  const byKeyword = new Map([...previous, ...fresh].map((k) => [k.keyword, k]));
  return wanted.flatMap((keyword) => byKeyword.get(keyword) ?? []);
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
