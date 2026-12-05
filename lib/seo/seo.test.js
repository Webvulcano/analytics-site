import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTasks, checklistView, groupKeywords, matchingPage } from "./checks.js";
import { belowImpressionTarget, growthNote, mapsBand, opportunityCards, rankBand, stepAdvice } from "./copy.js";
import { parsePage, parseSitemap, sameSiteUrl } from "./pages.js";
import { buildSnapshot, readSnapshot } from "./snapshot.js";
import { buildFunnels, isGoogleHost } from "./funnel.js";
import { historyStart, monthsUntil, reportPeriod, sumByMonth } from "./period.js";
import { FINDING_TYPES, buildFindings } from "./rules.js";
import { buildMonthlyRows, compareMilestone } from "./stats.js";
import { domainOf, medianRank, mergeMeasurements, parseMaps, parseOrganic, planMeasurements, summarizeKeyword, withoutExcluded } from "./serp.js";
import { fillDays, funnelWindows, monthComparison, withTraffic, trendSeries, trendStart } from "./trend.js";
import { buttonCount, ctaButtonsOf, ctaRows, ctaTotals, countsByEvent, shareOf } from "./cta.js";
import { cleanKeywords, MAX_KEYWORDS, MAX_SEEDS, parseSeeds, pickSuggestions } from "./suggest.js";
import { closedMonths, keywordPositions, missingMonths, monthlyPositionView, monthlyRows, monthRange, positionBand, TOP_QUERIES } from "./monthly.js";
import { keywordRows as keywordRowsMain } from "./keywords.js";

test("parseSeeds: vessző és sor is elválaszt, kisbetűs, ismétlés nélkül", () => {
  assert.deepEqual(parseSeeds(" Reklámfilm  készítés,\ncéges videó;reklámfilm készítés\n\n"), ["reklámfilm készítés", "céges videó"]);
});

test("parseSeeds: üres mező üres lista, a túl hosszú és a jelekből álló kiesik, legfeljebb 20", () => {
  assert.deepEqual(parseSeeds("  \n "), []);
  assert.deepEqual(parseSeeds(`${"a".repeat(81)}, ---, jó`), ["jó"]);
  assert.equal(parseSeeds(Array.from({ length: 30 }, (_, i) => `szo${i}`).join(",")).length, MAX_SEEDS);
});

test("cleanKeywords: egységesít, de 20 fölött és érvénytelen elemnél nem menthető", () => {
  assert.deepEqual(cleanKeywords([" Reklámfilm ", "reklámfilm", "céges videó"]), ["reklámfilm", "céges videó"]);
  assert.equal(cleanKeywords(Array.from({ length: MAX_KEYWORDS + 1 }, (_, i) => `szo${i}`)), null);
  assert.equal(cleanKeywords(["jó", "---"]), null);
  assert.equal(cleanKeywords("nem lista"), null);
  assert.deepEqual(cleanKeywords([]), []);
});

test("pickSuggestions: kiszűri a nulla keresést, a listán lévőt és a márkanevet", () => {
  const rows = [
    { keyword: "céges videó", search_volume: 50 },
    { keyword: "Reklámfilm készítés", search_volume: 720 },
    { keyword: "nincs keresés", search_volume: 0 },
    { keyword: "ismeretlen keresés", search_volume: null },
    { keyword: "esküvői fotós", search_volume: 9000 },
    { keyword: "still soul production", search_volume: 90 },
    { keyword: "stillsoul ár", search_volume: 30 },
    { keyword: "reklámfilm készítés", search_volume: 720 },
  ];
  assert.deepEqual(pickSuggestions(rows, { existing: ["Esküvői fotós"], brandTerms: ["stillsoul", "still soul"] }), [
    { keyword: "reklámfilm készítés", volume: 720 },
    { keyword: "céges videó", volume: 50 },
  ]);
});

test("pickSuggestions: legfeljebb 50 találat, üres válaszra üres lista", () => {
  const rows = Array.from({ length: 80 }, (_, i) => ({ keyword: `szo${i}`, search_volume: i + 1 }));
  const picked = pickSuggestions(rows);
  assert.equal(picked.length, 50);
  assert.equal(picked[0].volume, 80);
  assert.deepEqual(pickSuggestions(null), []);
});

const OWN = "stillsoulproduction.hu";

test("domainOf: a breadcrumbból olvas, a google.com nem domain", () => {
  assert.equal(domainOf({ domain: "google.com", breadcrumb: "https://www.dorafilm.hu › eskuvo" }), "dorafilm.hu");
  assert.equal(domainOf({ domain: "www.viatom.hu", breadcrumb: "" }), "viatom.hu");
  assert.equal(domainOf({ domain: "google.com", breadcrumb: "1,4 E megtekintés" }), null);
  assert.equal(domainOf({ domain: "www.google.com" }), null);
});

test("parseOrganic: csak az organikus elemek", () => {
  const rows = parseOrganic([
    { type: "local_pack", rank_group: 1, domain: "www.google.com" },
    { type: "organic", rank_group: 1, domain: "google.com", breadcrumb: "https://a.hu" },
  ]);
  assert.deepEqual(rows, [{ rank: 1, domain: "a.hu" }]);
});

test("medianRank: a hiányzó mérés rosszabb minden helyezésnél", () => {
  assert.equal(medianRank([3, 5, 9]), 5);
  assert.equal(medianRank([3, null, null]), null);
  assert.equal(medianRank([3, 5, null]), 5);
  assert.equal(medianRank([3, null]), null);
  assert.equal(medianRank([]), null);
});

test("summarizeKeyword: versenytárs legalább 2 mérésből, saját és kizárt domain nélkül", () => {
  const summary = summarizeKeyword({
    keyword: "esküvői videós budapest",
    organicRuns: [
      [{ rank: 1, domain: "a.hu" }, { rank: 2, domain: "joszaki.hu" }, { rank: 3, domain: "egyszeri.hu" }, { rank: 4, domain: OWN }, { rank: 5, domain: "mogotte.hu" }],
      [{ rank: 1, domain: "b.hu" }, { rank: 2, domain: "a.hu" }, { rank: 6, domain: `www2.${OWN}` }, { rank: 7, domain: "mogotte.hu" }],
      [{ rank: 1, domain: "a.hu" }, { rank: 2, domain: "b.hu" }, { rank: 3, domain: null }],
    ],
    mapsRun: null,
    ownDomain: OWN,
    excluded: ["joszaki.hu"],
  });
  assert.equal(summary.rank, 6);
  assert.deepEqual(summary.measurements, [4, 6, null]);
  assert.deepEqual(summary.competitors, ["a.hu", "b.hu"]);
  assert.equal(summary.maps, null);
});

test("summarizeKeyword: térképen névvel is felismeri a saját céget", () => {
  const summary = summarizeKeyword({
    keyword: "esküvői videós",
    organicRuns: [[]],
    mapsRun: parseMaps([
      { rank_group: 1, title: "Első Stúdió", domain: "www.elso.hu" },
      { rank_group: 2, title: "Kizárt", domain: "joszaki.hu" },
      { rank_group: 3, title: "StillSoul Production" },
      { rank_group: 4, title: "Mögöttünk" },
    ]),
    ownDomain: OWN,
    brandTerms: ["stillsoul"],
    excluded: ["joszaki.hu"],
  });
  assert.deepEqual(summary.maps, { rank: 3, competitors: ["Első Stúdió"] });
});

test("buildFindings: besorolás, sorrend, a jó helyezés és a hibás kulcsszó kimarad", () => {
  const findings = buildFindings([
    { keyword: "c", rank: 7, measurements: [7, 7, 8], competitors: [] },
    { keyword: "a", rank: null, measurements: [null, null, null], competitors: ["x.hu"], maps: { rank: null } },
    { keyword: "b", rank: 15, measurements: [15, 14, 16], competitors: [] },
    { keyword: "jo", rank: 2, measurements: [2, 2, 3], competitors: [] },
    { keyword: "hibas", error: true },
  ]);
  assert.deepEqual(findings.map((f) => f.type), [FINDING_TYPES.SECOND_PAGE, FINDING_TYPES.MISSING, FINDING_TYPES.LOW_FIRST_PAGE]);
  assert.equal(findings[1].key, `${FINDING_TYPES.MISSING}:a`);
  assert.equal(findings[1].evidence.mapsMeasured, true);
  assert.ok(findings.every((f) => f.evidence && f.category === "novekedes"));
});

