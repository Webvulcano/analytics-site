"use client";

import { useEffect, useRef, useState } from "react";

const nf = new Intl.NumberFormat("hu-HU");
const count = (value) => (value === null ? "–" : nf.format(value));
const percent = (value) =>
  `${new Intl.NumberFormat("hu-HU", { maximumFractionDigits: value < 0.1 ? 1 : 0 }).format(value * 100)}%`;
const monthDate = (month) => new Date(`${month}-01T00:00:00Z`);
const monthLong = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long", timeZone: "UTC" });
const monthShort = new Intl.DateTimeFormat("hu-HU", { month: "short", timeZone: "UTC" });

const VIEWS = [
  { key: "google", label: "Google" },
  { key: "total", label: "Összesített" },
];
const SPARK_MONTHS = 6;

// 500 megjelenéstől: keskenyedő tölcsér. A sáv alakja fix, nem arányos: 2400 → 180 → 26 mellett az alsó sáv olvashatatlan lenne.
const SHAPES = [
  { width: "100%", clipPath: "polygon(0 0, 100% 0, 93% 100%, 7% 100%)", color: "bg-zinc-100 dark:bg-zinc-800" },
  { width: "86%", clipPath: "polygon(0 0, 100% 0, 90% 100%, 10% 100%)", color: "bg-zinc-200 dark:bg-zinc-700" },
  { width: "68%", clipPath: "polygon(0 0, 100% 0, 88% 100%, 12% 100%)", color: "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" },
];

// 500 megjelenés alatt: egymás melletti csempék, a két utolsó zárva.
const TILE = "w-full rounded-lg border border-zinc-200 bg-zinc-50 px-1 py-3 text-center dark:border-zinc-700 dark:bg-zinc-800";

function Arrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-zinc-400">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function changeText(step) {
  if (step.value === null || !step.previous) return null;
  const change = Math.round(((step.value - step.previous) / step.previous) * 100);
  return `Az előző hónaphoz: ${change > 0 ? "+" : ""}${change}%`;
}

function ViewSlider({ active, onChange }) {
  const index = VIEWS.findIndex((view) => view.key === active);
  return (
    <div role="group" aria-label="Tölcsér nézete" className="relative grid w-64 max-w-full grid-cols-2 rounded-full bg-zinc-200 p-1 dark:bg-zinc-800">
      <span
        aria-hidden="true"
        className="absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-white shadow-sm transition-transform duration-200 motion-reduce:transition-none dark:bg-zinc-600"
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {VIEWS.map((view) => (
        <button
          key={view.key}
          type="button"
          aria-pressed={view.key === active}
          onClick={() => onChange(view.key)}
          className={`relative rounded-full py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-zinc-500 ${
            view.key === active ? "text-zinc-900 dark:text-white" : "text-zinc-600 dark:text-zinc-400"
          }`}
        >
          {view.label}
        </button>
      ))}
    </div>
  );
}

function SparkBars({ series }) {
  const recent = series.slice(-SPARK_MONTHS);
  const max = Math.max(1, ...recent.map((point) => point.value ?? 0));
  return (
    <div className="mt-2 flex h-10 items-end gap-1">
      {recent.map((point) => (
        <span
          key={point.month}
          className={`flex-1 rounded-t ${point.value === null ? "border-b border-dashed border-zinc-400" : "bg-zinc-800 dark:bg-zinc-300"}`}
          style={{ height: point.value ? `max(${(point.value / max) * 100}%, 2px)` : point.value === 0 ? "2px" : 0 }}
        />
      ))}
    </div>
  );
}

// A kis grafikon csak valódi egérrel jelenik meg; érintésnél a koppintás rögtön a popupot nyitja.
function StepTooltip({ step }) {
  const change = changeText(step);
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute top-full left-1/2 z-20 mt-1 hidden w-52 -translate-x-1/2 rounded-lg border border-zinc-200 bg-white p-3 text-xs text-zinc-700 shadow-lg group-hover:block group-has-focus-visible:block dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
    >
      <p className="font-medium">Utolsó hónapok</p>
      <SparkBars series={step.series} />
      {change && <p className="mt-2">{change}</p>}
      <p className="mt-1 text-zinc-500">Kattints a havi grafikonhoz</p>
    </div>
  );
}

