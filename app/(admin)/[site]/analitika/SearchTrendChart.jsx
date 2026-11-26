"use client";

import { useMemo, useState } from "react";
import { monthComparison, TREND_RANGES, trendSeries } from "@/lib/seo/trend";
import { useFunnelView } from "./FunnelView";
import { SEO_COLORS } from "@/lib/seo/colors";

const nf = new Intl.NumberFormat("hu-HU");
const dayFmt = new Intl.DateTimeFormat("hu-HU", { month: "short", day: "numeric", timeZone: "UTC" });
const fullFmt = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const date = (value) => new Date(`${value}T00:00:00Z`);
const label = (point, withYear = false) => {
  const fmt = withYear ? fullFmt : dayFmt;
  return point.start === point.end ? fmt.format(date(point.start)) : `${dayFmt.format(date(point.start))} – ${fmt.format(date(point.end))}`;
};

const W = 600;
const H = 100;

// A sorok nagyságrendben eltérnek (pl. 2000 megjelenés, 40 kattintás), ezért mindegyik saját skálát kap.
// Színek a tölcsérrel közösen: megjelenés teal, kattintás (a látogató párja) narancs, gombnyomás zöld.
const COLORS = {
  impressions: { line: SEO_COLORS.impressions.text, dot: SEO_COLORS.impressions.bg },
  visitors: { line: SEO_COLORS.visitors.text, dot: SEO_COLORS.visitors.bg },
  conversions: { line: SEO_COLORS.clicks.text, dot: SEO_COLORS.clicks.bg },
};

// null érték (nincs mérés) megszakítja a vonalat: a mérés előtti szakasz üres marad, nem nulla.
function Panel({ title, points, field, color: colorKey, selected }) {
  const values = points.map((p) => p[field]);
  const peak = Math.max(0, ...values.filter((v) => v != null));
  const max = Math.max(1, peak);
  const x = (i) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v) => H - (v / max) * (H - 4);
  const segments = [];
  values.forEach((v, i) => {
    if (v == null) return;
    if (i === 0 || values[i - 1] == null) segments.push([]);
    segments.at(-1).push(i);
  });
  const lineOf = (seg) => seg.map((i, k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(values[i]).toFixed(1)}`).join("");
  const color = COLORS[colorKey].line;
  const unmeasured = values.some((v) => v == null);

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-xs text-zinc-500">
        <span className="font-medium">{title}</span>
        <span>{unmeasured && segments.length ? "részben mért · " : ""}max. {segments.length ? nf.format(peak) : "–"}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`h-20 w-full ${color}`} aria-hidden="true">
        <line x1="0" x2={W} y1={H} y2={H} stroke="currentColor" strokeOpacity="0.25" vectorEffect="non-scaling-stroke" />
        {segments.map((seg) => (
          <g key={seg[0]}>
            <path d={`${lineOf(seg)}L${x(seg.at(-1))},${H}L${x(seg[0])},${H}Z`} fill="currentColor" fillOpacity="0.15" />
            <path d={lineOf(seg)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </g>
        ))}
        {selected !== null && values[selected] != null && (
          <circle cx={x(selected)} cy={y(values[selected])} r="3" fill="currentColor" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
    </div>
  );
}

const pctFmt = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 0, signDisplay: "exceptZero" });

function Versus({ item }) {
  const pct = item.pct === null ? null : Math.round(item.pct * 100);
  const tone = !pct ? "text-zinc-500" : pct > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
  return (
    <dd className="text-xs text-zinc-500 tabular-nums">
      Előző 3 hó havi átlaga: {nf.format(item.average)}
      {pct !== null && <span className={`ml-1 font-medium ${tone}`}>{pctFmt.format(pct)}%</span>}
    </dd>
  );
}

// A tölcsér kapcsolója szerint: Google nézetben a keresés és a Google-ből jött gombnyomás,
// Összesített nézetben a megjelenés mellett minden forrás látogatója és gombnyomása.
const ROWS = {
  google: [
    { field: "impressions", label: "Megjelenés", color: "impressions" },
    { field: "clicks", label: "Látogató a Google-ből", color: "visitors" },
    { field: "conversions", label: "Gombnyomás a Google-ből", color: "conversions" },
  ],
  total: [
    { field: "impressions", label: "Megjelenés", color: "impressions" },
    { field: "visitorsAll", label: "Összes látogató", color: "visitors" },
    { field: "conversionsAll", label: "Összes gombnyomás", color: "conversions" },
  ],
};

export function SearchTrendChart({ days }) {
  const { view, range } = useFunnelView();
  const [hover, setHover] = useState(null);
  const points = useMemo(() => trendSeries(days, range), [days, range]);
  const selected = hover !== null && hover < points.length ? hover : null;
  const shown = selected !== null ? points[selected] : null;
  const weekly = TREND_RANGES[range].step > 1;
  // Vercel-adat nélkül (nincs bekötve vagy hiba) a Vercel-sorok el sem jelennek.
  const rows = (ROWS[view] ?? ROWS.google).filter((row) => row.field === "impressions" || row.field === "clicks" || days.some((day) => day[row.field] != null));
  const total = (field) => points.reduce((sum, p) => sum + (p[field] ?? 0), 0);
  // Csak az 1 hónapos nézetben: az utolsó 30 nap az előző 3 hónap havi átlagához képest.
  const comparison = range === "1m" ? monthComparison(days, rows.map((row) => row.field)) : null;
  const valueText = (field) => {
    if (!shown) return nf.format(total(field));
    return shown[field] == null ? "–" : nf.format(shown[field]);
  };

  const pick = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setHover(Math.round(ratio * (points.length - 1)));
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-zinc-500">{weekly ? "Heti összeg" : "Napi bontás"}</p>

      <dl className={`grid gap-3 ${rows.length > 2 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"}`}>
        {rows.map((row) => (
          <div key={row.field}>
            <dt className="flex items-center gap-1.5 text-xs text-zinc-500"><span aria-hidden="true" className={`h-2 w-2 rounded-full ${COLORS[row.color].dot}`} />{row.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{valueText(row.field)}</dd>
            {comparison?.[row.field] && <Versus item={comparison[row.field]} />}
          </div>
        ))}
      </dl>
      <p className="-mt-2 text-xs text-zinc-500" aria-live="polite">
        {shown ? label(shown, true) : `${label({ start: points[0].start, end: points[points.length - 1].end }, true)}, összesen`}
      </p>

      <div
        className="relative cursor-crosshair touch-pan-y space-y-3"
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") setHover(null); }}
      >
        {rows.map((row) => (
          <Panel key={row.field} title={row.label} points={points} field={row.field} color={row.color} selected={selected} />
        ))}
        {selected !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-px bg-zinc-300 dark:bg-zinc-600"
            style={{ left: `${points.length === 1 ? 50 : (selected / (points.length - 1)) * 100}%` }}
          />
        )}
        <div className="flex justify-between text-xs text-zinc-500">
          <span>{dayFmt.format(date(points[0].start))}</span>
          <span>{dayFmt.format(date(points[points.length - 1].end))}</span>
        </div>
      </div>
    </div>
  );
}