test("withoutExcluded: a régi mérésből is kiszűri a kizárt domaint, a hibás kulcsszót nem bántja", () => {
  const filtered = withoutExcluded(
    [{ keyword: "a", competitors: ["mywed.com", "x.mywed.com", "jo.hu"] }, { keyword: "b", error: true }],
    ["mywed.com"]
  );
  assert.deepEqual(filtered, [{ keyword: "a", competitors: ["jo.hu"] }, { keyword: "b", error: true }]);
});

test("opportunityCards: típusonként egy kártya, a sorrend és a Cégprofil-kártya a mérésből jön", () => {
  const keywords = [
    { keyword: "z", rank: null, measurements: [null], competitors: [], maps: { rank: null } },
    { keyword: "a", rank: null, measurements: [null], competitors: [], maps: { rank: 2 } },
    { keyword: "m", rank: 15, measurements: [15], competitors: [] },
    { keyword: "hibas", error: true },
  ];
  const cards = opportunityCards(buildFindings(keywords), keywords);
  assert.deepEqual(cards.map((c) => c.key), [FINDING_TYPES.SECOND_PAGE, FINDING_TYPES.MISSING, "cegprofil"]);
  assert.ok(cards[1].why.indexOf("„z”") < cards[1].why.indexOf("„a”"));
  assert.ok(cards[2].why.includes("„z”"));
  assert.ok(!cards[2].why.includes("„a”"));
  assert.deepEqual(opportunityCards([{ type: "ismeretlen", category: "novekedes" }], []), []);
});

test("growthNote: csak valódi növekedésnél van mondat", () => {
  const gsc = (clicks, previous) => ({ current: { clicks }, previous: { clicks: previous } });
  assert.ok(growthNote(gsc(24, 10)).includes("10 helyett 24"));
  assert.equal(growthNote(gsc(10, 10)), null);
  assert.equal(growthNote(gsc(5, 10)), null);
  assert.equal(growthNote(null), null);
});

test("rankBand és mapsBand: pontos sorszám helyett sáv", () => {
  assert.equal(rankBand(null), "Nincs a top 20-ban");
  assert.equal(rankBand(10), "1. oldal");
  assert.equal(rankBand(11), "2. oldal");
  assert.equal(mapsBand(3), "Top 3");
  assert.equal(mapsBand(4), "Top 20");
});

test("reportPeriod: előző teljes hónap, évhatáron is", () => {
  assert.deepEqual(reportPeriod(null, new Date("2026-11-05T06:00:00Z")), {
    start: "2026-10-01", end: "2026-10-31", prevStart: "2026-09-01", prevEnd: "2026-09-30",
  });
  assert.deepEqual(reportPeriod(null, new Date("2027-01-05T06:00:00Z")), {
    start: "2026-12-01", end: "2026-12-31", prevStart: "2026-11-01", prevEnd: "2026-11-30",
  });
  assert.equal(reportPeriod("2026-02").end, "2026-02-28");
  assert.equal(reportPeriod("2026-13"), null);
  assert.equal(reportPeriod("rossz"), null);
});

const FUNNEL_PERIOD = { start: "2026-11-01", end: "2026-11-30", prevStart: "2026-10-01", prevEnd: "2026-10-31" };
const FUNNEL_GSC = { current: { clicks: 60, impressions: 2000 }, previous: { clicks: 40, impressions: 1500 } };
const traffic = (measuredFrom, allVisitors = 200) => ({
  measuredFrom,
  all: { visitors: allVisitors, clicks: 40, clickers: 30 },
  google: { visitors: 50, clicks: 20, clickers: 10 },
});
const values = (view) => view.steps.map((step) => step.value);

test("isGoogleHost: a Google-domainek és az app igen, a többi nem", () => {
  for (const host of ["google.com", "google.hu", "www.google.co.uk", "com.google.android.googlequicksearchbox"]) {
    assert.equal(isGoogleHost(host), true, host);
  }
  for (const host of ["", null, "mail.google.com", "bing.com", "googleads.g.doubleclick.net"]) {
    assert.equal(isGoogleHost(host), false, String(host));
  }
});

test("buildFunnels: a két nézet teteje azonos, az alja a saját forrásból jön", () => {
  const funnels = buildFunnels({ gsc: FUNNEL_GSC, current: traffic("2026-11-01"), previous: traffic("2026-10-01"), period: FUNNEL_PERIOD });
  assert.deepEqual(values(funnels.google), [2000, 60, 20]); // A Google-látogató a GSC-kattintás.
  assert.deepEqual(values(funnels.total), [2000, 200, 40]);
  assert.equal(funnels.google.steps[0].label, "Google-megjelenés");
  assert.equal(funnels.total.steps[0].label, "Google-megjelenés");
  assert.equal(funnels.partialFrom, null);
});

test("buildFunnels: az összesítettben nincs megjelenés → látogató arány, a kattintási arány egyedi látogatóból számol", () => {
  const funnels = buildFunnels({ gsc: FUNNEL_GSC, current: traffic("2026-11-01"), previous: traffic("2026-10-01"), period: FUNNEL_PERIOD });
  assert.equal(funnels.google.entryRate, 60 / 2000);
  assert.equal(funnels.total.entryRate, null);
  assert.equal(funnels.google.clickRate, 10 / 50);
  assert.equal(funnels.total.clickRate, 30 / 200);
});

test("buildFunnels: hónap közben indult mérésnél figyelmeztet, az arányt a látható számokból adja", () => {
  const empty = { measuredFrom: null, all: { visitors: 0, clicks: 0, clickers: 0 }, google: { visitors: 0, clicks: 0, clickers: 0 } };
  const funnels = buildFunnels({ gsc: FUNNEL_GSC, current: traffic("2026-11-20"), previous: empty, period: FUNNEL_PERIOD });
  assert.equal(funnels.partialFrom, "2026-11-20");
  assert.equal(funnels.google.entryRate, 60 / 2000);
  assert.equal(funnels.google.steps[1].previous, 40); // GSC-ből az előző időszak is megvan.
  assert.equal(funnels.google.steps[2].previous, null);
  assert.equal(funnels.google.steps[0].previous, 1500);
});

test("buildFunnels: késői első látogatás nem részleges, ha az előző hónapban már volt mérés", () => {
  const funnels = buildFunnels({ gsc: FUNNEL_GSC, current: traffic("2026-11-03"), previous: traffic("2026-10-01"), period: FUNNEL_PERIOD });
  assert.equal(funnels.partialFrom, null);
  assert.equal(funnels.google.steps[1].previous, 40);
  assert.equal(funnels.google.steps[2].previous, 20);
});

test("buildFunnels: Vercel-adat vagy keresési adat nélkül sem dől el", () => {
  const noTraffic = buildFunnels({ gsc: FUNNEL_GSC, current: null, previous: null, period: FUNNEL_PERIOD });
  assert.deepEqual(values(noTraffic.google), [2000, 60, null]);
  assert.deepEqual(noTraffic.google.steps.map((s) => s.vercel), [undefined, false, true]);
  assert.equal(noTraffic.hasTraffic, false);
  assert.equal(noTraffic.google.clickRate, null);
  const noGsc = buildFunnels({ gsc: null, current: traffic("2026-11-01"), previous: traffic("2026-10-01"), period: FUNNEL_PERIOD });
  assert.deepEqual(values(noGsc.total), [null, 200, 40]);
  assert.equal(noGsc.google.entryRate, null);
});

test("buildFunnels: 100% fölötti arányt nem mutat", () => {
  const funnels = buildFunnels({ gsc: { current: { clicks: 40, impressions: 30 }, previous: { clicks: 0, impressions: 0 } }, current: traffic("2026-11-01"), previous: traffic("2026-10-01"), period: FUNNEL_PERIOD });
  assert.equal(funnels.google.entryRate, null);
});

test("historyStart: 12 hónap, de a Vercel 366 napos ablakán belül csak teljes hónap", () => {
  assert.equal(historyStart("2026-10-31", "2026-11-06"), "2025-12-01");
  assert.equal(historyStart("2026-11-30", "2026-12-05"), "2026-01-01");
  assert.equal(historyStart("2026-03-31", "2026-04-05"), "2025-05-01");
});

test("monthsUntil és sumByMonth: évhatáron is", () => {
  assert.deepEqual(monthsUntil("2026-02", 3), ["2025-12", "2026-01", "2026-02"]);
  assert.deepEqual(
    sumByMonth([{ keys: ["2026-10-01"], impressions: 2 }, { keys: ["2026-10-31"], impressions: 3 }, { keys: ["2026-11-01"], impressions: 1 }]),
    { "2026-10": 5, "2026-11": 1 }
  );
});

