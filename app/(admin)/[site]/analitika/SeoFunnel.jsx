"use client";

import { useEffect, useRef, useState } from "react";
import { useFunnelView } from "./FunnelView";
import { SEO_COLORS, SEO_PASTEL } from "@/lib/seo/colors";

const nf = new Intl.NumberFormat("hu-HU");
const count = (value) => (value === null ? "–" : nf.format(value));
const percent = (value) =>
  `${new Intl.NumberFormat("hu-HU", { maximumFractionDigits: value < 0.1 ? 1 : 0 }).format(value * 100)}%`;
const monthDate = (month) => new Date(`${month}-01T00:00:00Z`);
const monthLong = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long", timeZone: "UTC" });
const monthShort = new Intl.DateTimeFormat("hu-HU", { month: "short", timeZone: "UTC" });

const SPARK_MONTHS = 6;

// 500 megjelenés alatt: egymás melletti csempék, a két utolsó zárva.
const TILE = "w-full rounded-lg border border-t-4 border-zinc-200 bg-zinc-50 px-1 py-3 text-center dark:border-zinc-700 dark:bg-zinc-800";
// Lépésenként egy szín, a grafikonnal közös: megjelenés teal, látogató (és a GSC-kattintás) narancs, gombnyomás zöld.
const ACCENTS = [SEO_COLORS.impressions.borderTop, SEO_COLORS.visitors.borderTop, SEO_COLORS.clicks.borderTop];
const BARS = [SEO_COLORS.impressions.bg, SEO_COLORS.visitors.bg, SEO_COLORS.clicks.bg];
const barColor = (key) => BARS[["impressions", "visitors", "clicks"].indexOf(key)] ?? BARS[1];

function Arrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-zinc-400">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function SparkBars({ series, color }) {
  const recent = series.slice(-SPARK_MONTHS);
  const max = Math.max(1, ...recent.map((point) => point.value ?? 0));
  return (
    <div className="mt-2 flex h-10 items-end gap-1">
      {recent.map((point) => (
        <span
          key={point.month}
          className={`flex-1 rounded-t ${point.value === null ? "border-b border-dashed border-zinc-400" : color}`}
          style={{ height: point.value ? `max(${(point.value / max) * 100}%, 2px)` : point.value === 0 ? "2px" : 0 }}
        />
      ))}
    </div>
  );
}

// A kis grafikon csak valódi egérrel jelenik meg; érintésnél a koppintás rögtön a popupot nyitja.
function StepTooltip({ step }) {
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute top-full left-1/2 z-20 mt-1 hidden w-52 -translate-x-1/2 rounded-lg border border-zinc-200 bg-white p-3 text-xs text-zinc-700 shadow-lg group-hover:block group-has-focus-visible:block dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
    >
      <p className="font-medium">Utolsó hónapok</p>
      <SparkBars series={step.series} color={barColor(step.key)} />
      <p className="mt-1 text-zinc-500">Kattints a havi grafikonhoz</p>
    </div>
  );
}

