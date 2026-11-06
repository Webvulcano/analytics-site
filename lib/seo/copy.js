// Szövegsablonok: laikusnak szólnak, csak mért adatra hivatkoznak, helyezést nem ígérnek.
import { FINDING_TYPES } from "./rules.js";

export function rankBand(rank) {
  if (rank === null || rank === undefined) return "Nincs a top 20-ban";
  if (rank <= 10) return "1. oldal";
  return "2. oldal";
}

export function mapsBand(rank) {
  if (rank === null || rank === undefined) return "Nincs a top 20-ban";
  if (rank <= 3) return "Top 3";
  return "Top 20";
}

// Pozitív visszajelzés csak valódi növekedésnél, különben nincs mondat.
export function growthNote(gsc) {
  if (!gsc || gsc.current.clicks <= gsc.previous.clicks) return null;
  return `Az előző hónaphoz képest nőtt a Google-ből érkező kattintások száma: ${gsc.previous.clicks} helyett ${gsc.current.clicks}.`;
}

const list = (items) => items.map((item) => `„${item.keyword}”`).join(", ");

const GROUPS = {
  [FINDING_TYPES.SECOND_PAGE]: {
    title: "Közel vagy az első oldalhoz",
    why: (keywords) => `Ezekre a keresésekre a 2. oldalon jelensz meg, ahová kevesen lapoznak el: ${keywords}.`,
    action: "Az ezekre szánt oldalak szövegének és szerkezetének célzott javításával érdemes kezdeni.",
  },
  [FINDING_TYPES.MISSING]: {
    title: "Ezekre a keresésekre még nem találnak meg",
    why: (keywords) => `Az oldalad nincs az első 20 találatban ezeknél: ${keywords}.`,
    action: "Kell egy-egy kifejezetten ezekre a keresésekre szánt, jól felépített tartalom az oldaladon.",
  },
  [FINDING_TYPES.LOW_FIRST_PAGE]: {
    title: "Az első oldalon vagy, de nem elöl",
    why: (keywords) => `A legtöbben az első néhány találatra kattintanak, te ezeknél hátrébb jelensz meg: ${keywords}.`,
    action: "A találatban megjelenő cím és leírás, valamint az oldal tartalmának finomítása segíthet.",
  },
};

// Kártyák típusonként összevonva, hogy ugyanaz a tanács ne ismétlődjön. A sorrendet a findings adja.
export function opportunityCards(findings = [], keywords = []) {
  const visible = findings.filter((finding) => finding.category === "novekedes" && GROUPS[finding.type]);
  const cards = [...new Set(visible.map((finding) => finding.type))].map((type) => ({
    key: type,
    title: GROUPS[type].title,
    why: GROUPS[type].why(list(visible.filter((finding) => finding.type === type))),
    action: GROUPS[type].action,
  }));

  // A top 20-on kívüli térképes helyezés nem jelenti, hogy nincs profil, ezért ezt nem állítjuk.
  const missingOnMaps = keywords.filter((k) => !k.error && k.maps && k.maps.rank === null);
  if (missingOnMaps.length) {
    cards.push({
      key: "cegprofil",
      title: "Google Cégprofil: a térképes találatokban sem látszol",
      why: `A térképes találatok első 20 helyén nem jelensz meg ezeknél: ${list(missingOnMaps)}.`,
      action: "Érdemes ellenőrizni, hogy a Cégprofil létezik-e és teljes-e: kategóriák, szolgáltatási terület, képek, vélemények.",
    });
  }
  return cards;
}
