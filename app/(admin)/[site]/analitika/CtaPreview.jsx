"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { MSG } from "@/client-kit/lib/cms-bridge-protocol";
import { ctaRows, ctaTotals, shareOf } from "@/lib/seo/cta";
import { TREND_RANGES } from "@/lib/seo/trend";
import { useFunnelView } from "./FunnelView";
import { SEO_COLORS, SEO_HEX } from "@/lib/seo/colors";
import { getCtaPagesAction } from "./actions";

const nf = new Intl.NumberFormat("hu-HU");
const RANGES = Object.keys(TREND_RANGES);
// A weboldal asztali méretben töltődik be, és ezt kicsinyítjük a doboz szélességére.
const SIZE = { width: 1280, height: 800 };

const ICONS = {
  phone: "M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z",
  email: "M4 6h16v12H4zM4 6l8 7 8-7",
  form: "M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4",
  quote: "M4 12h13M12 5l7 7-7 7",
  social: "M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0",
  other: "M8 12h8",
};

// Nem konverziós gomb (pl. útvonal, vélemények, social): érdeklődést jelez, nem megkeresést.
function InterestTag() {
  return <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-normal text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">érdeklődés</span>;
}

function Icon({ kind }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[kind] ?? ICONS.other} />
    </svg>
  );
}

