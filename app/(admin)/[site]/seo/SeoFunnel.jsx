"use client";

import { useState } from "react";

const nf = new Intl.NumberFormat("hu-HU");
const count = (value) => (value === null ? "–" : nf.format(value));
const percent = (value) =>
  `${new Intl.NumberFormat("hu-HU", { maximumFractionDigits: value < 0.1 ? 1 : 0 }).format(value * 100)}%`;

const VIEWS = [
  { key: "google", label: "Google" },
  { key: "total", label: "Összesített" },
];

// A sáv alakja fix, nem arányos: 2400 → 180 → 26 mellett az alsó sáv olvashatatlan lenne.
const SHAPES = [
  { width: "100%", clipPath: "polygon(0 0, 100% 0, 93% 100%, 7% 100%)", color: "bg-zinc-100 dark:bg-zinc-800" },
  { width: "86%", clipPath: "polygon(0 0, 100% 0, 90% 100%, 10% 100%)", color: "bg-zinc-200 dark:bg-zinc-700" },
  { width: "68%", clipPath: "polygon(0 0, 100% 0, 88% 100%, 12% 100%)", color: "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" },
];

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

function Step({ step, shape }) {
  return (
    <div className={`px-[13%] py-4 text-center ${shape.color}`} style={{ width: shape.width, clipPath: shape.clipPath }}>
      <p className="text-xs font-medium">{step.label}</p>
      <p className="mt-0.5 text-2xl font-semibold tabular-nums">{count(step.value)}</p>
      {step.previous !== null && <p className="mt-0.5 text-xs">Előző hónap: {count(step.previous)}</p>}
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

export function SeoFunnel({ funnels, ctaNames }) {
  const [active, setActive] = useState("google");
  const { steps, entryRate, clickRate } = funnels[active];
  return (
    <div className="space-y-4">
      <ViewSlider active={active} onChange={setActive} />
      <div className="flex flex-col items-center">
        <Step step={steps[0]} shape={SHAPES[0]} />
        <Rate value={entryRate} text="eljutott az oldalra" />
        <Step step={steps[1]} shape={SHAPES[1]} />
        <Rate value={clickRate} text="nyomott gombot" />
        <Step step={steps[2]} shape={SHAPES[2]} />
      </div>
      <p className="text-xs text-zinc-500">
        {active === "google"
          ? "A Google-ből jött látogatók a találati listából, a hirdetésekből és a Cégprofilból együtt számolnak."
          : "A látogatók és a gombnyomások minden forrásból számolnak, a megjelenés csak a Google keresőből."}
        {ctaNames.length > 0 && ` Gombnyomás: ${ctaNames.join(", ")}.`}
      </p>
    </div>
  );
}
