import "server-only";
import { createSign } from "node:crypto";
import { monthsUntil, sumByMonth } from "./period.js";

// Google Search Console olvasás service accounttal (GOOGLE_SA_KEY, csak szerveren).
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const MAX_QUERIES = 30;

// A havi grafikonhoz a riport hónapjával együtt 12 hónap kell.
const historyStartDate = (end) => `${monthsUntil(end.slice(0, 7))[0]}-01`;

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

async function accessToken() {
  const raw = process.env.GOOGLE_SA_KEY;
  if (!raw) throw new Error("GOOGLE_SA_KEY nincs beállítva");
  const key = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const body = `${base64url({ alg: "RS256", typ: "JWT" })}.${base64url({
    iss: key.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 600,
  })}`;
  const signature = createSign("RSA-SHA256").update(body).sign(key.private_key, "base64url");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${body}.${signature}`,
    }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.access_token) throw new Error(`Google token hiba: ${res.status}`);
  return json.access_token;
}

const totals = (row) =>
  row ? { clicks: row.clicks, impressions: row.impressions } : { clicks: 0, impressions: 0 };

export async function getGscData(property, period, brandTerms = []) {
  const token = await accessToken();
  const query = async (startDate, endDate, dimensions) => {
    const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ startDate, endDate, dimensions, type: "web", rowLimit: 1000 }),
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`Search Console hiba: ${res.status}`);
    return json?.rows ?? [];
  };

  const [[current], [previous], rows, days, resultRows] = await Promise.all([
    query(period.start, period.end, []),
    query(period.prevStart, period.prevEnd, []),
    query(period.start, period.end, ["query"]),
    query(historyStartDate(period.end), period.end, ["date"]),
    query(period.start, period.end, ["query", "page"]),
  ]);

  const isBrand = (text) => brandTerms.some((term) => text.toLowerCase().includes(term.toLowerCase()));
  const queries = rows
    .filter((row) => !isBrand(row.keys[0]))
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, MAX_QUERIES)
    .map((row) => ({ query: row.keys[0], clicks: row.clicks, impressions: row.impressions, position: row.position }));

  // Keresés és oldal párok a konkrét javaslatokhoz.
  const results = resultRows
    .filter((row) => !isBrand(row.keys[0]))
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, MAX_QUERIES)
    .map((row) => ({
      query: row.keys[0],
      page: new URL(row.keys[1]).pathname,
      clicks: row.clicks,
      impressions: row.impressions,
      position: row.position,
    }));

  return { current: totals(current), previous: totals(previous), queries, results, monthly: sumByMonth(days), monthlyClicks: sumByMonth(days, "clicks") };
}
