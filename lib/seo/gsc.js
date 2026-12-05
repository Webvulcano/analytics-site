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

async function searchQuery(token, property, startDate, endDate, dimensions, rowLimit = 1000) {
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ startDate, endDate, dimensions, type: "web", rowLimit }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Search Console hiba: ${res.status}`);
  return json?.rows ?? [];
}

// Napi megjelenés és kattintás startDate és endDate között. A Google csak a nem nulla napokat adja vissza.
export async function getGscDaily(property, startDate, endDate) {
  const token = await accessToken();
  const rows = await searchQuery(token, property, startDate, endDate, ["date"]);
  return rows.map((row) => ({ date: row.keys[0], impressions: row.impressions, clicks: row.clicks }));
}

// Keresésenkénti sorok és az időszak teljes összege (a teljesben a Google által elrejtett keresések is benne vannak).
export async function getGscQueries(property, startDate, endDate) {
  const token = await accessToken();
  const [[total], rows] = await Promise.all([
    searchQuery(token, property, startDate, endDate, []),
    searchQuery(token, property, startDate, endDate, ["query"]),
  ]);
  return { total: totals(total), rows };
}

// Keresés × oldal sorok egy időszakra (a havi weboldal-helyezéshez: a Cégprofil-link sorait a hívó szűri ki).
export async function getGscQueryPages(property, startDate, endDate) {
  const token = await accessToken();
  return searchQuery(token, property, startDate, endDate, ["query", "page"], 25000);
}

export async function getGscData(property, period, brandTerms = []) {
  const token = await accessToken();
  const query = (startDate, endDate, dimensions) => searchQuery(token, property, startDate, endDate, dimensions);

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
