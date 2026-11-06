// Sitemap és HTML feldolgozása (tiszta függvények, a hálózat a crawl.js-ben van).
// A teljes szöveg nem kerül az adatcsomagba, csak ami az ellenőrzésekhez kell.

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] !== "#") return NAMED[code.toLowerCase()] ?? whole;
    const value = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : whole;
  });
}

const stripTags = (html) => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

export const isSitemapIndex = (xml) => /<sitemapindex\b/i.test(xml);

export function parseSitemap(xml) {
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((match) => decode(match[1]));
}

function attribute(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return match ? decode(match[2] ?? match[3] ?? "") : null;
}

function metaContent(html, name) {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    if (attribute(tag, "name")?.toLowerCase() === name) return attribute(tag, "content")?.trim() ?? "";
  }
  return null;
}

export function parsePage(html) {
  const body = html.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const h1s = [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((match) => stripTags(match[1])).filter(Boolean);
  const start = body.search(/<body\b/i);
  const text = stripTags(start === -1 ? body : body.slice(start));
  return {
    title: stripTags(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") || null,
    description: metaContent(html, "description") || null,
    h1: h1s[0] ?? null,
    h1Count: h1s.length,
    noindex: /noindex/i.test(metaContent(html, "robots") ?? ""),
    wordCount: text.match(/\p{L}+/gu)?.length ?? 0,
  };
}

const bareHost = (host) => host.toLowerCase().replace(/^www\./, "");

// Csak a saját oldal bejárható, más hostra mutató sitemap-elemet nem kérünk le.
export function sameSiteUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (!/^https?:$/.test(url.protocol) || bareHost(url.hostname) !== bareHost(new URL(base).hostname)) return null;
    url.hash = "";
    url.search = "";
    return url.href;
  } catch {
    return null;
  }
}
