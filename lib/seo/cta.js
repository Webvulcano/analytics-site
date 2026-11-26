// SEO-oldal „Gombok” szekciója: melyik CTA gombot hányszor nyomták meg. Tiszta függvények (tesztelhető).

const KINDS = ["quote", "phone", "email", "form", "social", "other"];

// Esemény + hely kulcs: így jelöli a weboldal a gombot (data-cta) és így számolunk hely szerint.
export const ctaKey = (event, place) => (place ? `${event}@${place}` : event);

// A sites.cta_buttons objektum-elemei (a manifest analytics.vercel.ctaButtons), kulcs szerint egyedien.
// place (szöveg vagy lista): a mérés `hely` értéke(i) — egy sor = egy esemény ezeken a helyeken (az első a
// kiemelés kulcsa, a többi régi / rokon név, pl. mobil menü a fejléchez). place nélkül az esemény minden helye.
// A string elemek a konverziók nevei: conversion = a gomb eseménye köztük van (megkeresés), különben
// érdeklődés (pl. útvonal, vélemények, social). Konverziólista nélkül minden gomb megkeresés.
export function ctaButtonsOf(site) {
  const conversions = (site?.cta_buttons ?? []).filter((item) => typeof item === "string");
  const seen = new Set();
  const out = [];
  for (const item of site?.cta_buttons ?? []) {
    if (!item || typeof item !== "object" || typeof item.event !== "string") continue;
    const places = [item.place].flat().filter((p) => typeof p === "string" && p);
    const key = ctaKey(item.event, places[0]);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      event: item.event,
      places,
      label: typeof item.label === "string" && item.label ? item.label : item.event,
      path: typeof item.path === "string" && item.path.startsWith("/") ? item.path : "/",
      kind: KINDS.includes(item.kind) ? item.kind : "other",
      conversion: conversions.length === 0 || conversions.includes(item.event),
    });
  }
  return out;
}

// A Vercel events-válasz (by: eventName, vagy eventName + eventData/hely) → { [esemény vagy esemény@hely]: darab }.
// Az „Others” csoport kimarad.
export function countsByEvent(rows) {
  const out = {};
  for (const row of rows ?? []) {
    if (!row?.eventName || row.eventName === "Others") continue;
    const key = ctaKey(row.eventName, row["eventData/hely"]);
    out[key] = (out[key] ?? 0) + (row.count ?? 0);
  }
  return out;
}

// Egy gomb darabszáma a számlálóból: helyekkel a helyek összege, nélkülük az esemény összes nyomása.
export function buttonCount(counts, button) {
  if (!counts) return null;
  if (!button.places?.length) return counts[button.event] ?? 0;
  return button.places.reduce((sum, place) => sum + (counts[ctaKey(button.event, place)] ?? 0), 0);
}

// A gombok sorai időszakonként. windows: { [rangeKey]: { all, google } | null } (null = nincs adat).
// view: "google" | "total". A hiányzó gomb 0, az ismeretlen időszak null. Sorrend: előbb a megkeresések, utána az
// érdeklődések; csoporton belül a kiválasztott időszak szerint csökkenő, egyenlőségnél a manifest sorrendje.
export function ctaRows(buttons, windows, view, sortBy) {
  const key = view === "google" ? "google" : "all";
  const rows = buttons.map((button, index) => ({
    ...button,
    index,
    counts: Object.fromEntries(
      Object.entries(windows).map(([range, data]) => [range, data ? buttonCount(data[key] ?? {}, button) : null])
    ),
  }));
  const interest = (row) => (row.conversion === false ? 1 : 0);
  return rows.sort((a, b) => interest(a) - interest(b) || (b.counts[sortBy] ?? -1) - (a.counts[sortBy] ?? -1) || a.index - b.index);
}

// Az összes gombnyomás időszakonként (null, ha az időszakra nincs adat).
export function ctaTotals(rows, ranges) {
  return Object.fromEntries(
    ranges.map((range) => [range, rows.some((row) => row.counts[range] != null) ? rows.reduce((sum, row) => sum + (row.counts[range] ?? 0), 0) : null])
  );
}

// A gomb részesedése az összes gombnyomásból (egész %), vagy null.
export function shareOf(count, total) {
  return count == null || !total ? null : Math.round((count / total) * 100);
}
