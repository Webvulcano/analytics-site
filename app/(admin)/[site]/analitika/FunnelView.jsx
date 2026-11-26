"use client";

import { createContext, useContext, useState } from "react";
import { DEFAULT_TREND_RANGE, TREND_RANGES } from "@/lib/seo/trend";

// A felső sáv két kapcsolója (Google / Összesített, időszak) a tölcsért, a grafikont és a listákat is váltja.
const FunnelViewContext = createContext({ view: "google", setView: () => {}, range: DEFAULT_TREND_RANGE, setRange: () => {} });

export function FunnelViewProvider({ children }) {
  const [view, setView] = useState("google");
  const [range, setRange] = useState(DEFAULT_TREND_RANGE);
  return <FunnelViewContext value={{ view, setView, range, setRange }}>{children}</FunnelViewContext>;
}

export const useFunnelView = () => useContext(FunnelViewContext);

const VIEWS = [
  { key: "google", label: "Google" },
  { key: "total", label: "Összesített" },
];

function ViewSlider({ active, onChange }) {
  const index = VIEWS.findIndex((view) => view.key === active);
  return (
    <div role="group" aria-label="Adatforrás" data-tour="view" className="relative grid w-64 max-w-full grid-cols-2 rounded-full bg-zinc-200 p-1 dark:bg-zinc-800">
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

function RangeTabs({ active, onChange }) {
  return (
    <div role="group" aria-label="Időszak" data-tour="range" className="flex gap-1 rounded-lg border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
      {Object.entries(TREND_RANGES).map(([key, item]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === active}
          onClick={() => onChange(key)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
            key === active ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

// Felső, ragadós sáv: innen vált a tölcsér, a grafikon és a listák is. notes: időszakonként a dátumtartomány.
export function FunnelViewBar({ notes = {} }) {
  const { view, setView, range, setRange } = useFunnelView();
  return (
    <div className="sticky top-0 z-30 -mx-4 flex flex-wrap items-center gap-3 border-b border-zinc-200 bg-background/90 px-4 py-3 backdrop-blur md:-mx-8 md:px-8 dark:border-zinc-800">
      <ViewSlider active={view} onChange={setView} />
      <RangeTabs active={range} onChange={setRange} />
      {notes[range] && <p className="text-sm text-zinc-500 sm:ml-auto">{notes[range]}</p>}
    </div>
  );
}

// Időszakonként előre renderelt tartalom (pl. szerveroldali listák); csak az aktív látszik.
export function RangePanes({ panes }) {
  const { range } = useFunnelView();
  return panes[range] ?? null;
}
