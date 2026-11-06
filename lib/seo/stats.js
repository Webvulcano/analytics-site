// Lezárt hónapok statisztikája és az előtte-utána összevetés (tiszta függvények).
import { monthsUntil } from "./period.js";

const firstActive = (monthly = {}) => Object.keys(monthly).filter((month) => monthly[month] > 0).sort()[0] ?? null;

// A forrás első adata előtt null (nincs mérés), utána a hiányzó hónap valódi 0.
const valueAt = (monthly, month, first) => (!monthly || !first || month < first ? null : monthly[month] ?? 0);

// Az összes elérhető lezárt hónap sora, így új ügyfélnél a visszatöltés is magától megtörténik.
export function buildMonthlyRows({ gsc, history, reportMonth, currentMonth }) {
  const searchFirst = firstActive(gsc?.monthly);
  const ctaFirst = firstActive(history?.all.clicks);
  const months = monthsUntil(reportMonth).filter((month) => month < currentMonth);
  return months
    .map((month) => ({
      month: `${month}-01`,
      impressions: valueAt(gsc?.monthly, month, searchFirst),
      search_clicks: valueAt(gsc?.monthlyClicks, month, searchFirst),
      visitors_all: valueAt(history?.all.visitors, month, history?.firstMonth),
      visitors_google: valueAt(history?.google.visitors, month, history?.firstMonth),
      cta_all: valueAt(history?.all.clicks, month, ctaFirst),
      cta_google: valueAt(history?.google.clicks, month, ctaFirst),
      traffic_partial: month === history?.firstMonth,
    }))
    .filter((row) => [row.impressions, row.search_clicks, row.visitors_all, row.cta_all].some((value) => value !== null));
}

export const STAT_METRICS = [
  { key: "impressions", label: "Google-megjelenés", traffic: false },
  { key: "search_clicks", label: "Kattintás a Google-ben", traffic: false },
  { key: "visitors_google", label: "Látogató a Google-ből", traffic: true },
  { key: "cta_google", label: "Gombnyomás a Google-ből", traffic: true },
];

const BEFORE_MONTHS = 3;

function average(rows, metric) {
  const values = rows
    .filter((row) => !(metric.traffic && row.traffic_partial))
    .map((row) => row[metric.key])
    .filter((value) => value !== null && value !== undefined);
  if (!values.length) return null;
  return Math.round(values.reduce((total, value) => total + value, 0) / values.length);
}

// A mérföldkő hónapja vegyes, ezért egyik oldalra sem számít. Előtte az utolsó 3 hónap, utána minden lezárt hónap.
export function compareMilestone(stats, date) {
  const milestone = date.slice(0, 7);
  const sorted = [...stats].sort((a, b) => a.month.localeCompare(b.month));
  const before = sorted.filter((row) => row.month.slice(0, 7) < milestone).slice(-BEFORE_MONTHS);
  const after = sorted.filter((row) => row.month.slice(0, 7) > milestone);
  return {
    beforeMonths: before.length,
    afterMonths: after.length,
    metrics: STAT_METRICS.map((metric) => ({
      ...metric,
      before: average(before, metric),
      after: average(after, metric),
    })),
  };
}
