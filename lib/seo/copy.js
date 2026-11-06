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

// A küszöbök induló becslések, az első valós riportok után finomítandók.
const MIN_RESULT_IMPRESSIONS = 20;
const MIN_SECOND_PAGE_IMPRESSIONS = 10;
const LOW_RESULT_CTR = 0.02;
const MIN_PAGE_VISITORS = 15;
export const TARGET_IMPRESSIONS = 500; // Lehel döntése: ez alatt csak az elérés a cél, a többi tipp zaj.
const NAMED_COMPETITORS = 3;
const NOT_SALES_PAGE = /(adatvedelem|adatkezeles|impresszum|impressum|aszf|privacy|cookie|suti)/i;

const nf = new Intl.NumberFormat("hu-HU");
const pageName = (path) => (path === "/" ? "a főoldal" : `a ${path} oldal`);
const rankOf = (row) => Math.round(row.position); // A kiírt helyezés dönti el az oldalt, így nem lehet „10. hely, második oldal”.
const place = (position) => `${Math.round(position)}. hely`;
const quoted = (text) => `${/^[aáeéiíoóöőuúüű]/i.test(text) ? "az" : "a"} „${text}”`;
const mostSeen = (rows) => [...rows].sort((a, b) => b.impressions - a.impressions)[0];

function clickthroughAdvice(results) {
  const low = results.filter((r) => rankOf(r) <= 10 && r.impressions >= MIN_RESULT_IMPRESSIONS && r.clicks / r.impressions < LOW_RESULT_CTR);
  const row = mostSeen(low);
  if (!row) return null;
  const numbers = `${nf.format(row.impressions)} megjelenés, ${nf.format(row.clicks)} kattintás`;
  if (rankOf(row) < 4) {
    return {
      title: `Találat átírása: „${row.query}”`,
      text: `Erre a keresésre elöl vagy, a ${place(row.position)} körül (${numbers}), mégis kevesen kattintanak. Itt ${pageName(row.page)} jelenik meg, ennek a Google-találatban látszó címét és leírását kell átírni.`,
    };
  }
  return {
    title: `Előrébb kerülni: „${row.query}”`,
    text: `Erre a keresésre a ${place(row.position)} körül vagy (${numbers}). Itt ${pageName(row.page)} jelenik meg, ezt kell előrébb hozni, mert a találati lista végén kevesen kattintanak.`,
  };
}

function reachAdvice(results, keywords) {
  const row = mostSeen(results.filter((r) => rankOf(r) > 10 && rankOf(r) <= 20 && r.impressions >= MIN_SECOND_PAGE_IMPRESSIONS));
  if (row) {
    return {
      title: `Első oldalra kerülni: „${row.query}”`,
      step: `Következő lépés: első oldalra kerülni ${quoted(row.query)} keresésre.`,
      text: `Erre a keresésre a ${place(row.position)} körül vagy, a második oldalon (${nf.format(row.impressions)} megjelenés). Itt ${pageName(row.page)} jelenik meg: ezt kell erre a keresésre megerősíteni, vagy külön oldal kell rá.`,
    };
  }
  const missing = keywords.filter((k) => !k.error && k.rank === null);
  if (!missing.length) return null;
  const [first] = missing;
  const rivals = first.competitors?.slice(0, NAMED_COMPETITORS).join(", ");
  const others = missing.length - 1;
  return {
    title: `Külön aloldal: „${first.keyword}”`,
    step: `Következő lépés: külön aloldal ${quoted(first.keyword)} keresésre.`,
    text: `Erre a keresésre nem vagy az első 20 találatban.${rivals ? ` Előtted áll például: ${rivals}.` : ""} Ehhez külön aloldal kell.${others ? ` További ${others} mért keresésnél ugyanez a helyzet.` : ""}`,
  };
}

// Nulla gombnyomást csak ott állítunk, ahol a mérés bizonyítottan működik (volt már esemény).
function buttonAdvice(pages, hasEvents, partial) {
  if (partial || !hasEvents) return null;
  const sales = pages.filter((p) => p.path !== "Others" && !NOT_SALES_PAGE.test(p.path) && p.visitors >= MIN_PAGE_VISITORS);
  const silent = sales.filter((p) => p.clickers === 0).sort((a, b) => b.visitors - a.visitors)[0];
  if (!silent) return null;
  const best = sales.filter((p) => p.clickers > 0).sort((a, b) => b.clickers / b.visitors - a.clickers / a.visitors)[0];
  const compare = best ? `, miközben ${pageName(best.path)} látogatóinak ${Math.round((best.clickers / best.visitors) * 100)}%-a nyomott` : "";
  return {
    title: `Gomb és ajánlat: ${silent.path === "/" ? "főoldal" : silent.path}`,
    text: `Itt ${nf.format(silent.visitors)} látogatóból senki nem nyomott gombot${compare}. Erre az oldalra jobban látható ajánlat és gomb kell.`,
  };
}

// Search Console-adat nélkül (null) nem tudjuk, hol tart, ezért nem számít célérték alattinak.
export const belowImpressionTarget = (impressions) => impressions !== null && impressions < TARGET_IMPRESSIONS;
export const FUNNEL_LOCK_TEXT = `Érd el a havi ${nf.format(TARGET_IMPRESSIONS)} megjelenést`;

// A célérték alatt egyetlen teendő van, a popupok tipp nélkül maradnak. Felette lépésenként a legkonkrétabb javaslat,
// és a fő teendő: a meglévő forgalom javítása a leggyorsabb, ezért az áll elöl. Search Console-adat nélkül az impressions null.
export function stepAdvice({ results = [], keywords = [], pages = [], hasEvents = false, partial = false, impressions = null }) {
  if (belowImpressionTarget(impressions)) {
    return {
      impressions: null,
      visitors: null,
      clicks: null,
      next: {
        title: `Első cél: ${nf.format(TARGET_IMPRESSIONS)} Google-megjelenés havonta. Most: ${nf.format(impressions)}.`,
        text: reachAdvice(results, keywords)?.step ?? "Következő lépés: bővítsük a mért kulcsszavak listáját.",
      },
    };
  }
  const advice = {
    impressions: reachAdvice(results, keywords),
    visitors: clickthroughAdvice(results),
    clicks: buttonAdvice(pages, hasEvents, partial),
  };
  const fallback =
    partial || impressions === null
      ? { title: "Még gyűlik az adat", text: "Ennyi adatból még nem lehet megbízható javaslatot adni. A következő havi riportnál újra megnézzük." }
      : { title: "Nincs kiemelt teendő", text: "Ebben a hónapban egyik lépésnél sem látszik kiugró gyengeség." };
  return { ...advice, next: advice.clicks ?? advice.visitors ?? advice.impressions ?? fallback };
}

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
