"use client";

import { useState, useTransition } from "react";
import { setSeoTaskOverride } from "./actions";

const nf = new Intl.NumberFormat("hu-HU");

const LISTS = {
  website: { label: "Weboldal", title: "Ezek visznek közelebb a célhoz" },
  gbp: { label: "Google Cégprofil", title: "Teljes és rendezett Cégprofil" },
};

function ListSwitch({ active, onChange }) {
  return (
    <div role="group" aria-label="Checklista választása" className="grid w-full max-w-sm grid-cols-2 gap-1 rounded-full bg-zinc-200 p-1 dark:bg-zinc-800">
      {Object.entries(LISTS).map(([key, list]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === active}
          onClick={() => onChange(key)}
          className={`cursor-pointer rounded-full py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-zinc-500 ${
            key === active ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-600 dark:text-white" : "text-zinc-600 dark:text-zinc-400"
          }`}
        >
          {list.label}
        </button>
      ))}
    </div>
  );
}

function Check({ done }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
        done ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-400 dark:border-zinc-500"
      }`}
    >
      {done && (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3">
          <path d="M5 13l4 4L19 7" />
        </svg>
      )}
    </span>
  );
}

function Row({ row, isNext, canEdit, onMark, pending }) {
  const done = row.status === "done";
  const volume = row.evidence?.volume;
  const toggleable = canEdit && !row.machineDone && !row.hidden;
  return (
    <li className={`flex items-start gap-3 rounded-lg px-2 py-3 ${isNext ? "bg-amber-50 dark:bg-amber-950/40" : ""} ${row.hidden ? "opacity-50" : ""}`}>
      {toggleable ? (
        <button
          type="button"
          disabled={pending}
          aria-label={`${row.title}: ${done ? "jelölés törlése" : "késznek jelölés"}`}
          onClick={() => onMark(row.key, done ? null : "done")}
          className="cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 disabled:opacity-50"
        >
          <Check done={done} />
        </button>
      ) : (
        <Check done={done} />
      )}
      <div className="min-w-0 flex-1 text-sm">
        <p className={`break-words ${done ? "text-zinc-500 line-through" : "font-medium"}`}>{row.title}</p>
        {!done && isNext && <p className="mt-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">Következő lépés</p>}
        {!done && row.detail && <p className="mt-0.5 break-words text-zinc-600 dark:text-zinc-300">{row.detail}</p>}
        {canEdit && row.status === "unknown" && <p className="mt-0.5 text-xs text-zinc-500">Nincs mért adat, csak kézzel jelölhető.</p>}
        {canEdit && (
          <button
            type="button"
            disabled={pending}
            onClick={() => onMark(row.key, row.hidden ? null : "hidden")}
            className="mt-1 cursor-pointer text-xs text-zinc-500 underline hover:text-zinc-900 disabled:opacity-50 dark:hover:text-zinc-100"
          >
            {row.hidden ? "Visszahozás" : "Elrejtés"}
          </button>
        )}
      </div>
      {!done && volume !== null && volume !== undefined && (
        <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          {nf.format(volume)} keresés/hó
        </span>
      )}
    </li>
  );
}

// views: { website, gbp? }. A Cégprofil-listát csak az kapja meg, aki szerkesztheti.
export function SeoChecklist({ slug, views, canEdit }) {
  const [active, setActive] = useState("website");
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const view = views[active];
  const percent = view.total ? Math.round((view.doneCount / view.total) * 100) : 0;

  const onMark = (key, override) => {
    setFailed(false);
    startTransition(async () => {
      try {
        await setSeoTaskOverride(slug, key, override);
      } catch {
        setFailed(true);
      }
    });
  };
  const rowProps = { canEdit, onMark, pending };

  return (
    <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      {views.gbp && <ListSwitch active={active} onChange={setActive} />}
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">{LISTS[active].title}</h2>
          <span className="text-sm tabular-nums text-zinc-500">{view.doneCount} / {view.total} kész</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${percent}%` }} />
        </div>
      </div>
      {failed && <p role="alert" className="text-sm text-red-700 dark:text-red-300">A jelölés mentése nem sikerült.</p>}
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {view.done.map((row) => <Row key={row.key} row={row} isNext={false} {...rowProps} />)}
        {view.open.map((row) => <Row key={row.key} row={row} isNext={row.key === view.nextKey} {...rowProps} />)}
        {view.hidden.map((row) => <Row key={row.key} row={row} isNext={false} {...rowProps} />)}
      </ul>
      {view.more > 0 && <p className="text-sm text-zinc-500">És még {view.more} teendő a következő körökre.</p>}
      {active === "gbp" && (
        <p className="text-xs text-zinc-500">Általános lista, a profilról még nincs mért adat. Az üres pipa nem jelenti, hogy hiányzik. Az ügyfél ezt a fület egyelőre nem látja.</p>
      )}
    </div>
  );
}
