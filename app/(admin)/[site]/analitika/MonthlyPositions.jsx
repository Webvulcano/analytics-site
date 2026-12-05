"use client";

import { useState } from "react";
import { positionBand } from "@/lib/seo/monthly";
import { useFunnelView } from "./FunnelView";

const CARD = "rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const SELECT = "w-full max-w-md cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 dark:border-zinc-700 dark:bg-zinc-900";
// Csak a SEO-modul színei (lib/seo/colors.js): az első helyek zölden, az első oldal után halványan.
const BAND_CLASS = {
  top: "font-semibold text-green-600 dark:text-green-400",
  page1: "font-medium",
  beyond: "text-zinc-400 dark:text-zinc-500",
};

const pf = new Intl.NumberFormat("hu-HU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const monthShort = new Intl.DateTimeFormat("hu-HU", { month: "short", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long", timeZone: "UTC" });
const asDate = (month) => new Date(`${month}-01T00:00:00Z`);

const W = 600;
const H = 180;
const PAD = 10;

const cellText = (cell, month) => {
  const name = monthLong.format(asDate(month));
  if (!cell) return `${name}: nem jelent meg a Google-ben`;
  const page = cell.page ? ` · oldal: ${cell.page}` : "";
  // Megjelenés és kattintás nem látszik (Lehel, 2026-12-05): csak a helyezés; a kevés adatból számolt hely jelölve.
  const low = cell.low ? " (kevés keresés, bizonytalan)" : "";
  return `${name}: átlagosan ${pf.format(cell.position)}. hely${low}${page}`;
};

