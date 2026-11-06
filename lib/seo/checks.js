// Az ellenőrzések listája: minden ügyfélen ugyanez fut, kizárólag az adatcsomagból dolgozik. Tiszta függvények.
// Új ellenőrzés = egy új elem a CHECKS listán. A source később "ai" is lehet, a kimenet formája ugyanez marad:
// { key, list, source, status: "done" | "todo" | "unknown", title, detail, evidence, priority }.
import { stepAdvice } from "./copy.js";
import { buildFunnels } from "./funnel.js";
import { reportPeriod } from "./period.js";

const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const words = (text) => fold(text).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3);
const STEM = 5; // A ragozás miatt: „esküvői” és /eskuvo ugyanaz.
const volumeOf = (keyword) => keyword.volume ?? -1;
const okPages = (pages) => pages.items.filter((page) => page.httpStatus === 200 && !page.noindex);

const rule = (key, fields) => ({ key, list: "website", source: "rule", detail: null, evidence: null, ...fields });

function setupCheck(key, title, section) {
  return rule(key, { title, status: section.status === "ok" ? "done" : "unknown", priority: 100 });
}

function pagesCheck(key, snapshot, { title, priority, find, detail }) {
  if (snapshot.pages.status !== "ok") return rule(key, { title, status: "unknown", priority });
  const found = find(okPages(snapshot.pages));
  return rule(key, {
    title,
    priority,
    status: found.length ? "todo" : "done",
    detail: found.length ? detail(found) : null,
    evidence: found.length ? { pages: found } : null,
  });
}

const pathList = (paths) => {
  const shown = paths.slice(0, 3).join(", ");
  return paths.length > 3 ? `${shown} és még ${paths.length - 3}` : shown;
};

function duplicateTitles(pages) {
  const seen = new Map();
  for (const page of pages) if (page.title) seen.set(page.title, [...(seen.get(page.title) ?? []), page.path]);
  return [...seen.values()].filter((paths) => paths.length > 1).flat();
}

// A rövidebb kulcsszó magába veszi a hosszabb változatait, több jelöltnél a többet keresett viszi.
export function groupKeywords(keywords) {
  const ordered = [...keywords].sort((a, b) => words(a.keyword).length - words(b.keyword).length || volumeOf(b) - volumeOf(a));
  const groups = [];
  for (const keyword of ordered) {
    const own = words(keyword.keyword);
    const parents = groups.filter((group) => words(group.keyword.keyword).every((word) => own.includes(word)));
    if (!parents.length) {
      groups.push({ keyword, related: [] });
      continue;
    }
    parents.sort((a, b) => volumeOf(b.keyword) - volumeOf(a.keyword))[0].related.push(keyword.keyword);
  }
  return groups;
}

// Van-e már a kulcsszóra szánt aloldal. Csak szövegegyezés, a főoldal nem számít annak.
export function matchingPage(keyword, pages) {
  const stems = words(keyword).map((word) => word.slice(0, STEM));
  return pages.find((page) => {
    if (page.path === "/") return false;
    const text = words(`${page.path} ${page.title ?? ""} ${page.h1 ?? ""}`);
    return stems.every((stem) => text.some((word) => word.startsWith(stem)));
  }) ?? null;
}

function keywordTask({ keyword, related }, pages) {
  const name = `„${keyword.keyword}”`;
  const key = `web.keyword.${words(keyword.keyword).join("-")}`;
  const competitors = keyword.competitors?.slice(0, 2) ?? [];
  const page = pages ? matchingPage(keyword.keyword, okPages(pages)) : null;
  const detailParts = [
    page && !keyword.rank ? `Itt: ${page.path}` : null,
    competitors.length ? `Előtted: ${competitors.join(", ")}` : null,
    related.length ? `Ide tartozik még: ${related.join(", ")}` : null,
  ].filter(Boolean);
  const base = { evidence: { rank: keyword.rank, volume: keyword.volume ?? null, competitors, related, page: page?.path ?? null, measuredAt: keyword.measuredAt ?? null } };

  if (keyword.rank !== null && keyword.rank <= 10) return rule(key, { ...base, title: `Első oldalon: ${name}`, status: "done", priority: 50 });
  const detail = detailParts.join(" · ") || null;
  if (keyword.rank !== null) return rule(key, { ...base, title: `Első oldalra kerülni: ${name}`, detail, status: "todo", priority: 70 });
  if (page) return rule(key, { ...base, title: `Meglévő oldal erősítése: ${name}`, detail, status: "todo", priority: 65 });
  return rule(key, { ...base, title: pages ? `Külön aloldal: ${name}` : `Tartalom ehhez: ${name}`, detail, status: "todo", priority: 60 });
}

function keywordChecks(snapshot) {
  if (snapshot.keywords.status !== "ok") return [];
  const measured = snapshot.keywords.items.filter((keyword) => !keyword.error);
  const pages = snapshot.pages.status === "ok" ? snapshot.pages : null;
  return groupKeywords(measured).map((group) => keywordTask(group, pages));
}