test("buildFunnels: a mérés előtti hónap null, a mért hónap hiánya 0, a sor a riport hónapjával zár", () => {
  const history = {
    firstMonth: "2026-10",
    all: { visitors: { "2026-10": 100 }, clicks: { "2026-10": 9 } },
    google: { visitors: { "2026-10": 40 }, clicks: {} },
  };
  const funnels = buildFunnels({
    gsc: { ...FUNNEL_GSC, monthly: { "2026-09": 30, "2026-11": 80 }, monthlyClicks: { "2026-10": 12, "2026-11": 20 } },
    current: traffic("2026-11-01"), previous: traffic("2026-10-01"), history, period: FUNNEL_PERIOD,
  });
  assert.deepEqual(funnels.google.steps[0].series.map((p) => [p.month, p.value]), [["2026-09", 30], ["2026-10", 0], ["2026-11", 80]]);
  assert.deepEqual(funnels.google.steps[1].series.map((p) => p.value), [null, 12, 20]);
  assert.deepEqual(funnels.google.steps[2].series.map((p) => p.value), [null, 0, 0]);
  assert.deepEqual(funnels.total.steps[1].series.map((p) => p.value), [null, 100, 0]);
});

test("buildFunnels: havi sor nélküli régi riport a két ismert hónapot mutatja", () => {
  const funnels = buildFunnels({ gsc: FUNNEL_GSC, current: null, previous: null, period: FUNNEL_PERIOD });
  assert.deepEqual(funnels.google.steps[0].series.map((p) => p.value), [1500, 2000]);
  assert.deepEqual(funnels.google.steps[1].series.map((p) => p.value), [null, null]);
});

const ADVICE_RESULTS = [
  { query: "hallásvizsgálat győr", page: "/", impressions: 103, clicks: 2, position: 9.1 },
  { query: "phonak", page: "/phonak", impressions: 46, clicks: 0, position: 2.4 },
  { query: "hallókészülék győr", page: "/kapcsolat", impressions: 42, clicks: 0, position: 10.5 },
  { query: "ritka", page: "/x", impressions: 5, clicks: 0, position: 12 },
];
const ADVICE_PAGES = [
  { path: "/", visitors: 196, clickers: 30 },
  { path: "/hallokeszulekek", visitors: 34, clickers: 0 },
  { path: "/adatvedelem", visitors: 60, clickers: 0 },
  { path: "Others", visitors: 90, clickers: 0 },
  { path: "/blog", visitors: 7, clickers: 0 },
];

test("stepAdvice: lépésenként konkrét keresést, oldalt és számot nevez meg", () => {
  const advice = stepAdvice({ results: ADVICE_RESULTS, pages: ADVICE_PAGES, hasEvents: true });
  assert.equal(advice.visitors.title, "Előrébb kerülni: „hallásvizsgálat győr”");
  assert.match(advice.visitors.text, /9\. hely körül vagy \(103 megjelenés, 2 kattintás\).*a főoldal/);
  assert.equal(advice.impressions.title, "Első oldalra kerülni: „hallókészülék győr”");
  assert.match(advice.impressions.text, /11\. hely.*42 megjelenés.*a \/kapcsolat oldal/);
  assert.equal(advice.clicks.title, "Gomb és ajánlat: /hallokeszulekek");
  assert.match(advice.clicks.text, /34 látogatóból senki.*a főoldal látogatóinak 15%-a/);
  assert.equal(advice.next, advice.clicks);
});

test("stepAdvice: a 10-re kerekedő helyezés az első oldal, nem a második", () => {
  const advice = stepAdvice({ results: [{ query: "q", page: "/", impressions: 42, clicks: 0, position: 10.47 }] });
  assert.equal(advice.impressions, null);
  assert.match(advice.visitors.text, /10\. hely körül/);
});

test("stepAdvice: elöl lévő, kevés kattintású találatnál a címet és a leírást kéri", () => {
  const advice = stepAdvice({ results: [ADVICE_RESULTS[1]] });
  assert.equal(advice.visitors.title, "Találat átírása: „phonak”");
  assert.match(advice.visitors.text, /2\. hely.*címét és leírását/);
});

test("stepAdvice: esemény nélkül vagy részleges hónapban nem állít nulla gombnyomást", () => {
  assert.equal(stepAdvice({ pages: ADVICE_PAGES, hasEvents: false }).clicks, null);
  assert.equal(stepAdvice({ pages: ADVICE_PAGES, hasEvents: true, partial: true }).clicks, null);
});

test("stepAdvice: keresési adat nélkül a mért kulcsszót és a versenytársakat nevezi meg", () => {
  const keywords = [
    { keyword: "jó", rank: 3, competitors: [] },
    { keyword: "hibás", error: "x" },
    { keyword: "esküvői fotós", rank: null, competitors: ["a.hu", "b.hu", "c.hu", "d.hu"] },
    { keyword: "esküvői film", rank: null, competitors: [] },
  ];
  const advice = stepAdvice({ keywords });
  assert.equal(advice.impressions.title, "Külön aloldal: „esküvői fotós”");
  assert.match(advice.impressions.text, /a\.hu, b\.hu, c\.hu\./);
  assert.doesNotMatch(advice.impressions.text, /d\.hu/);
  assert.match(advice.impressions.text, /További 1 mért/);
  assert.equal(advice.next, advice.impressions);
});

test("stepAdvice: konkrétum hiányában nem talál ki javaslatot", () => {
  assert.equal(stepAdvice({}).next.title, "Még gyűlik az adat");
  assert.equal(stepAdvice({ impressions: 5000, partial: true }).next.title, "Még gyűlik az adat");
  assert.equal(stepAdvice({ impressions: 5000 }).next.title, "Nincs kiemelt teendő");
  assert.equal(stepAdvice({ impressions: 5000 }).visitors, null);
});

test("stepAdvice: 500 megjelenés alatt csak a cél és egy lépés látszik", () => {
  const keywords = [{ keyword: "esküvői videós budapest", rank: null, competitors: ["a.hu"] }];
  const advice = stepAdvice({ keywords, results: ADVICE_RESULTS, pages: ADVICE_PAGES, hasEvents: true, impressions: 499 });
  assert.equal(advice.next.title, "Első cél: 500 Google-megjelenés havonta. Most: 499.");
  assert.equal(advice.next.text, "Következő lépés: első oldalra kerülni a „hallókészülék győr” keresésre.");
  assert.deepEqual([advice.impressions, advice.visitors, advice.clicks], [null, null, null]);
  assert.equal(stepAdvice({ keywords, impressions: 85 }).next.text, "Következő lépés: külön aloldal az „esküvői videós budapest” keresésre.");
});

test("stepAdvice: elérési javaslat nélkül is van lépés 500 alatt", () => {
  assert.equal(stepAdvice({ impressions: 0 }).next.text, "Következő lépés: bővítsük a mért kulcsszavak listáját.");
});

test("belowImpressionTarget: 500 alatt igaz, adat nélkül és 500-nál hamis", () => {
  assert.equal(belowImpressionTarget(499), true);
  assert.equal(belowImpressionTarget(0), true);
  assert.equal(belowImpressionTarget(500), false);
  assert.equal(belowImpressionTarget(null), false);
});

test("stepAdvice: pontosan 500-nál már a többi tipp jön", () => {
  const advice = stepAdvice({ results: ADVICE_RESULTS, pages: ADVICE_PAGES, hasEvents: true, impressions: 500 });
  assert.equal(advice.next, advice.clicks);
  assert.ok(advice.visitors);
});

const DAY = 86400000;
const NOW = Date.parse("2026-11-06T00:00:00Z");
const ago = (days) => new Date(NOW - days * DAY).toISOString();

test("planMeasurements: friss adatért nem fizet, újat és elavultat kér", () => {
  const stored = [
    { keyword: "friss", measured_at: ago(79), volume_at: ago(364) },
    { keyword: "regi", measured_at: ago(80), volume_at: ago(365) },
    { keyword: "volume nelkul", measured_at: ago(1), volume_at: null },
  ];
  assert.deepEqual(planMeasurements(["friss", "regi", "volume nelkul", "uj"], stored, NOW), {
    measure: ["regi", "uj"],
    volume: ["regi", "volume nelkul", "uj"],
  });
});

