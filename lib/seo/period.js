// A riport időszaka: egy teljes naptári hónap, az azt megelőzővel összehasonlítva.
const iso = (d) => d.toISOString().slice(0, 10);

function monthRange(year, month) {
  return {
    start: iso(new Date(Date.UTC(year, month, 1))),
    end: iso(new Date(Date.UTC(year, month + 1, 0))),
  };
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