// 500 megjelenés felett a meglévő forgalom javítása jön. Az elérési javaslatot a kulcsszavas teendők már lefedik.
function adviceChecks(snapshot) {
  if (snapshot.search.status !== "ok" || snapshot.traffic.status !== "ok") return [];
  const { current, previous, history } = snapshot.traffic;
  const period = reportPeriod(snapshot.period.start.slice(0, 7));
  const funnels = buildFunnels({ gsc: snapshot.search, current, previous, history, period });
  const advice = stepAdvice({
    results: snapshot.search.results,
    keywords: [],
    pages: current?.pages,
    hasEvents: Object.values(history?.all.clicks ?? {}).some((clicks) => clicks > 0),
    partial: Boolean(funnels.partialFrom),
    impressions: snapshot.search.current.impressions,
  });
  return [advice.visitors, advice.clicks].filter(Boolean).map((item) =>
    rule(`web.advice.${words(item.title).join("-")}`, { title: item.title, detail: item.text, status: "todo", priority: 85 }));
}

// Erről még nincs mért adatunk, ezért nem állítunk semmit: kézi pipa, amíg nincs bekötve Cégprofil-forrás.
const PROFILE_ITEMS = [
  ["gbp.claimed", "Profil igénylése, tulajdonos ellenőrzése"],
  ["gbp.categories", "Fő és kiegészítő kategóriák"],
  ["gbp.area", "Szolgáltatási terület és nyitvatartás"],
  ["gbp.contact", "Weboldal és telefonszám egyezése"],
  ["gbp.photos", "Friss fotók feltöltése"],
  ["gbp.reviews", "Vélemények kérése és megválaszolása"],
];

export const CHECKS = [
  (s) => setupCheck("web.search-console", "Google Search Console bekötése", s.search),
  (s) => setupCheck("web.keywords-measured", "Kulcsszavak felmérése", s.keywords),
  (s) => (s.pages.status === "ok"
    ? rule("web.sitemap", { title: "Oldaltérkép (sitemap) a Google-nek", status: s.pages.hasSitemap ? "done" : "todo", priority: 90 })
    : rule("web.sitemap", { title: "Oldaltérkép (sitemap) a Google-nek", status: "unknown", priority: 90 })),
  (s) => pagesCheck("web.titles-unique", s, {
    title: "Egyedi oldalcímek",
    priority: 80,
    find: duplicateTitles,
    detail: (paths) => `Azonos cím több oldalon: ${pathList(paths)}`,
  }),
  (s) => pagesCheck("web.descriptions", s, {
    title: "Leírás minden oldalon a Google-találathoz",
    priority: 40,
    find: (pages) => pages.filter((page) => !page.description).map((page) => page.path),
    detail: (paths) => `Nincs leírás: ${pathList(paths)}`,
  }),
  (s) => pagesCheck("web.h1", s, {
    title: "Pontosan egy főcím (H1) oldalanként",
    priority: 30,
    find: (pages) => pages.filter((page) => page.h1Count !== 1).map((page) => page.path),
    detail: (paths) => `Javítandó: ${pathList(paths)}`,
  }),
  keywordChecks,
  adviceChecks,
  () => PROFILE_ITEMS.map(([key, title], index) => ({
    key, list: "gbp", source: "manual", status: "unknown", title, detail: null, evidence: null, priority: PROFILE_ITEMS.length - index,
  })),
];

const toVolume = (task) => task.evidence?.volume ?? -1;

export function buildTasks(snapshot) {
  return CHECKS.flatMap((check) => check(snapshot))
    .sort((a, b) => b.priority - a.priority || toVolume(b) - toVolume(a))
    .map(({ priority, ...task }, position) => ({ ...task, position }));
}

const OPEN_LIMIT = 5;

// A kézi jelölés a gép eredménye fölött áll. Az ügyfél nem lát rejtett és nem ellenőrizhető tételt, nyitottból legfeljebb ötöt.
export function checklistView(tasks, overrides, list, canEdit) {
  const marks = new Map(overrides.map((row) => [row.key, row.override]));
  const rows = tasks.filter((task) => task.list === list).map((task) => {
    const mark = marks.get(task.key) ?? null;
    return { ...task, machineDone: task.status === "done", status: mark === "done" ? "done" : task.status, hidden: mark === "hidden", manualDone: mark === "done" };
  });
  const shown = canEdit ? rows : rows.filter((row) => !row.hidden && row.status !== "unknown");
  const active = shown.filter((row) => !row.hidden);
  const done = active.filter((row) => row.status === "done");
  const open = active.filter((row) => row.status !== "done");
  const visibleOpen = canEdit ? open : open.slice(0, OPEN_LIMIT);
  return {
    done,
    open: visibleOpen,
    hidden: shown.filter((row) => row.hidden),
    more: open.length - visibleOpen.length,
    doneCount: done.length,
    total: active.length,
    nextKey: open.find((row) => row.status === "todo")?.key ?? null,
  };
}