test("planMeasurements: listából kivett és visszatett kulcsszó ingyen van, amíg friss", () => {
  const stored = [{ keyword: "vissza", measured_at: ago(5), volume_at: ago(5) }, { keyword: "masik", measured_at: ago(5), volume_at: ago(5) }];
  assert.deepEqual(planMeasurements(["vissza"], stored, NOW), { measure: [], volume: [] });
});

test("mergeMeasurements: a régi dátum marad, csak a változott sor mentődik", () => {
  const stored = [{ keyword: "regi", rank: 4, measurements: [4], competitors: ["a.hu"], maps: null, measured_at: ago(5), volume: 90, volume_at: ago(5) }];
  const now = new Date(NOW).toISOString();
  const { rows, keywords } = mergeMeasurements({
    wanted: ["uj", "regi"],
    stored,
    measured: [{ keyword: "uj", rank: null, measurements: [null], competitors: [], maps: null }],
    volumes: [{ keyword: "UJ", volume: 1600 }],
    volumeKeywords: ["uj"],
    now,
  });
  assert.deepEqual(rows.map((r) => [r.keyword, r.measured_at, r.volume, r.volume_at]), [["uj", now, 1600, now]]);
  assert.deepEqual(keywords.map((k) => k.keyword), ["uj", "regi"]);
  assert.equal(keywords[1].measuredAt, ago(5));
  assert.equal(keywords[1].volume, 90);
  assert.equal(keywords[1].rank, 4);
});

test("mergeMeasurements: hibás mérés nem írja felül a régit, sikertelen keresésszám-hívásnál a régi szám marad", () => {
  const stored = [{ keyword: "a", rank: 2, measured_at: ago(100), volume: 50, volume_at: ago(400) }];
  const { rows, keywords } = mergeMeasurements({
    wanted: ["a", "b"], stored, measured: [{ keyword: "a", error: true }, { keyword: "b", error: true }],
    volumes: null, volumeKeywords: ["a", "b"], now: new Date(NOW).toISOString(),
  });
  assert.deepEqual(rows, []);
  assert.equal(keywords[0].rank, 2);
  assert.equal(keywords[0].volume, 50);
  assert.equal(keywords[1].error, true);
});

test("mergeMeasurements: Google-adat nélküli keresésszám is dátumot kap, hogy ne kérjük újra", () => {
  const now = new Date(NOW).toISOString();
  const { rows } = mergeMeasurements({ wanted: ["a"], volumes: [], volumeKeywords: ["a"], now });
  assert.equal(rows[0].volume, null);
  assert.equal(rows[0].volume_at, now);
});

const STATS_HISTORY = {
  firstMonth: "2026-10",
  all: { visitors: { "2026-10": 40, "2026-11": 50 }, clicks: { "2026-11": 2 } },
  google: { visitors: { "2026-10": 4, "2026-11": 5 }, clicks: { "2026-11": 1 } },
};

test("buildMonthlyRows: csak lezárt hónap, mérés előtt null, utána valódi 0", () => {
  const gsc = { monthly: { "2026-09": 32, "2026-10": 85 }, monthlyClicks: { "2026-10": 24 } };
  const rows = buildMonthlyRows({ gsc, history: STATS_HISTORY, reportMonth: "2026-11", currentMonth: "2026-11" });
  assert.deepEqual(rows.map((r) => r.month), ["2026-09-01", "2026-10-01"]);
  assert.deepEqual(rows[0], { month: "2026-09-01", impressions: 32, search_clicks: 0, visitors_all: null, visitors_google: null, cta_all: null, cta_google: null, traffic_partial: false });
  assert.equal(rows[1].traffic_partial, true);
  assert.equal(rows[1].visitors_google, 4);
  assert.equal(rows[1].cta_all, null); // Az első gombnyomás előtt nincs bizonyíték, hogy mért a gomb.
});

test("buildMonthlyRows: forrás nélkül nincs sor", () => {
  assert.deepEqual(buildMonthlyRows({ gsc: null, history: null, reportMonth: "2026-10", currentMonth: "2026-11" }), []);
});

test("compareMilestone: a mérföldkő hónapja kimarad, előtte max. 3 hónap, részleges hónap nem számít a forgalomba", () => {
  const row = (month, impressions, visitors, partial = false) => ({ month: `${month}-01`, impressions, search_clicks: 1, visitors_google: visitors, cta_google: null, traffic_partial: partial });
  const stats = [row("2026-07", 1000, 1), row("2026-08", 10, null), row("2026-09", 20, 100, true), row("2026-10", 30, 50), row("2026-11", 999, 999), row("2026-12", 200, 70), row("2027-01", 400, 90)];
  const { beforeMonths, afterMonths, metrics } = compareMilestone(stats, "2026-11-15");
  assert.equal(beforeMonths, 3);
  assert.equal(afterMonths, 2);
  const by = Object.fromEntries(metrics.map((m) => [m.key, m]));
  assert.equal(by.impressions.before, 20);
  assert.equal(by.impressions.after, 300);
  assert.equal(by.visitors_google.before, 50);
  assert.equal(by.visitors_google.after, 80);
  assert.equal(by.cta_google.before, null);
});

test("compareMilestone: friss mérföldkőnél nincs utána-adat", () => {
  const { afterMonths, metrics } = compareMilestone([{ month: "2026-10-01", impressions: 85 }], "2026-11-01");
  assert.equal(afterMonths, 0);
  assert.equal(metrics[0].before, 85);
  assert.equal(metrics[0].after, null);
});

const PERIOD = reportPeriod("2026-10");
const SITE = { slug: "demo", site_url: "https://demo.hu", location_label: "Budapest" };
const page = (path, fields = {}) => ({ path, httpStatus: 200, title: `Cím ${path}`, description: "Leírás", h1: "Főcím", h1Count: 1, noindex: false, wordCount: 100, ...fields });
const snap = (fields) => buildSnapshot({ site: SITE, period: PERIOD, now: "2026-11-06T00:00:00.000Z", ...fields });
const taskOf = (tasks, key) => tasks.find((task) => task.key === key);

test("buildSnapshot: a hiányzó blokk missing, nem nulla, a forma mindig ugyanaz", () => {
  const snapshot = snap({});
  assert.equal(snapshot.schemaVersion, 1);
  for (const name of ["search", "keywords", "traffic", "pages", "profile"]) {
    assert.deepEqual(Object.keys(snapshot[name]), ["source", "status", "measuredAt"]);
    assert.equal(snapshot[name].status, "missing");
  }
});

test("readSnapshot: az új és a régi riport ugyanazt a nézetet adja", () => {
  const gsc = { current: { clicks: 1, impressions: 2 }, previous: { clicks: 0, impressions: 0 } };
  const serp = { keywords: [{ keyword: "a", rank: null }], locationLabel: "Budapest", runAt: "2026-11-05" };
  const fresh = readSnapshot(snap({ gsc, serp }));
  const legacy = readSnapshot({ gsc, serp });
  assert.equal(fresh.gsc.current.impressions, 2);
  assert.equal(legacy.gsc.current.impressions, 2);
  assert.deepEqual(fresh.serp, serp);
  assert.deepEqual(legacy.serp, serp);
  assert.equal(legacy.traffic, null);
  assert.equal(readSnapshot({}).gsc, null);
});

test("parsePage: cím, leírás, H1 és szószám, a szkript nem számít szövegnek", () => {
  const parsed = parsePage(`<html><head><title>Fot&oacute;s &amp; vide&#243;s</title><meta content="Rövid leírás" name="description"><meta name="robots" content="noindex"></head>
    <body><script>var x = "h1";</script><h1 class="a">Esküvői <b>fotós</b></h1><p>egy két három</p></body></html>`);
  assert.equal(parsed.title, "Fot&oacute;s & videós");
  assert.equal(parsed.description, "Rövid leírás");
  assert.equal(parsed.h1, "Esküvői fotós");
  assert.equal(parsed.h1Count, 1);
  assert.equal(parsed.noindex, true);
  assert.equal(parsed.wordCount, 5);
});

test("parsePage: hiányzó elemeknél null, nem hibázik", () => {
  const parsed = parsePage("<html><body></body></html>");
  assert.deepEqual([parsed.title, parsed.description, parsed.h1, parsed.h1Count, parsed.wordCount], [null, null, null, 0, 0]);
});

