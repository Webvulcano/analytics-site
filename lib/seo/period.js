// A riport időszaka: egy teljes naptári hónap, az azt megelőzővel összehasonlítva.
const iso = (d) => d.toISOString().slice(0, 10);

function monthRange(year, month) {
  return {
    start: iso(new Date(Date.UTC(year, month, 1))),
    end: iso(new Date(Date.UTC(year, month + 1, 0))),
  };
}

// A Vercel Pro legfeljebb 366 napra enged vissza. Csak teljes hónapot kérünk, ezért a határ utáni első hónap az alsó korlát.
const VERCEL_WINDOW_DAYS = 365;

export function historyStart(end, today, months = 12) {
  const last = new Date(`${end}T00:00:00Z`);
  const wanted = iso(new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - (months - 1), 1)));
  const limit = new Date(new Date(`${today}T00:00:00Z`).getTime() - VERCEL_WINDOW_DAYS * 86400000);
  const firstFull = iso(new Date(Date.UTC(limit.getUTCFullYear(), limit.getUTCMonth() + (limit.getUTCDate() === 1 ? 0 : 1), 1)));
  return wanted > firstFull ? wanted : firstFull;
}

// A riport hónapjáig tartó hónapok listája, a legrégebbivel kezdve.
export function monthsUntil(month, count = 12) {
  const [year, index] = month.split("-").map(Number);
  return Array.from({ length: count }, (_, i) =>
    iso(new Date(Date.UTC(year, index - count + i, 1))).slice(0, 7)
  );
}

// Search Console napi sorok havi összege: { "2026-10": 85 }.
export function sumByMonth(rows, field = "impressions") {
  const totals = {};
  for (const row of rows) {
    const month = row.keys[0].slice(0, 7);
    totals[month] = (totals[month] ?? 0) + row[field];
  }
  return totals;
}

// value: "YYYY-MM", vagy üres → az előző teljes hónap. Érvénytelen érték → null.
export function reportPeriod(value, now = new Date()) {
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() - 1;
  if (value) {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
    if (!match) return null;
    year = Number(match[1]);
    month = Number(match[2]) - 1;
  }
  const current = monthRange(year, month);
  const previous = monthRange(year, month - 1);
  return { start: current.start, end: current.end, prevStart: previous.start, prevEnd: previous.end };
}
