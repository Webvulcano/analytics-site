// Szabályok: a kulcsszó-helyezésekből fejlesztési lehetőségek (findings). Tiszta függvény.
// Minden finding a mért számokat viszi magával (evidence), a szöveg a copy.js-ben van.

export const FINDING_TYPES = {
  SECOND_PAGE: "masodik_oldal",
  MISSING: "nincs_top20",
  LOW_FIRST_PAGE: "elso_oldal_hatul",
};

// A legközelebbi lehetőség kerül előre: a 2. oldalról a legkönnyebb feljebb jutni.
const WEIGHT = {
  [FINDING_TYPES.SECOND_PAGE]: 3,
  [FINDING_TYPES.MISSING]: 2,
  [FINDING_TYPES.LOW_FIRST_PAGE]: 1,
};

const FIRST_PAGE_FROM = 4;
const FIRST_PAGE_TO = 10;

function classify(rank) {
  if (rank === null) return FINDING_TYPES.MISSING;
  if (rank > FIRST_PAGE_TO) return FINDING_TYPES.SECOND_PAGE;
  if (rank >= FIRST_PAGE_FROM) return FINDING_TYPES.LOW_FIRST_PAGE;
  return null;
}

export function buildFindings(keywords = []) {
  return keywords
    .filter((k) => !k.error)
    .flatMap((k) => {
      const type = classify(k.rank);
      if (!type) return [];
      return [{
        key: `${type}:${k.keyword}`,
        type,
        category: "novekedes",
        keyword: k.keyword,
        weight: WEIGHT[type],
        evidence: {
          rank: k.rank,
          measurements: k.measurements,
          competitors: k.competitors,
          mapsRank: k.maps?.rank ?? null,
          mapsMeasured: Boolean(k.maps),
        },
      }];
    })
    .sort((a, b) => b.weight - a.weight); // Stabil rendezés: típuson belül a beállított kulcsszósorrend marad.
}