// Egy kulcsszó havi helyezése vonalon. Az 1. hely van felül; a hónap, amikor nem jelent meg, megszakítja a vonalat.
// A zöld sáv az 1–3. hely, a szaggatott vonal az első oldal vége (10. hely).
function PositionChart({ row, columns }) {
  const [hover, setHover] = useState(null);
  const values = row.cells.map((cell) => cell?.position ?? null);
  const worst = Math.max(1, ...values.filter((v) => v !== null));
  const bottom = worst <= 10 ? 10 : Math.ceil(worst / 5) * 5;
  const x = (i) => (columns.length === 1 ? W / 2 : (i / (columns.length - 1)) * W);
  const y = (p) => PAD + ((p - 1) / (bottom - 1)) * (H - 2 * PAD);
  const pct = (p) => (y(p) / H) * 100;
  const segments = [];
  values.forEach((v, i) => {
    if (v === null) return;
    if (i === 0 || values[i - 1] === null) segments.push([]);
    segments.at(-1).push(i);
  });
  const lineOf = (seg) => seg.map((i, k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(values[i]).toFixed(1)}`).join("");
  const ticks = [...new Set([1, 3, 10, bottom])].filter((t) => t <= bottom);
  const selected = hover !== null && hover < columns.length ? hover : null;
  const last = columns.length - 1;

  const pick = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setHover(Math.round(ratio * last));
  };

  return (
    <div className="space-y-2">
      <p className="text-sm tabular-nums text-zinc-600 dark:text-zinc-300" aria-live="polite">
        {selected !== null
          ? cellText(row.cells[selected], columns[selected])
          : "Mutass a grafikonra (vagy koppints rá) a havi részletekért."}
      </p>
      <div className="flex gap-2">
        {/* Helyezés-skála: HTML-ben, hogy a felirat ne torzuljon a nyújtott SVG-vel. */}
        <div className="relative w-8 shrink-0 text-right text-xs tabular-nums text-zinc-400" style={{ height: H }} aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${pct(t)}%` }}>{t}.</span>
          ))}
        </div>
        <div
          className="relative min-w-0 flex-1 cursor-crosshair touch-pan-y"
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={(event) => { if (event.pointerType === "mouse") setHover(null); }}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full text-zinc-800 dark:text-zinc-100" style={{ height: H }} role="img" aria-label={`${row.query}: havi átlagos helyezés`}>
            <rect x="0" y={y(1) - PAD} width={W} height={y(3.5) - y(1) + PAD} className="fill-green-600 dark:fill-green-400" fillOpacity="0.08" />
            {ticks.map((t) => (
              <line key={t} x1="0" x2={W} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={t === 10 ? 0.35 : 0.12} strokeDasharray={t === 10 ? "4 4" : undefined} vectorEffect="non-scaling-stroke" />
            ))}
            {segments.map((seg) => (
              <path key={seg[0]} d={lineOf(seg)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          {/* Pontok HTML-ben, hogy kerekek maradjanak. Kevés megjelenésnél üres karika (bizonytalan szám). */}
          {row.cells.map((cell, i) => cell && (
            <span
              key={columns[i]}
              aria-hidden="true"
              className={`pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-zinc-800 dark:border-zinc-100 ${cell.low ? "bg-white dark:bg-zinc-900" : "bg-zinc-800 dark:bg-zinc-100"} ${selected === i ? "scale-150" : ""}`}
              style={{ left: `${(x(i) / W) * 100}%`, top: `${pct(cell.position)}%` }}
            />
          ))}
          {selected !== null && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-zinc-300 dark:bg-zinc-600" style={{ left: `${(x(selected) / W) * 100}%` }} />
          )}
        </div>
      </div>
      {/* Hónap-feliratok a pontok alatt; keskeny kijelzőn csak minden második (az első és az utolsó mindig). */}
      <div className="relative ml-10 h-8 text-xs text-zinc-500" aria-hidden="true">
        {columns.map((month, i) => (
          <span
            key={month}
            className={`absolute -translate-x-1/2 whitespace-nowrap text-center ${i % 2 && i !== last ? "hidden sm:block" : ""}`}
            style={{ left: `${(x(i) / W) * 100}%` }}
          >
            <span className="block">{monthShort.format(asDate(month))}</span>
            {(i === 0 || month.endsWith("-01")) && <span className="block text-zinc-400">{month.slice(0, 4)}</span>}
          </span>
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
        <li><span className="text-green-600 dark:text-green-400">zöld sáv</span>: 1–3. hely</li>
        <li>szaggatott vonal: az első oldal vége (10. hely)</li>
        <li>üres karika: kevés keresés, a hely bizonytalan</li>
        <li>megszakad a vonal: abban a hónapban nem jelent meg</li>
      </ul>
    </div>
  );
}

function Table({ view, selected, onSelect }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-xs text-zinc-500 dark:border-zinc-800">
            <th scope="col" className="sticky left-0 bg-white py-2 pr-3 text-left font-medium dark:bg-zinc-900">Kifejezés</th>
            {view.columns.map((month, i) => (
              <th key={month} scope="col" className="whitespace-nowrap px-2 py-2 text-center font-medium">
                <span className="block">{monthShort.format(asDate(month))}</span>
                {(i === 0 || month.endsWith("-01")) && <span className="block text-xs font-normal text-zinc-400">{month.slice(0, 4)}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row, index) => (
            <tr key={row.query} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800">
              <th scope="row" className="sticky left-0 max-w-56 bg-white py-2 pr-3 text-left font-medium dark:bg-zinc-900">
                <button type="button" className={`cursor-pointer break-words text-left underline-offset-2 hover:underline ${index === selected ? "text-[#2bb3c0] underline" : ""}`} onClick={() => onSelect(index)} aria-pressed={index === selected}>
                  {row.query}
                </button>
              </th>
              {row.cells.map((cell, i) => (
                cell ? (
                  <td key={view.columns[i]} className={`px-2 py-2 text-center tabular-nums ${BAND_CLASS[positionBand(cell.position)]} ${cell.low ? "opacity-40" : ""}`} title={cellText(cell, view.columns[i])}>
                    {pf.format(cell.position)}
                  </td>
                ) : (
                  <td key={view.columns[i]} className="px-2 py-2 text-center text-zinc-300 dark:text-zinc-700" title={cellText(null, view.columns[i])}>–</td>
                )
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// views: { google, total } — a monthlyPositionView eredménye nézetenként (vagy null, ha még nincs mentett hónap).
// A felső Google / Összesített kapcsoló választ; a kiválasztott kulcsszó váltáskor megmarad, ha a másik nézetben is van.
export function MonthlyPositions({ views }) {
  const { view: source } = useFunnelView();
  const total = source === "total";
  const view = total ? views.total : views.google;
  const [selectedQuery, setSelectedQuery] = useState(null);
  if (!view) {
    return <p className={`${CARD} text-sm text-zinc-500`}>A havi helyezések a következő reggeli frissítéssel töltődnek be.</p>;
  }
  if (!view.rows.length) {
    return <p className={`${CARD} text-sm text-zinc-500`}>Még nincs megjeleníthető keresés.</p>;
  }
  const found = view.rows.findIndex((r) => r.query === selectedQuery);
  const selected = found === -1 ? 0 : found;
  const setSelected = (index) => setSelectedQuery(view.rows[index]?.query ?? null);
  const row = view.rows[selected];
  const tracked = view.rows.map((r, i) => [r, i]).filter(([r]) => r.tracked);
  const top = view.rows.map((r, i) => [r, i]).filter(([r]) => !r.tracked);
  const option = ([r, i]) => <option key={r.query} value={i}>{r.query}</option>;

  return (
    <div className={`${CARD} space-y-4`}>
      <label className="block space-y-1">
        <span className="text-xs text-zinc-500">Kulcsszó</span>
        <select className={SELECT} value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
          {tracked.length > 0 && <optgroup label="Figyelt kulcsszavak">{tracked.map(option)}</optgroup>}
          {top.length > 0 && <optgroup label="Leggyakoribb keresések">{top.map(option)}</optgroup>}
        </select>
      </label>
      <PositionChart key={row.query} row={row} columns={view.columns} />
      <details>
        <summary className="cursor-pointer text-sm font-medium">Az összes kulcsszó táblázatban</summary>
        <p className="mt-1 text-xs text-zinc-500">Kattints egy kifejezésre: az kerül a grafikonra. A számra mutatva a hónap és az oldal is látszik.</p>
        <div className="mt-2">
          <Table view={view} selected={selected} onSelect={setSelected} />
        </div>
      </details>
      <p className="text-xs text-zinc-500">
        {total
          ? "Forrás: Google Search Console. A weboldalad (a keresésre legtöbbször megjelenő oldal) és a Cégprofilod (térképes találat) együtt, a hónap átlaga."
          : "Forrás: Google Search Console. A weboldal helyezése a sima (organikus) találatok között, a hónap átlaga, a keresésre legtöbbször megjelenő oldalé. A térképes (Cégprofil) találat nincs benne."}
      </p>
    </div>
  );
}