test("parseSitemap és sameSiteUrl: más host nem kérhető le, a www azonos", () => {
  assert.deepEqual(parseSitemap("<urlset><url><loc> https://demo.hu/a?x=1&amp;y=2 </loc></url></urlset>"), ["https://demo.hu/a?x=1&y=2"]);
  assert.equal(sameSiteUrl("https://www.demo.hu/a?x=1#b", "https://demo.hu"), "https://www.demo.hu/a");
  assert.equal(sameSiteUrl("https://mas.hu/a", "https://demo.hu"), null);
  assert.equal(sameSiteUrl("ftp://demo.hu/a", "https://demo.hu"), null);
});

test("groupKeywords: a hosszabb változat a többet keresett rövidebbhez kerül", () => {
  const groups = groupKeywords([
    { keyword: "családi fotózás", volume: 880 },
    { keyword: "karácsonyi fotózás", volume: 1600 },
    { keyword: "karácsonyi családi fotózás", volume: 320 },
    { keyword: "családi fotózás budapest", volume: 140 },
  ]);
  assert.deepEqual(groups.map((g) => [g.keyword.keyword, g.related]), [
    ["karácsonyi fotózás", ["karácsonyi családi fotózás"]],
    ["családi fotózás", ["családi fotózás budapest"]],
  ]);
});

test("matchingPage: ragozva és ékezet nélkül is talál, a főoldal nem aloldal", () => {
  const pages = [page("/", { title: "Esküvői fotós" }), page("/eskuvo-fotozas", { title: "Fotók" })];
  assert.equal(matchingPage("esküvői fotózás", pages)?.path, "/eskuvo-fotozas");
  assert.equal(matchingPage("portré fotózás", pages), null);
  assert.equal(matchingPage("esküvői fotós", [pages[0]]), null);
});

test("buildTasks: adat nélkül semmit nem állít hiányzónak", () => {
  const tasks = buildTasks(snap({}));
  assert.ok(tasks.every((task) => task.status === "unknown"));
  assert.equal(tasks.filter((task) => task.list === "gbp").length, 6);
  assert.ok(tasks.every((task, index) => task.position === index));
});

test("buildTasks: a mért oldalból és kulcsszóból konkrét teendő lesz", () => {
  const serp = { locationLabel: "Budapest", runAt: "2026-11-05", keywords: [
    { keyword: "esküvői fotós", rank: null, volume: 1600, competitors: ["a.hu", "b.hu", "c.hu"] },
    { keyword: "családi fotózás", rank: null, volume: 880, competitors: [] },
    { keyword: "portré fotózás", rank: 14, volume: 100, competitors: [] },
    { keyword: "rendezvényfotós", rank: 4, volume: 50, competitors: [] },
    { keyword: "hibás", error: true },
  ] };
  const pages = { hasSitemap: false, items: [page("/"), page("/rolunk", { title: "Cím /" }), page("/csaladi-fotozas", { description: null })] };
  const tasks = buildTasks(snap({ serp, pages }));
  assert.equal(taskOf(tasks, "web.sitemap").status, "todo");
  assert.match(taskOf(tasks, "web.titles-unique").detail, /\/rolunk/);
  assert.match(taskOf(tasks, "web.descriptions").detail, /\/csaladi-fotozas/);
  const wedding = taskOf(tasks, "web.keyword.eskuvoi-fotos");
  assert.equal(wedding.title, "Külön aloldal: „esküvői fotós”");
  assert.equal(wedding.detail, "Előtted: a.hu, b.hu");
  assert.equal(wedding.evidence.volume, 1600);
  assert.equal(taskOf(tasks, "web.keyword.csaladi-fotozas").title, "Meglévő oldal erősítése: „családi fotózás”");
  assert.equal(taskOf(tasks, "web.keyword.portre-fotozas").title, "Első oldalra kerülni: „portré fotózás”");
  assert.equal(taskOf(tasks, "web.keyword.rendezvenyfotos").status, "done");
  assert.ok(!tasks.some((task) => task.key.includes("hibas")));
  const open = tasks.filter((task) => task.key.startsWith("web.keyword") && task.status === "todo").map((task) => task.key);
  assert.deepEqual(open, ["web.keyword.portre-fotozas", "web.keyword.csaladi-fotozas", "web.keyword.eskuvoi-fotos"]);
});

test("buildTasks: 500 felett a forgalomjavítás is teendő, a tárolt forgalomból", () => {
  const gsc = { current: { clicks: 5, impressions: 600 }, previous: { clicks: 1, impressions: 100 }, monthly: {}, results: [{ query: "fotós", page: "/", clicks: 1, impressions: 200, position: 8 }] };
  const slice = { visitors: 10, clicks: 1, clickers: 1 };
  const traffic = { current: { all: slice, google: slice, measuredFrom: PERIOD.start, pages: [] }, previous: { all: slice, google: slice, measuredFrom: PERIOD.prevStart }, history: null };
  const tasks = buildTasks(snap({ gsc, traffic }));
  assert.ok(tasks.some((task) => task.key.startsWith("web.advice.") && task.title.includes("fotós")));
  gsc.current.impressions = 100;
  assert.ok(!buildTasks(snap({ gsc, traffic })).some((task) => task.key.startsWith("web.advice.")));
});

test("checklistView: a kézi jelölés a gép fölött áll, az ügyfél nem lát rejtettet és nem ellenőrizhetőt", () => {
  const row = (key, status) => ({ key, list: "website", status, title: key });
  const tasks = [row("a", "done"), row("b", "todo"), row("c", "todo"), row("d", "unknown"), row("e", "todo"), { ...row("f", "unknown"), list: "gbp" }];
  const overrides = [{ key: "b", override: "done" }, { key: "c", override: "hidden" }];
  const client = checklistView(tasks, overrides, "website", false);
  assert.deepEqual(client.done.map((r) => r.key), ["a", "b"]);
  assert.deepEqual(client.open.map((r) => r.key), ["e"]);
  assert.deepEqual(client.hidden, []);
  assert.deepEqual([client.doneCount, client.total, client.nextKey], [2, 3, "e"]);
  const admin = checklistView(tasks, overrides, "website", true);
  assert.deepEqual(admin.open.map((r) => r.key), ["d", "e"]);
  assert.deepEqual(admin.hidden.map((r) => r.key), ["c"]);
  assert.equal(admin.nextKey, "e");
});

test("checklistView: az ügyfélnek legfeljebb öt nyitott tétel látszik", () => {
  const tasks = Array.from({ length: 7 }, (_, index) => ({ key: `k${index}`, list: "website", status: "todo", title: "t" }));
  const client = checklistView(tasks, [], "website", false);
  assert.equal(client.open.length, 5);
  assert.equal(client.more, 2);
  assert.equal(client.total, 7);
  assert.equal(checklistView(tasks, [], "website", true).open.length, 7);
});

test("trend: hiányzó nap 0, a vége az utolsó adatnap", () => {
  const days = fillDays([{ date: "2026-11-03", impressions: 5, clicks: 1 }, { date: "2026-11-01", impressions: 2, clicks: 0 }], "2026-10-31");
  assert.deepEqual(days.map((d) => [d.date, d.impressions, d.clicks]), [
    ["2026-10-31", 0, 0], ["2026-11-01", 2, 0], ["2026-11-02", 0, 0], ["2026-11-03", 5, 1],
  ]);
  assert.deepEqual(fillDays([], "2026-10-31"), []);
});

test("trend: időszakok és heti összeg", () => {
  const start = trendStart("2026-11-18");
  assert.equal(start, "2025-11-13");
  const rows = Array.from({ length: 371 }, (_, i) => ({ date: new Date(Date.UTC(2025, 10, 13 + i)).toISOString().slice(0, 10), impressions: 1, clicks: i % 2 }));
  const days = fillDays(rows, start);
  assert.equal(trendSeries(days, "1m").length, 30);
  assert.equal(trendSeries(days, "3m").length, 91);
  const year = trendSeries(days, "1y");
  assert.equal(year.length, 52);
  assert.ok(year.every((p) => p.impressions === 7));
  assert.equal(year.at(-1).end, days.at(-1).date);
  assert.equal(trendSeries(days, "rossz").length, 30);
});

test("trend: utolsó 30 nap az előző 3 hó havi átlagához képest", () => {
  const day = (i, impressions, clicks) => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), impressions, clicks });
  const days = Array.from({ length: 120 }, (_, i) => (i < 90 ? day(i, 1, 0) : day(i, 2, 1)));
  assert.deepEqual(monthComparison(days), { impressions: { average: 30, pct: 1 }, clicks: { average: 0, pct: null } });
  assert.equal(monthComparison(days.slice(1)), null);
});