function Step({ step, onOpen, accent = ACCENTS[0] }) {
  return (
    <div className="group relative flex h-full w-full justify-center">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${step.label}: ${count(step.value)}. Havi grafikon megnyitása`}
        onClick={onOpen}
        className={`${TILE} ${accent} h-full cursor-pointer outline-none transition hover:border-zinc-400 focus-visible:ring-2 focus-visible:ring-zinc-500 dark:hover:border-zinc-500`}
      >
        <span className="block text-xl font-semibold tabular-nums">{count(step.value)}</span>
        <span className="mt-0.5 block text-xs font-medium text-zinc-600 dark:text-zinc-300">{step.label}</span>
      </button>
      <StepTooltip step={step} />
    </div>
  );
}

// 500 megjelenéstől: vízszintes, folyó tölcsér. Oszloponként egy lépés, a sáv ívesen szűkül a következő lépés értékéig.
// Sávszín lépésenként, a grafikonnal közös: megjelenés teal, látogató narancs, gombnyomás zöld.
const FLOW_COLORS = SEO_PASTEL;
const NO_DATA_COLOR = "#a1a1aa";
const FLOW_ICONS = [
  <>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </>,
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </>,
  <>
    <path d="M9 9l5 12 1.8-5.2L21 14z" />
    <path d="M7.2 2.2 8 5.1" />
    <path d="m5.1 8-2.9-.8" />
    <path d="M14 4.1 12 6" />
    <path d="m6 12-1.9 2" />
  </>,
];

// Gyökös skála minimummal: lineárisan 2400 → 180 → 26 mellett az utolsó sáv egy vonal lenne.
const MIN_BAND = 0.07;
const bandSize = (value, reference) =>
  value === null || !reference ? MIN_BAND : Math.max(MIN_BAND, Math.sqrt(Math.min(value, reference) / reference));

// SVG-koordináták: oszloponként 100 egység széles, 100 magas; a sáv a 40. egységig egyenes, utána ívben vált.
const edge = (size, side) => 50 + side * 46 * size;
function bandPath(index, size, next) {
  const x = index * 100;
  const [t1, t2, b1, b2] = [edge(size, -1), edge(next, -1), edge(size, 1), edge(next, 1)];
  return `M${x} ${t1}L${x + 40} ${t1}C${x + 70} ${t1} ${x + 70} ${t2} ${x + 100} ${t2}L${x + 100} ${b2}C${x + 70} ${b2} ${x + 70} ${b1} ${x + 40} ${b1}L${x} ${b1}Z`;
}
function FlowFunnel({ steps, rates, onOpen }) {
  const values = steps.map((step) => (step.noData ? null : step.value));
  // A skála a tölcsér tetejéhez mér; a tölcsérben nincs összevetés korábbi időszakkal (Lehel döntése).
  const reference = values[0] || Math.max(1, ...values.filter((v) => v !== null));
  const sizes = values.map((value) => bandSize(value, reference));
  const footRates = [null, { value: rates.entry, text: "eljutott az oldalra" }, { value: rates.click, text: "nyomott gombot" }];

  return (
    <div className="space-y-2">
      <div className="relative">
        <div className="grid grid-cols-3">
          {steps.map((step, index) => (
            <div key={step.key} className="flex flex-col items-center gap-1 px-1 pt-3 text-center">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke={FLOW_COLORS[index]} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                {FLOW_ICONS[index]}
              </svg>
              <span className="min-h-8 text-xs font-medium text-zinc-700 sm:text-sm dark:text-zinc-200">{step.label}</span>
            </div>
          ))}
        </div>
        <div className="relative h-40 sm:h-52">
          <svg aria-hidden="true" viewBox="0 0 300 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            {sizes.map((size, index) => (
              <path key={`band-${index}`} d={bandPath(index, size, sizes[index + 1] ?? size)} fill={values[index] === null ? NO_DATA_COLOR : FLOW_COLORS[index]} opacity={values[index] === null ? 0.35 : 1} />
            ))}
          </svg>
          <div className="absolute inset-0 grid grid-cols-3">
            {steps.map((step) => (
              <div key={step.key} className="flex items-center justify-center px-1">
                {step.noData ? (
                  <span className="rounded bg-white/80 px-1.5 text-sm font-medium text-zinc-600 dark:bg-zinc-900/80 dark:text-zinc-300">Nincs adat</span>
                ) : (
                  <span className="text-xl font-semibold tabular-nums text-zinc-950 [text-shadow:0_0_4px_rgb(255_255_255/0.9),0_0_12px_rgb(255_255_255/0.8)] sm:text-3xl dark:text-white dark:[text-shadow:0_0_4px_rgb(0_0_0/0.8),0_0_12px_rgb(0_0_0/0.6)]">
                    {count(step.value)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3">
          {steps.map((step, index) => {
            const rate = footRates[index];
            return (
              <p key={step.key} className="min-h-4 px-1 pt-2 pb-3 text-center text-xs text-zinc-700 dark:text-zinc-200">
                {rate?.value != null && <><span className="font-semibold">{percent(rate.value)}</span> {rate.text}</>}
              </p>
            );
          })}
        </div>
        {/* Oszloponként egy gomb az egész oszlopra: kattintásra a havi grafikon, egérrel a kis előnézet. */}
        <div className="absolute inset-0 grid grid-cols-3">
          {steps.map((step, index) => (
            <div key={step.key} className={`group relative ${index > 0 ? "border-l border-zinc-200 dark:border-zinc-800" : ""}`}>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`${step.label}: ${step.noData ? "nincs adat" : count(step.value)}. Havi grafikon megnyitása`}
                onClick={() => onOpen(index)}
                className="h-full w-full cursor-pointer outline-none transition hover:bg-zinc-500/5 focus-visible:ring-2 focus-visible:ring-zinc-500 focus-visible:ring-inset"
              />
              <StepTooltip step={step} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Valódi szám nélkül: a homályosítás alatt se látsszon nulla vagy félrevezető adat.
function LockedStep({ step, accent }) {
  return (
    <div className={`${TILE} ${accent} h-full`}>
      <svg aria-label="Zárolva" role="img" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto h-6 w-6 text-zinc-400">
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      <span className="mt-0.5 block text-xs font-medium text-zinc-600 dark:text-zinc-300">{step.label}</span>
    </div>
  );
}

const STRIP = "grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-1 sm:gap-2";
const CENTERED = "flex items-center";

function MonthlyChart({ series, milestones, color }) {
  const titlesIn = (month) => milestones.filter((m) => m.date.slice(0, 7) === month).map((m) => m.title);
  const [selected, setSelected] = useState(series.length - 1);
  const max = Math.max(1, ...series.map((point) => point.value ?? 0));
  const point = series[selected] ?? series[series.length - 1];
  return (
    <div>
      <p className="text-sm">
        <span className="text-zinc-500">{monthLong.format(monthDate(point.month))}:</span>{" "}
        <span className="font-semibold tabular-nums">{point.value === null ? "nincs mérés" : count(point.value)}</span>
      </p>
      {titlesIn(point.month).length > 0 && <p className="mt-1 text-sm text-violet-700 dark:text-violet-400">Mérföldkő: {titlesIn(point.month).join(", ")}</p>}
      <div className="mt-3 flex h-40 items-end gap-1 border-b border-zinc-200 dark:border-zinc-700">
        {series.map((item, index) => (
          <button
            key={item.month}
            type="button"
            aria-label={`${monthLong.format(monthDate(item.month))}: ${item.value === null ? "nincs mérés" : count(item.value)}${titlesIn(item.month).length ? `. Mérföldkő: ${titlesIn(item.month).join(", ")}` : ""}`}
            onPointerEnter={() => setSelected(index)}
            onFocus={() => setSelected(index)}
            onClick={() => setSelected(index)}
            className="relative flex h-full min-w-0 flex-1 cursor-pointer items-end rounded-t outline-none focus-visible:ring-2 focus-visible:ring-zinc-500"
          >
            {titlesIn(item.month).length > 0 && <span aria-hidden="true" className="absolute top-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-violet-600 ring-2 ring-white dark:bg-violet-400 dark:ring-zinc-900" />}
            <span
              className={`block w-full rounded-t ${
                item.value === null
                  ? "border-b-2 border-dashed border-zinc-300 dark:border-zinc-600"
                  : index === selected
                    ? color
                    : `${color} opacity-40`
              }`}
              style={{ height: item.value ? `max(${(item.value / max) * 100}%, 3px)` : item.value === 0 ? "3px" : 0 }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-zinc-500">
        <span>{monthShort.format(monthDate(series[0].month))}</span>
        {series.length > 1 && <span>{monthShort.format(monthDate(series[series.length - 1].month))}</span>}
      </div>
    </div>
  );
}

function StepDialog({ step, milestones, onClose }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    if (step) dialogRef.current?.showModal();
  }, [step]);
  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      aria-labelledby="seo-step-title"
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/50 dark:bg-zinc-900 dark:text-zinc-100"
    >
      {step && (
        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <h3 id="seo-step-title" className="text-lg font-semibold">{step.label} havonta</h3>
            <button
              type="button"
              aria-label="Bezárás"
              onClick={() => dialogRef.current?.close()}
              className="cursor-pointer rounded-md px-2 py-1 text-zinc-500 outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-zinc-500 dark:hover:bg-zinc-800"
            >
              ✕
            </button>
          </div>
          <MonthlyChart key={step.label} series={step.series} milestones={milestones} color={barColor(step.key)} />
          {step.key !== "impressions" && (
            <p className="text-xs text-zinc-500">Az első mért hónap alacsonyabb lehet, ha a mérés hónap közben indult.</p>
          )}
        </div>
      )}
    </dialog>
  );
}

const dateFmt = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

// funnelsByRange: időszakonként a buildFunnels eredménye; a felső sáv kapcsolói választanak.
export function SeoFunnel({ funnelsByRange, lockText = null, milestones = [] }) {
  const { view: active } = useFunnelView();
  const [openKey, setOpenKey] = useState(null);
  const { range } = useFunnelView();
  const funnels = funnelsByRange[range] ?? funnelsByRange["1m"];
  // Ha a látogatómérés az időszakon belül indult (vagy nincs Vercel-adat), a látogató és a gombnyomás
  // nem az egész időszakot fedi: szám helyett „Nincs adat”, arány nélkül.
  const noTraffic = Boolean(funnels.partialFrom) || !funnels.hasTraffic;
  const { entryRate, clickRate } = funnels[active];
  const vercelEntry = funnels[active].steps[1]?.vercel;
  const rates = noTraffic ? { entry: vercelEntry ? null : entryRate, click: null } : { entry: entryRate, click: clickRate };
  const steps = funnels[active].steps.map((step) =>
    noTraffic && step.vercel ? { ...step, value: null, noData: true } : step
  );
  const notices = !lockText && (
    <>
      {funnels.partialFrom && (
        <p className="text-sm text-amber-800 dark:text-amber-300">
          A látogatómérés kezdete: {dateFmt.format(new Date(`${funnels.partialFrom}T12:00:00Z`))} Erre az időszakra ezért a weboldalon mért számokról (gombnyomás, összes látogató) nincs teljes adatunk.
        </p>
      )}
      {!funnels.hasTraffic && <p className="text-sm text-zinc-500">A látogatókról és a gombnyomásokról most nincs adatunk.</p>}
    </>
  );
  const stepProps = (index) => ({ step: steps[index], onOpen: () => setOpenKey(steps[index].key) });
  const dialog = <StepDialog step={steps.find((step) => step.key === openKey)} milestones={milestones} onClose={() => setOpenKey(null)} />;
  if (lockText) {
    return (
      <div className="space-y-2">
        <div className={STRIP}>
          <Step {...stepProps(0)} />
          <span className={CENTERED}><Arrow /></span>
          <LockedStep step={steps[1]} accent={ACCENTS[1]} />
          <span className={CENTERED}><Arrow /></span>
          <LockedStep step={steps[2]} accent={ACCENTS[2]} />
        </div>
        <p className="text-center text-sm text-zinc-500">{lockText}, és megnyílik</p>
        {dialog}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {notices}
      <FlowFunnel steps={steps} rates={rates} onOpen={(index) => setOpenKey(steps[index].key)} />
      {dialog}
    </div>
  );
}
