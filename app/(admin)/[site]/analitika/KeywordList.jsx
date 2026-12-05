"use client";

import { useState } from "react";
import { SEO_COLORS } from "@/lib/seo/colors";
import { positionText } from "@/lib/seo/keywords";
import { useFunnelView } from "./FunnelView";

const CARD = "rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const BUTTON = "cursor-pointer rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-zinc-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800";
// Alapból ennyi sor látszik; a „Továbbiak” után oldalanként PAGE_SIZE.
const COLLAPSED = 3;
const PAGE_SIZE = 10;

const nf = new Intl.NumberFormat("hu-HU");
const dayFmt = new Intl.DateTimeFormat("hu-HU", { month: "short", day: "numeric", timeZone: "UTC" });
const day = (date) => dayFmt.format(new Date(`${date}T00:00:00Z`));

function Badge({ children, tone }) {
  const cls = tone === "new"
    ? "border-[#2bb3c0] text-[#2bb3c0]"
    : "border-zinc-300 text-zinc-500 dark:border-zinc-700";
  return <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

function KeywordTable({ rows, total }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
            <th scope="col" className="py-2 pr-3 font-medium">Kifejezés</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Megjelenés</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Kattintás</th>
            <th scope="col" className="py-2 text-right font-medium">Helyezés</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.query} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800">
              <td className="py-2.5 pr-3">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="break-words font-medium">{row.query}</span>
                  {row.isNew && <Badge tone="new">Új</Badge>}
                  {row.brand && <Badge>Márkanév</Badge>}
                </span>
              </td>
              <td className={`py-2.5 pr-3 text-right font-medium tabular-nums ${SEO_COLORS.impressions.text}`}>{nf.format(row.impressions)}</td>
              <td className={`py-2.5 pr-3 text-right font-medium tabular-nums ${SEO_COLORS.visitors.text}`}>{nf.format(row.clicks)}</td>
              <td className="whitespace-nowrap py-2.5 text-right tabular-nums text-zinc-500">{positionText(total ? row.positionTotal : row.position)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Egy időszak listája. A szülő key-je az időszak, így váltáskor a lenyitás és a lapozás alaphelyzetbe áll.
function RangeList({ view, total }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const pages = Math.ceil(view.rows.length / PAGE_SIZE);
  const rows = open ? view.rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : view.rows.slice(0, COLLAPSED);
  const collapse = () => {
    setOpen(false);
    setPage(0);
  };

  return (
    <div className={`${CARD} space-y-3`}>
      {view.rows.length ? <KeywordTable rows={rows} total={total} /> : <p className="text-sm text-zinc-500">Ebben az időszakban még nincs megjeleníthető keresés.</p>}
      {/* Lehel, 2026-12-05: a helyezés a fő oldalé, mint a „Helyezés havonta”-ban. */}
      {view.rows.length > 0 && (
        <p className="text-xs text-zinc-500">
          {total
            ? "Helyezés: a weboldalad és a Cégprofilod (térképes találat) együtt, átlagosan."
            : "Helyezés: a keresésre legtöbbször megjelenő oldalad átlagos helye, a térképes (Cégprofil) találat nélkül."}
        </p>
      )}
      {view.rows.length > COLLAPSED && (
        !open ? (
          <button type="button" className={BUTTON} onClick={() => setOpen(true)}>
            Továbbiak ({view.rows.length - COLLAPSED})
          </button>
        ) : (
          // Kevesebb bal oldalt, lapozó középen (a jobb oldali üres oszlop tartja középen).
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <button type="button" className={`${BUTTON} justify-self-start`} onClick={collapse}>Kevesebb</button>
            {pages > 1 ? (
              <div className="flex items-center gap-2">
                <button type="button" className={BUTTON} onClick={() => setPage(page - 1)} disabled={page === 0} aria-label="Előző oldal">‹</button>
                <span className="text-sm tabular-nums text-zinc-500">{page + 1} / {pages}</span>
                <button type="button" className={BUTTON} onClick={() => setPage(page + 1)} disabled={page >= pages - 1} aria-label="Következő oldal">›</button>
              </div>
            ) : <span />}
            <span />
          </div>
        )
      )}
      {view.gone.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Eltűnt: {view.gone.length} kifejezés</summary>
          <p className="mt-1 text-xs text-zinc-500">Két hete (mérés: {day(view.compareOn)}) még megjelentél rájuk, most nem.</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {view.gone.map((query) => <li key={query} className="rounded-md bg-zinc-100 px-2 py-1 text-xs dark:bg-zinc-800">{query}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

// views: időszakonként a keywordView eredménye (vagy null, ha még nincs mentés). A felső kapcsoló választ.
export function KeywordList({ views }) {
  const { range, view: source } = useFunnelView();
  const view = views[range];
  if (!view) {
    return <p className={`${CARD} text-sm text-zinc-500`}>Az első mérés a következő reggeli frissítéssel készül el.</p>;
  }
  // A Google / Összesített kapcsoló csak a helyezést váltja (Lehel, 2026-12-05); a lapozás megmarad.
  return <RangeList key={range} view={view} total={source === "total"} />;
}
