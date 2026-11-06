import "server-only";
import { isSitemapIndex, parsePage, parseSitemap, sameSiteUrl } from "./pages.js";

// A saját oldal ingyenes bejárása: sitemap, majd oldalanként cím, leírás, H1, szószám.
const MAX_PAGES = 30;
const MAX_SITEMAPS = 3;
const CONCURRENCY = 5;
const TIMEOUT_MS = 8000;
const HEADERS = { "User-Agent": "WebVulcanoSEO/1.0" };

const get = (url) => fetch(url, { headers: HEADERS, redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });

async function sitemapXml(url) {
  try {
    const res = await get(url);
    if (!res.ok) return null;
    const text = await res.text();
    return /<(urlset|sitemapindex)\b/i.test(text) ? text : null;
  } catch {
    return null;
  }
}

async function sitemapUrls(base) {
  const root = await sitemapXml(new URL("/sitemap.xml", base).href);
  if (!root) return null;
  if (!isSitemapIndex(root)) return parseSitemap(root);
  const children = parseSitemap(root).map((url) => sameSiteUrl(url, base)).filter(Boolean).slice(0, MAX_SITEMAPS);
  const lists = await Promise.all(children.map(sitemapXml));
  return lists.filter(Boolean).flatMap(parseSitemap);
}

async function readPage(url) {
  const path = new URL(url).pathname;
  try {
    const res = await get(url);
    if (!res.ok) return { path, httpStatus: res.status };
    if (!(res.headers.get("content-type") ?? "").includes("html")) return null;
    return { path, httpStatus: res.status, ...parsePage(await res.text()) };
  } catch {
    return { path, httpStatus: null };
  }
}

export async function crawlSite(siteUrl) {
  const base = new URL(siteUrl).origin;
  const listed = await sitemapUrls(base);
  const urls = [...new Set([`${base}/`, ...(listed ?? []).map((url) => sameSiteUrl(url, base)).filter(Boolean)])]
    .sort((a, b) => a.length - b.length)
    .slice(0, MAX_PAGES);

  const queue = [...urls];
  const items = [];
  const worker = async () => {
    while (queue.length) {
      const page = await readPage(queue.shift());
      if (page) items.push(page);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  if (!items.some((page) => page.httpStatus === 200)) throw new Error("Az oldal nem olvasható.");
  return { hasSitemap: Boolean(listed?.length), items: items.sort((a, b) => a.path.localeCompare(b.path)) };
}
