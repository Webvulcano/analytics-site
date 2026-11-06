// A kulcsszólista és a fizetős javaslatok tisztítása. Tiszta függvények, a kliens is használja.

export const MAX_KEYWORDS = 20;
export const MAX_SEEDS = 20;
export const MAX_KEYWORD_LENGTH = 80;
const MAX_SUGGESTIONS = 50;

const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const compact = (text) => fold(text).replace(/[^\p{L}\p{N}]+/gu, "");

export const normalizeKeyword = (text) => String(text).trim().replace(/\s+/g, " ").toLowerCase();

export const isValidKeyword = (keyword) =>
  keyword.length >= 1 && keyword.length <= MAX_KEYWORD_LENGTH && /[\p{L}\p{N}]/u.test(keyword);

// Vesszővel vagy soronként írt szavak. Érvénytelen és ismétlődő elem nélkül, legfeljebb MAX_SEEDS darab.
export function parseSeeds(text) {
  const seeds = String(text).split(/[\n,;]+/).map(normalizeKeyword).filter(isValidKeyword);
  return [...new Set(seeds)].slice(0, MAX_SEEDS);
}

// Mentés előtti lista: null, ha nem menthető.
export function cleanKeywords(list) {
  if (!Array.isArray(list)) return null;
  const keywords = [...new Set(list.map(normalizeKeyword))];
  if (keywords.length > MAX_KEYWORDS || !keywords.every(isValidKeyword)) return null;
  return keywords;
}

// A Google Ads-válaszból: nincs nulla keresésű, listán lévő és saját márkanév. Keresésszám szerint csökkenő.
export function pickSuggestions(rows, { existing = [], brandTerms = [] } = {}) {
  const taken = new Set(existing.map(normalizeKeyword));
  const brands = brandTerms.map(compact).filter(Boolean);
  const seen = new Set();
  const picked = [];
  for (const row of rows ?? []) {
    const keyword = normalizeKeyword(row?.keyword ?? "");
    if (!isValidKeyword(keyword) || !(row.search_volume > 0)) continue;
    if (taken.has(keyword) || seen.has(keyword)) continue;
    if (brands.some((brand) => compact(keyword).includes(brand))) continue;
    seen.add(keyword);
    picked.push({ keyword, volume: row.search_volume });
  }
  return picked.sort((a, b) => b.volume - a.volume).slice(0, MAX_SUGGESTIONS);
}