test("trend: tölcsér-ablakok a Google utolsó adatnapjáig", () => {
  const days = Array.from({ length: 371 }, (_, i) => ({ date: new Date(Date.UTC(2025, 10, 10 + i)).toISOString().slice(0, 10), impressions: 1, clicks: 0 }));
  const { current, previous, hasSearch } = funnelWindows(days, "2026-11-18");
  assert.equal(hasSearch, true);
  assert.deepEqual([current.start, current.end, current.impressions], ["2026-10-17", "2026-11-15", 30]);
  assert.deepEqual([previous.start, previous.end], ["2026-09-17", "2026-10-16"]);
  const empty = funnelWindows(null, "2026-11-18");
  assert.deepEqual([empty.current.start, empty.current.end, empty.previous.end, empty.hasSearch], ["2026-10-19", "2026-11-17", "2026-10-18", false]);
});

test("buildFunnels: az előző időszak összevethető, ha a mérés korábbi hónapban indult, akkor is ha az első nap üres", () => {
  const period = { start: "2026-10-17", end: "2026-11-15", prevStart: "2026-09-17" };
  const funnels = buildFunnels({ gsc: FUNNEL_GSC, current: traffic("2026-10-17"), previous: traffic("2026-09-18"), history: { firstMonth: "2026-08", all: { visitors: {}, clicks: {} }, google: { visitors: {}, clicks: {} } }, period, seriesMonth: "2026-10" });
  assert.notEqual(funnels.total.steps[1].previous, null);
  const fresh = buildFunnels({ gsc: FUNNEL_GSC, current: traffic("2026-10-17"), previous: traffic("2026-09-18"), history: { firstMonth: "2026-09", all: { visitors: {}, clicks: {} }, google: { visitors: {}, clicks: {} } }, period, seriesMonth: "2026-10" });
  assert.equal(fresh.total.steps[1].previous, null);
});

test("trend: Vercel-adat a mérés előtt null, utána a hiányzó nap 0, heti összegben a mért napok", () => {
  const days = Array.from({ length: 14 }, (_, i) => ({ date: new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10), impressions: 1, clicks: 0 }));
  const merged = withTraffic(days, { measuredFrom: "2026-10-10", googleClicks: { "2026-10-11": 2 }, clicks: { "2026-10-11": 3 }, visitors: { "2026-10-10": 5 } });
  assert.deepEqual(merged.slice(8, 11).map((d) => [d.conversions, d.conversionsAll, d.visitorsAll]), [[null, null, null], [0, 0, 5], [2, 3, 0]]);
  const weeks = trendSeries(merged, "1y");
  assert.deepEqual(weeks.map((w) => [w.conversions, w.visitorsAll]), [[null, null], [2, 5]]);
  assert.ok(withTraffic(days, null).every((d) => d.conversions === null && d.visitorsAll === null));
  assert.equal(monthComparison(Array.from({ length: 120 }, () => ({ impressions: 1, visitorsAll: null })), ["impressions", "visitorsAll"]).visitorsAll, null);
});

test("trend: tölcsér-ablak 3 hónapra és 1 évre; az 1 éves előző ablakra nincs adat", () => {
  const days = Array.from({ length: 371 }, (_, i) => ({ date: new Date(Date.UTC(2025, 10, 10 + i)).toISOString().slice(0, 10), impressions: 1, clicks: 0 }));
  const q = funnelWindows(days, "2026-11-18", 91);
  assert.deepEqual([q.current.start, q.current.end, q.current.impressions, q.previous.end], ["2026-08-17", "2026-11-15", 91, "2026-08-16"]);
  const y = funnelWindows(days, "2026-11-18", 364);
  assert.equal(y.current.impressions, 364);
  assert.equal(y.previous, null);
});

test("analitika-napok: szinkron-időszakok, kitöltés, teljesség, összesítés", async () => {
  const { syncRanges, dailyRows, missingRanges, trafficFromRows, dailyFromRows } = await import("../analytics/daily-core.js");
  // Üres DB: 365 nap, 60 napos darabokban (az utolsó darab rövidebb).
  const empty = syncRanges([], "2026-11-18");
  assert.equal(empty[0].start, "2025-11-18");
  assert.equal(empty.at(-1).end, "2026-11-17");
  assert.ok(empty.every((r) => (new Date(r.end) - new Date(r.start)) / 86400000 < 60));
  assert.equal(empty.reduce((n, r) => n + (new Date(r.end) - new Date(r.start)) / 86400000 + 1, 0), 365);
  // Minden megvan: csak az utolsó 3 nap.
  const all = [];
  for (let t = Date.UTC(2025, 10, 18); t <= Date.UTC(2026, 10, 17); t += 86400000) all.push(new Date(t).toISOString().slice(0, 10));
  assert.deepEqual(syncRanges(all, "2026-11-18"), [{ start: "2026-11-15", end: "2026-11-17" }]);
  // Egy hiányzó nap a közepén külön darab.
  assert.deepEqual(syncRanges(all.filter((d) => d !== "2026-06-01"), "2026-11-18"), [{ start: "2026-06-01", end: "2026-06-01" }, { start: "2026-11-15", end: "2026-11-17" }]);
  // Pótló futás: a ma már frissített napokat nem kéri újra; ha minden kész, nincs teendő.
  assert.deepEqual(syncRanges(all, "2026-11-18", ["2026-11-16", "2026-11-17"]), [{ start: "2026-11-15", end: "2026-11-15" }]);
  assert.deepEqual(syncRanges(all, "2026-11-18", ["2026-11-15", "2026-11-16", "2026-11-17"]), []);

  const rows = dailyRows("2026-11-01", "2026-11-03", {
    visits: [{ timestamp: "2026-11-02T00:00:00.000Z", visitors: 5, pageviews: 8 }],
    googleVisits: [{ timestamp: "2026-11-02T00:00:00.000Z", visitors: 3 }],
    events: [{ timestamp: "2026-11-03T00:00:00.000Z", count: 2, visitors: 1 }],
    googleEvents: [{ timestamp: "2026-11-03T00:00:00.000Z", count: 1, visitors: 1 }],
  });
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { day: "2026-11-01", visitors: 0, pageviews: 0, visitors_google: 0, cta: 0, cta_visitors: 0, cta_google: 0, cta_google_visitors: 0 });
  assert.deepEqual(missingRanges(rows, "2026-11-01", "2026-11-03"), []);
  assert.deepEqual(missingRanges(rows, "2026-11-01", "2026-11-05"), [{ start: "2026-11-04", end: "2026-11-05" }]);
  assert.deepEqual(missingRanges([], "2026-11-01", "2026-11-01"), [{ start: "2026-11-01", end: "2026-11-01" }]);
  assert.deepEqual(
    missingRanges([{ day: "2026-11-02" }], "2026-11-01", "2026-11-03"),
    [{ start: "2026-11-01", end: "2026-11-01" }, { start: "2026-11-03", end: "2026-11-03" }],
  );
  assert.equal(missingRanges([], "2026-01-01", "2026-03-31").length, 2);
  assert.deepEqual(trafficFromRows(rows), {
    all: { visitors: 5, clicks: 2, clickers: 1 }, google: { visitors: 3, clicks: 1, clickers: 1 },
    measuredFrom: "2026-11-02",
  });
  const daily = dailyFromRows(rows);
  assert.equal(daily.measuredFrom, "2026-11-02");
  assert.deepEqual([daily.visitors["2026-11-02"], daily.clicks["2026-11-03"], daily.googleClicks["2026-11-01"]], [5, 2, 0]);
});


test("ctaButtonsOf: csak az objektum-elemek, egyedien, alapértékekkel", () => {
  const site = { cta_buttons: ["Email", { event: "Email", label: "E-mail", path: "/", kind: "email" }, { event: "Email", label: "dupla" }, { event: "X", path: "rossz", kind: "??" }, null] };
  assert.deepEqual(ctaButtonsOf(site), [
    { key: "Email", event: "Email", places: [], label: "E-mail", path: "/", kind: "email", conversion: true },
    { key: "X", event: "X", places: [], label: "X", path: "/", kind: "other", conversion: false },
  ]);
  assert.deepEqual(ctaButtonsOf({ cta_buttons: ["Email"] }), []);
  // konverziólista nélkül minden gomb megkeresés
  assert.equal(ctaButtonsOf({ cta_buttons: [{ event: "X" }] })[0].conversion, true);
});