// Élő, kicsinyített előnézet a weboldalról: a kiválasztott gombra görget és kiemeli (CmsBridge, HIGHLIGHT_CTA).
// Csak nézet: az iframe nem kattintható, és a weboldal keretben nem mér (beforeSend), így nem torzítja a statisztikát.
function SitePreview({ origin, path, event }) {
  const boxRef = useRef(null);
  const frameRef = useRef(null);
  // A doboz mérete: a szélességből a kicsinyítés, a magasságból (a jobb hasábhoz nyúlik) a betöltött oldal magassága.
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [connected, setConnected] = useState(false);
  const size = SIZE;
  const src = `${origin}${path}`;

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => setBox({ width: el.clientWidth, height: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const scale = box.width ? Math.min(1, box.width / size.width) : 0.4;
  const frameHeight = Math.max(size.height, box.height / scale);

  const post = useCallback((msg) => frameRef.current?.contentWindow?.postMessage(msg, origin), [origin]);
  const greet = useCallback(() => {
    post({ type: MSG.INIT, mode: "navigate" });
    post({ type: MSG.HIGHLIGHT_CTA, event, color: SEO_HEX.clicks });
  }, [post, event]);

  // A bridge betöltéskor köszön (HELLO); a PATH válasz jelzi, hogy él a kapcsolat.
  useEffect(() => {
    const onMessage = (e) => {
      if (e.origin !== origin || e.source !== frameRef.current?.contentWindow) return;
      if (e.data?.type === MSG.HELLO) greet();
      if (e.data?.type === MSG.PATH) setConnected(true);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [origin, greet]);

  // Gombváltás ugyanazon az oldalon: csak üzenet, újratöltés nélkül.
  useEffect(() => {
    greet();
  }, [greet]);

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-zinc-300 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800">
      <div className="flex items-center gap-1.5 border-b border-zinc-300 px-3 py-2 dark:border-zinc-700">
        <span className="h-2 w-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
        <span className="h-2 w-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
        <span className="h-2 w-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />
        <span className="ml-2 truncate text-xs text-zinc-500">{src.replace(/^https?:\/\//, "")}</span>
      </div>
      <div ref={boxRef} className="relative flex-1 overflow-hidden bg-white" style={{ minHeight: size.height * scale }}>
        <iframe
          ref={frameRef}
          src={src}
          title="Weboldal előnézet"
          tabIndex={-1}
          loading="lazy"
          onLoad={greet}
          className="pointer-events-none absolute top-0 left-0 origin-top-left border-0 bg-white"
          style={{ width: size.width, height: frameHeight, transform: `scale(${scale})` }}
        />
        {/* Átlátszó fedőréteg: a keretet a látogató nem görgetheti (Safari a pointer-events:none ellenére is
            továbbadja a görgetést az iframe-nek); a görgetés így az admin oldalé. A kiemelés görgetése megy. */}
        <div aria-hidden="true" className="absolute inset-0" />
        {!connected && (
          <p className="absolute inset-x-0 bottom-2 mx-auto w-fit rounded-md bg-white/90 px-2 py-1 text-xs text-zinc-600 dark:bg-zinc-900/90 dark:text-zinc-300">
            Előnézet betöltése…
          </p>
        )}
      </div>
    </div>
  );
}

// A kiválasztott gombsor nyomásai aloldalanként (melyik oldalon nyomták). Lusta: csak kiválasztáskor kéri le,
// a kiválasztott időszakra és nézetre (összes / csak Google), így összege egyezik a fenti számmal.
function CtaPages({ slug, button, period, view }) {
  const [state, setState] = useState({ key: null, pages: null, error: null });
  const [pending, startTransition] = useTransition();
  const id = period ? `${button.key}|${period.start}|${period.end}|${view}` : null;

  useEffect(() => {
    if (!id || state.key === id) return;
    startTransition(async () => {
      const result = await getCtaPagesAction(slug, button.key, period.start, period.end, view);
      setState({ key: id, pages: result.pages ?? null, error: result.error ?? null });
    });
  }, [id, slug, button.key, period, view, state.key]);

  if (!period) return null;
  const ready = state.key === id && !pending;
  return (
    <div className="mt-3 border-t border-zinc-200 pt-2 dark:border-zinc-700">
      <p className="text-xs font-medium text-zinc-500">Aloldalanként</p>
      {!ready ? (
        <p className="mt-1 text-xs text-zinc-400">Betöltés…</p>
      ) : state.error ? (
        <p className="mt-1 text-xs text-zinc-500">{state.error}</p>
      ) : !state.pages?.length ? (
        <p className="mt-1 text-xs text-zinc-400">Ebben az időszakban nem nyomták meg.</p>
      ) : (
        <ul className="mt-1 space-y-0.5 text-xs">
          {state.pages.map((page) => (
            <li key={page.path} className="flex justify-between gap-2">
              <span className="min-w-0 truncate text-zinc-600 dark:text-zinc-300">{page.path === "/" ? "Főoldal" : page.path}</span>
              <span className="tabular-nums text-zinc-500">{nf.format(page.count)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// windows: { "1m" | "3m" | "1y": { all, google } | null }. origin: a weboldal (frameUrl), buttons: ctaButtonsOf(site).
// pagesSlug + periods ({ [range]: { start, end } | null }): aloldalankénti bontás; pagesSlug null → nincs.
export function CtaPreview({ origin, buttons, windows, pagesSlug = null, periods = {} }) {
  const { view, range } = useFunnelView();
  const rows = useMemo(() => ctaRows(buttons, windows, view, range), [buttons, windows, view, range]);
  // Megkeresés (konverzió) és érdeklődés külön összeg; a százalék a saját csoportjához mér.
  const totals = useMemo(() => ctaTotals(rows.filter((row) => row.conversion !== false), RANGES), [rows]);
  const interestRows = useMemo(() => rows.filter((row) => row.conversion === false), [rows]);
  const interestTotals = useMemo(() => ctaTotals(interestRows, RANGES), [interestRows]);
  // A kiválasztott időszakban / nézetben 0 nyomású gombok nem látszanak (Lehel kérése); az ismeretlen (null) marad.
  const shown = useMemo(() => rows.filter((row) => row.counts[range] !== 0), [rows, range]);
  const showInterest = (interestTotals[range] ?? 0) > 0;
  const [selected, setSelected] = useState(rows[0]?.key ?? null);
  const current = shown.find((row) => row.key === selected) ?? shown[0];
  if (!current) return <p className="text-sm text-zinc-500">Ebben az időszakban egyik gombot sem nyomták meg.</p>;
  const isInterest = current.conversion === false;
  const share = shareOf(current.counts[range], (isInterest ? interestTotals : totals)[range]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <SitePreview key={current.path} origin={origin} path={current.path} event={current.key} />

      <div className="space-y-3">
        <div className="rounded-xl bg-zinc-50 p-4 dark:bg-zinc-800/60">
          <p className="flex items-center gap-2 font-medium"><Icon kind={current.kind} />{current.label}{isInterest && <InterestTag />}</p>
          <p className="mt-0.5 text-xs text-zinc-500">{current.path === "/" ? "Főoldal" : current.path}</p>
          {/* Az időszakot a felső sáv mutatja, itt nem ismételjük. */}
          <p className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-semibold tabular-nums">{current.counts[range] == null ? "–" : nf.format(current.counts[range])}</span>
            <span className="text-sm text-zinc-500">gombnyomás</span>
          </p>
          {share != null && <p className="mt-1 text-xs text-zinc-500">Az összes {isInterest ? "érdeklődés" : "megkeresés"} {share}%-a</p>}
          {pagesSlug && <CtaPages slug={pagesSlug} button={current} period={periods[range] ?? null} view={view} />}
        </div>

        <ul className="space-y-1">
          {shown.map((row) => {
            const count = row.counts[range];
            const active = row.key === current.key;
            return (
              <li key={row.key}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelected(row.key)}
                  className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                    active ? SEO_COLORS.clicks.selected : "border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/60"
                  }`}
                >
                  <Icon kind={row.kind} />
                  <span className="min-w-0 flex-1 truncate">{row.label}</span>
                  {row.conversion === false && <InterestTag />}
                  <span className="tabular-nums font-medium">{count == null ? "–" : nf.format(count)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="space-y-1 border-t border-zinc-200 pt-2 text-sm dark:border-zinc-800">
          <p className="flex justify-between">
            <span className="text-zinc-500">{showInterest ? "Megkeresés összesen" : "Összesen"}</span>
            <span className="font-semibold tabular-nums">{totals[range] == null ? "–" : nf.format(totals[range])}</span>
          </p>
          {showInterest && (
            <p className="flex justify-between">
              <span className="text-zinc-500">Érdeklődés összesen</span>
              <span className="tabular-nums text-zinc-500">{interestTotals[range] == null ? "–" : nf.format(interestTotals[range])}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
