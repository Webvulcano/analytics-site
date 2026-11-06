import assert from "node:assert/strict";
import { test } from "node:test";
import { growthNote, mapsBand, opportunityCards, rankBand } from "./copy.js";
import { buildFunnels, isGoogleHost } from "./funnel.js";
import { reportPeriod } from "./period.js";
import { FINDING_TYPES, buildFindings } from "./rules.js";
import { domainOf, medianRank, mergeKeywords, parseMaps, parseOrganic, pendingKeywords, summarizeKeyword, withoutExcluded } from "./serp.js";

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

test("pendingKeywords: csak az új és a hibás kulcsszó kell mérésre", () => {
  const previous = [{ keyword: "a", rank: 3 }, { keyword: "b", error: true }, { keyword: "kivett", rank: 5 }];
  assert.deepEqual(pendingKeywords(["a", "b", "uj"], previous), ["b", "uj"]);
  assert.deepEqual(pendingKeywords(["a"], previous), []);
});

test("mergeKeywords: a beállított sorrend marad, a friss mérés nyer, a kivett kulcsszó kiesik", () => {
  const merged = mergeKeywords(
    ["uj", "b", "a"],
    [{ keyword: "a", rank: 3 }, { keyword: "b", error: true }, { keyword: "kivett", rank: 5 }],
    [{ keyword: "b", rank: 12 }, { keyword: "uj", rank: null }]
  );
  assert.deepEqual(merged, [{ keyword: "uj", rank: null }, { keyword: "b", rank: 12 }, { keyword: "a", rank: 3 }]);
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
  assert.deepEqual(values(funnels.google), [2000, 50, 20]);
  assert.deepEqual(values(funnels.total), [2000, 200, 40]);
  assert.equal(funnels.google.steps[0].label, "Google-megjelenés");
  assert.equal(funnels.total.steps[0].label, "Google-megjelenés");
  assert.equal(funnels.partialFrom, null);
});

test("buildFunnels: az összesítettben nincs megjelenés → látogató arány, a kattintási arány egyedi látogatóból számol", () => {
  const funnels = buildFunnels({ gsc: FUNNEL_GSC, current: traffic("2026-11-01"), previous: traffic("2026-10-01"), period: FUNNEL_PERIOD });
  assert.equal(funnels.google.entryRate, 50 / 2000);
  assert.equal(funnels.total.entryRate, null);
  assert.equal(funnels.google.clickRate, 10 / 50);
  assert.equal(funnels.total.clickRate, 30 / 200);
});

test("buildFunnels: hónap közben indult mérésnél figyelmeztet, és nem mutat félrevezető számot", () => {
  const empty = { measuredFrom: null, all: { visitors: 0, clicks: 0, clickers: 0 }, google: { visitors: 0, clicks: 0, clickers: 0 } };
  const funnels = buildFunnels({ gsc: FUNNEL_GSC, current: traffic("2026-11-20"), previous: empty, period: FUNNEL_PERIOD });
  assert.equal(funnels.partialFrom, "2026-11-20");
  assert.equal(funnels.google.entryRate, null);
  assert.equal(funnels.google.steps[1].previous, null);
  assert.equal(funnels.google.steps[0].previous, 1500);
});

test("buildFunnels: késői első látogatás nem részleges, ha az előző hónapban már volt mérés", () => {
  const funnels = buildFunnels({ gsc: FUNNEL_GSC, current: traffic("2026-11-03"), previous: traffic("2026-10-01"), period: FUNNEL_PERIOD });
  assert.equal(funnels.partialFrom, null);
  assert.equal(funnels.google.steps[1].previous, 50);
});

test("buildFunnels: Vercel-adat vagy keresési adat nélkül sem dől el", () => {
  const noTraffic = buildFunnels({ gsc: FUNNEL_GSC, current: null, previous: null, period: FUNNEL_PERIOD });
  assert.deepEqual(values(noTraffic.google), [2000, null, null]);
  assert.equal(noTraffic.hasTraffic, false);
  assert.equal(noTraffic.google.clickRate, null);
  const noGsc = buildFunnels({ gsc: null, current: traffic("2026-11-01"), previous: traffic("2026-10-01"), period: FUNNEL_PERIOD });
  assert.deepEqual(values(noGsc.total), [null, 200, 40]);
  assert.equal(noGsc.google.entryRate, null);
});

test("buildFunnels: 100% fölötti arányt nem mutat", () => {
  const funnels = buildFunnels({ gsc: { current: { clicks: 1, impressions: 30 }, previous: { clicks: 0, impressions: 0 } }, current: traffic("2026-11-01"), previous: traffic("2026-10-01"), period: FUNNEL_PERIOD });
  assert.equal(funnels.google.entryRate, null);
});