test("ctaRows: előbb a megkeresések, utána az érdeklődések", () => {
  const buttons = [{ event: "Út", conversion: false }, { event: "Tel", conversion: true }, { event: "Email", conversion: true }];
  const rows = ctaRows(buttons, { "1m": { all: { Út: 9, Tel: 1, Email: 3 } } }, "total", "1m");
  assert.deepEqual(rows.map((row) => row.event), ["Email", "Tel", "Út"]);
  assert.deepEqual(ctaTotals(rows.filter((row) => row.conversion), ["1m"]), { "1m": 4 });
});

test("ctaButtonsOf: hely szerinti sorok, kulcs = esemény@első hely", () => {
  const site = { cta_buttons: [
    { event: "Foglalás", place: "hero" },
    { event: "Foglalás", place: ["fejléc", "mobil menü"] },
    { event: "Foglalás", place: "hero", label: "dupla" },
    { event: "Foglalás", place: [] },
  ] };
  assert.deepEqual(ctaButtonsOf(site).map((b) => [b.key, b.places]), [
    ["Foglalás@hero", ["hero"]],
    ["Foglalás@fejléc", ["fejléc", "mobil menü"]],
    ["Foglalás", []],
  ]);
});

test("countsByEvent + buttonCount: hely szerinti kulcsok, helyek összege", () => {
  const counts = {
    ...countsByEvent([{ eventName: "F", "eventData/hely": "fejléc", count: 2 }, { eventName: "F", "eventData/hely": "mobil menü", count: 3 }]),
    ...countsByEvent([{ eventName: "F", count: 9 }]),
  };
  assert.deepEqual(counts, { "F@fejléc": 2, "F@mobil menü": 3, F: 9 });
  assert.equal(buttonCount(counts, { event: "F", places: ["fejléc", "mobil menü"] }), 5);
  assert.equal(buttonCount(counts, { event: "F", places: ["hero"] }), 0);
  assert.equal(buttonCount(counts, { event: "F", places: [] }), 9);
  assert.equal(buttonCount(null, { event: "F" }), null);
});

test("countsByEvent: összead, az Others kimarad", () => {
  assert.deepEqual(countsByEvent([{ eventName: "A", count: 2 }, { eventName: "Others", count: 9 }, { eventName: "A", count: 1 }]), { A: 3 });
  assert.deepEqual(countsByEvent(null), {});
});

test("ctaRows: hiányzó gomb 0, ismeretlen időszak null, rendezés a kiválasztott időszak szerint", () => {
  const buttons = [{ event: "A" }, { event: "B" }, { event: "C" }];
  const windows = { "1m": { all: { B: 5, C: 1 }, google: { C: 1 } }, "1y": null };
  const rows = ctaRows(buttons, windows, "total", "1m");
  assert.deepEqual(rows.map((row) => [row.event, row.counts["1m"], row.counts["1y"]]), [["B", 5, null], ["C", 1, null], ["A", 0, null]]);
  assert.deepEqual(ctaRows(buttons, windows, "google", "1m").map((row) => row.event), ["C", "A", "B"]);
  assert.deepEqual(ctaTotals(rows, ["1m", "1y"]), { "1m": 6, "1y": null });
  assert.equal(shareOf(5, 6), 83);
  assert.equal(shareOf(0, 0), null);
});

test("keywordRows: megjelenés szerint csökkenő, márkanév jelölve, helyezés 1 tizedesre", async () => {
  const { keywordRows } = await import("./keywords.js");
  const rows = keywordRows([
    { keys: ["soul production"], impressions: 3, clicks: 0, position: 62.04 },
    { keys: ["@stillsouls"], impressions: 28, clicks: 1, position: 8.46 },
  ], ["stillsoul"]);
  assert.deepEqual(rows, [
    { q: "@stillsouls", i: 28, c: 1, p: 8.5, b: true },
    { q: "soul production", i: 3, c: 0, p: 62, b: false },
  ]);
});

test("keywordView: összevetés nélkül nincs Új / Eltűnt, a rejtett megjelenés a különbség", async () => {
  const { keywordView } = await import("./keywords.js");
  const latest = { taken_on: "2026-11-18", start_day: "2026-10-17", end_day: "2026-11-15", impressions: 40, clicks: 2, rows: [{ q: "a", i: 30, c: 2, p: 5, b: false }] };
  const view = keywordView({ latest, compare: null });
  assert.equal(view.hidden, 10);
  assert.equal(view.rows[0].isNew, false);
  assert.deepEqual(view.gone, []);
  assert.equal(view.compareOn, null);
  assert.equal(keywordView(undefined), null);
});

test("keywordView: Új az, ami az összevetésben nem volt, Eltűnt ami ott volt és most nincs", async () => {
  const { keywordView } = await import("./keywords.js");
  const row = (q) => ({ q, i: 1, c: 0, p: 10, b: false });
  const view = keywordView({
    latest: { taken_on: "2026-11-18", impressions: 2, clicks: 0, rows: [row("a"), row("b")] },
    compare: { taken_on: "2026-11-04", impressions: 2, clicks: 0, rows: [row("b"), row("c")] },
  });
  assert.deepEqual(view.rows.map((r) => [r.query, r.isNew]), [["a", true], ["b", false]]);
  assert.deepEqual(view.gone, ["c"]);
  assert.equal(view.hidden, 0);
  assert.equal(view.compareOn, "2026-11-04");
});

test("positionText: kerekítve, 20 felett összevonva", async () => {
  const { positionText } = await import("./keywords.js");
  assert.equal(positionText(8.5), "9. hely körül");
  assert.equal(positionText(0.6), "1. hely körül");
  assert.equal(positionText(62), "20. hely után");
  assert.equal(positionText(null), "–");
});

test("keywordView: kattintás szerint csökkenő, egyenlőségnél megjelenés szerint", async () => {
  const { keywordView } = await import("./keywords.js");
  const view = keywordView({
    latest: { taken_on: "2026-11-18", impressions: 160, clicks: 8, rows: [
      { q: "sok megjelenés", i: 100, c: 1, p: 9, b: false },
      { q: "sok kattintás", i: 20, c: 5, p: 3, b: false },
      { q: "kevés", i: 10, c: 1, p: 12, b: false },
      { q: "közepes", i: 30, c: 1, p: 8, b: false },
    ] },
  });
  assert.deepEqual(view.rows.map((r) => r.query), ["sok kattintás", "sok megjelenés", "közepes", "kevés"]);
});

test("closedMonths: 16 hónapnyi teljes, lezárt hónap, a Google késésével", () => {
  // 11-30: a megőrzési határ 2025-07-30 → első teljes hónap 2025-08; az október 31+5 = 11-05 óta lezárt, a november még nem.
  const months = closedMonths("2026-11-30");
  assert.equal(months[0], "2025-08");
  assert.equal(months.at(-1), "2026-10");
  assert.equal(months.length, 15);
  // 12-03: a november még nincs lezárva (11-30 + 5 nap = 12-05).
  assert.equal(closedMonths("2026-12-03").at(-1), "2026-10");
  assert.equal(closedMonths("2026-12-05").at(-1), "2026-11");
  // Hónap első napján a határ hónapja is teljes.
  assert.equal(closedMonths("2026-12-01")[0], "2025-08");
});

test("missingMonths: a mentetteket kihagyja, futásonként korlátozott", () => {
  const saved = ["2025-08-01", "2025-09-01"];
  assert.deepEqual(missingMonths("2026-11-30", saved, 3), ["2025-10", "2025-11", "2025-12"]);
  assert.equal(missingMonths("2026-11-30", closedMonths("2026-11-30").map((m) => `${m}-01`)).length, 0);
});

test("monthRange: a hónap első és utolsó napja", () => {
  assert.deepEqual(monthRange("2026-02"), { start: "2026-02-01", end: "2026-02-28" });
  assert.deepEqual(monthRange("2024-02"), { start: "2024-02-01", end: "2024-02-29" });
});