function Step({ step, onOpen }) {
  return (
    <div className="group relative flex h-full w-full justify-center">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${step.label}: ${count(step.value)}. Havi grafikon megnyitása`}
        onClick={onOpen}
        className={`${TILE} h-full cursor-pointer outline-none transition hover:border-zinc-400 focus-visible:ring-2 focus-visible:ring-zinc-500 dark:hover:border-zinc-500`}
      >
        <span className="block text-xl font-semibold tabular-nums">{count(step.value)}</span>
        <span className="mt-0.5 block text-xs font-medium text-zinc-600 dark:text-zinc-300">{step.label}</span>
        {step.previous !== null && <span className="mt-0.5 block text-xs text-zinc-500">Előző hónap: {count(step.previous)}</span>}
      </button>
      <StepTooltip step={step} />
    </div>
  );
}

function FunnelStep({ step, shape, onOpen }) {
  return (
    <div className="group relative flex w-full justify-center">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${step.label}: ${count(step.value)}. Havi grafikon megnyitása`}
        onClick={onOpen}
        className={`cursor-pointer px-[13%] py-4 text-center outline-none transition hover:brightness-95 focus-visible:underline dark:hover:brightness-110 ${shape.color}`}
        style={{ width: shape.width, clipPath: shape.clipPath }}
      >
        <span className="block text-xs font-medium">{step.label}</span>
        <span className="mt-0.5 block text-2xl font-semibold tabular-nums">{count(step.value)}</span>
        {step.previous !== null && <span className="mt-0.5 block text-xs">Előző hónap: {count(step.previous)}</span>}
      </button>
      <StepTooltip step={step} />
    </div>
  );
}

function Rate({ value, text }) {
  return (
    <p className="min-h-7 py-1.5 text-xs text-zinc-600 dark:text-zinc-300">
      {value !== null && <>↓ {percent(value)} {text}</>}
    </p>
  );
}

// Valódi szám nélkül: a homályosítás alatt se látsszon nulla vagy félrevezető adat.
function LockedStep({ step }) {
  return (
    <div className={`${TILE} h-full`}>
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

function MonthlyChart({ series, milestones }) {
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
      {titlesIn(point.month).length > 0 && <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">Mérföldkő: {titlesIn(point.month).join(", ")}</p>}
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
            {titlesIn(item.month).length > 0 && <span aria-hidden="true" className="absolute top-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-amber-500" />}
            <span
              className={`block w-full rounded-t ${
                item.value === null
                  ? "border-b-2 border-dashed border-zinc-300 dark:border-zinc-600"
                  : index === selected
                    ? "bg-zinc-900 dark:bg-white"
                    : "bg-zinc-400 dark:bg-zinc-500"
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
          <MonthlyChart key={step.label} series={step.series} milestones={milestones} />
          {step.key !== "impressions" && (
            <p className="text-xs text-zinc-500">Az első mért hónap alacsonyabb lehet, ha a mérés hónap közben indult.</p>
          )}
        </div>
      )}
    </dialog>
  );
}

export function SeoFunnel({ funnels, ctaNames, lockText = null, milestones = [] }) {
  const [active, setActive] = useState("google");
  const [openKey, setOpenKey] = useState(null);
  const { steps, entryRate, clickRate } = funnels[active];
  const stepProps = (index) => ({ step: steps[index], onOpen: () => setOpenKey(steps[index].key) });
  const dialog = <StepDialog step={steps.find((step) => step.key === openKey)} milestones={milestones} onClose={() => setOpenKey(null)} />;
  if (lockText) {
    return (
      <div className="space-y-2">
        <div className={STRIP}>
          <Step {...stepProps(0)} />
          <span className={CENTERED}><Arrow /></span>
          <LockedStep step={steps[1]} />
          <span className={CENTERED}><Arrow /></span>
          <LockedStep step={steps[2]} />
        </div>
        <p className="text-center text-sm text-zinc-500">{lockText}, és megnyílik</p>
        {dialog}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <ViewSlider active={active} onChange={setActive} />
      <div className="flex flex-col items-center">
        <FunnelStep {...stepProps(0)} shape={SHAPES[0]} />
        <Rate value={entryRate} text="eljutott az oldalra" />
        <FunnelStep {...stepProps(1)} shape={SHAPES[1]} />
        <Rate value={clickRate} text="nyomott gombot" />
        <FunnelStep {...stepProps(2)} shape={SHAPES[2]} />
      </div>
      <p className="text-xs text-zinc-500">
        {active === "google"
          ? "A Google-ből jött látogatók a találati listából, a hirdetésekből és a Cégprofilból együtt számolnak."
          : "A látogatók és a gombnyomások minden forrásból számolnak, a megjelenés csak a Google keresőből."}
        {ctaNames.length > 0 && ` Gombnyomás: ${ctaNames.join(", ")}.`}
      </p>
      {dialog}
    </div>
  );
}