test("monthlyPositionView: figyelt kulcsszavak elöl, utána a top nem márkás keresések", () => {
  const months = [
    { month: "2026-09-01", rows: [
      { q: "Hallókészülék Győr", i: 40, c: 2, p: 4.1, b: false },
      { q: "érted hallás", i: 90, c: 30, p: 1, b: true },
      { q: "audiológus győr", i: 5, c: 0, p: 8.2, b: false },
    ] },
    { month: "2026-10-01", rows: [
      { q: "hallókészülék győr", i: 30, c: 1, p: 3.6, b: false },
      { q: "fülzúgás", i: 120, c: 3, p: 14, b: false },
    ] },
  ];
  const view = monthlyPositionView({ months, keywords: ["hallókészülék győr", "hallásvizsgálat győr"], brand_terms: ["érted"] });
  assert.deepEqual(view.columns, ["2026-09", "2026-10"]);
  assert.deepEqual(view.rows.map((r) => [r.query, r.tracked]), [
    ["Hallókészülék Győr", true],
    ["hallásvizsgálat győr", true],
    ["fülzúgás", false],
    ["audiológus győr", false],
  ]);
  // Kis- és nagybetű nem számít; a hiányzó hónap null.
  assert.deepEqual(view.rows[0].cells.map((c) => c?.position), [4.1, 3.6]);
  assert.deepEqual(view.rows[1].cells, [null, null]);
  assert.equal(view.rows[3].cells[0].low, true);
  assert.equal(view.rows[2].cells[1].low, false);
});

test("monthlyPositionView: üres adat → null, a top lista korlátozott", () => {
  assert.equal(monthlyPositionView({ months: [] }), null);
  assert.equal(monthlyPositionView(), null);
  const rows = Array.from({ length: 40 }, (_, i) => ({ q: `szo${i}`, i: i + 1, c: 0, p: 5, b: false }));
  const view = monthlyPositionView({ months: [{ month: "2026-10-01", rows }] });
  assert.equal(view.rows.length, TOP_QUERIES);
  assert.equal(view.rows[0].query, "szo39");
});

test("positionBand: 1–3 / 4–10 / 11+", () => {
  assert.equal(positionBand(1), "top");
  assert.equal(positionBand(3.4), "top");
  assert.equal(positionBand(3.6), "page1");
  assert.equal(positionBand(10.4), "page1");
  assert.equal(positionBand(10.6), "beyond");
  assert.equal(positionBand(null), null);
});

test("monthlyRows: p a fő oldalé (Cégprofil nélkül), pa/ia a Cégprofillal együtt, csak térképes keresés is bekerül", () => {
  const rows = monthlyRows([
    { keys: ["hallásvizsgálat győr", "http://hallasgondozo.hu/"], impressions: 95, clicks: 1, position: 1.4 },
    { keys: ["hallásvizsgálat győr", "https://hallasgondozo.hu/"], impressions: 100, clicks: 2, position: 9.1 },
    { keys: ["hallásvizsgálat győr", "https://hallasgondozo.hu/rolunk"], impressions: 2, clicks: 1, position: 80 },
    { keys: ["érted hallás", "https://hallasgondozo.hu/kapcsolat"], impressions: 40, clicks: 10, position: 1.04 },
    { keys: ["csak térkép", "http://hallasgondozo.hu/"], impressions: 30, clicks: 0, position: 2 },
  ], ["érted"]);
  assert.deepEqual(rows, [
    // (100 × 9,1 + 95 × 1,4) / 195 = 5,349; a /rolunk (mellékoldal) nem számít bele, a kattintása igen.
    { q: "hallásvizsgálat győr", i: 100, ia: 195, c: 3, p: 9.1, pa: 5.3, pg: "/", b: false },
    { q: "érted hallás", i: 40, ia: 40, c: 10, p: 1, pa: 1, pg: "/kapcsolat", b: true },
    { q: "csak térkép", i: 0, ia: 30, c: 0, p: null, pa: 2, pg: null, b: false },
  ]);
});

test("monthlyPositionView: Google nézetben a csak térképes keresés nincs, Összesítettben van; régi mentésnél a p", () => {
  const data = { months: [
    { month: "2026-10-01", rows: [{ q: "régi", i: 20, c: 0, p: 6, pg: "/", b: false }] },
    { month: "2026-11-01", rows: [
      { q: "régi", i: 20, ia: 25, c: 0, p: 6, pa: 5, pg: "/", b: false },
      { q: "csak térkép", i: 0, ia: 30, c: 0, p: null, pa: 2, pg: null, b: false },
    ] },
  ] };
  const google = monthlyPositionView(data);
  assert.deepEqual(google.rows.map((r) => [r.query, r.cells.map((c) => c?.position ?? null)]), [["régi", [6, 6]]]);
  const total = monthlyPositionView(data, { total: true });
  assert.deepEqual(total.rows.map((r) => [r.query, r.cells.map((c) => c?.position ?? null)]), [["régi", [6, 5]], ["csak térkép", [null, 2]]]);
  assert.equal(total.rows[0].cells[1].impressions, 25);
});

test("monthlyPositionView: a cella a fő oldalt is hordozza", () => {
  const view = monthlyPositionView({ months: [{ month: "2026-10-01", rows: [{ q: "a", i: 20, c: 1, p: 5, pg: "/hallasvizsgalat", b: false }] }] });
  assert.equal(view.rows[0].cells[0].page, "/hallasvizsgalat");
});

// Lehel, 2026-12-05: a Kulcsszavak lista helyezése. Google nézet: a fő oldalé; Összesített: fő oldal + Cégprofil, súlyozva.
test("keywordPositions: p a fő oldalé (Cégprofil nélkül), pa a fő oldal + Cégprofil súlyozva, csak Cégprofilnál p null", () => {
  const positions = keywordPositions([
    { keys: ["hallásvizsgálat győr", "http://hallasgondozo.hu/"], impressions: 12, clicks: 1, position: 1.25 },
    { keys: ["hallásvizsgálat győr", "https://hallasgondozo.hu/"], impressions: 73, clicks: 1, position: 5.41 },
    { keys: ["hallásvizsgálat győr", "http://www.hallasgondozo.hu/"], impressions: 3, clicks: 0, position: 2 },
    { keys: ["hallásvizsgálat győr", "https://hallasgondozo.hu/blog"], impressions: 2, clicks: 0, position: 52 },
    { keys: ["hallókészülék árak", "http://hallasgondozo.hu/"], impressions: 17, clicks: 0, position: 3.1 },
    { keys: ["hallókészülék árak", "http://www.hallasgondozo.hu/"], impressions: 2, clicks: 0, position: 2.5 },
  ]);
  // (73 × 5,41 + 12 × 1,25 + 3 × 2) / 88 = 4,73 → a /blog (mellékoldal) nem számít bele.
  assert.deepEqual(positions.get("hallásvizsgálat győr"), { p: 5.4, pa: 4.7 });
  // (17 × 3,1 + 2 × 2,5) / 19 = 3,04
  assert.deepEqual(positions.get("hallókészülék árak"), { p: null, pa: 3 });
});

test("keywordRows: fő oldalas helyezéssel p és pa a térképből; a megjelenés és kattintás a keresésé; régi mentésnél pa nincs", () => {
  const gsc = [
    { keys: ["hallásvizsgálat győr"], impressions: 77, clicks: 2, position: 7.04 },
    { keys: ["hallókészülék árak"], impressions: 19, clicks: 0, position: 3 },
    { keys: ["nincs oldalsor"], impressions: 1, clicks: 0, position: 9 },
  ];
  const positions = new Map([["hallásvizsgálat győr", { p: 5.4, pa: 4.7 }], ["hallókészülék árak", { p: null, pa: 3 }]]);
  const rows = keywordRowsMain(gsc, [], positions);
  assert.deepEqual(rows.map((r) => [r.q, r.i, r.c, r.p, r.pa]), [
    ["hallásvizsgálat győr", 77, 2, 5.4, 4.7],
    ["hallókészülék árak", 19, 0, null, 3],
    ["nincs oldalsor", 1, 0, null, null],
  ]);
  const old = keywordRowsMain(gsc, []);
  assert.equal(old[0].p, 7);
  assert.equal("pa" in old[0], false);
});

test("keywordView: positionTotal a pa, régi mentésben (pa nélkül) a p", async () => {
  const { keywordView } = await import("./keywords.js");
  const view = keywordView({ latest: { taken_on: "2026-12-05", start_day: "2026-11-03", end_day: "2026-12-02", impressions: 20, clicks: 0, rows: [
    { q: "új", i: 10, c: 0, p: null, pa: 3, b: false },
    { q: "régi", i: 9, c: 0, p: 6, b: false },
  ] } });
  assert.deepEqual(view.rows.map((r) => [r.query, r.position, r.positionTotal]), [["új", null, 3], ["régi", 6, 6]]);
});
