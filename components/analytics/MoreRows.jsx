"use client";

import { useState } from "react";

// A lista rejtett sorai (children: <li> elemek) egy „Továbbiak” gomb mögött. A SEO-oldal Látogatók-listái használják.
export function MoreRows({ count, children }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open && <ul className="mt-1 space-y-1">{children}</ul>}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="mt-2 cursor-pointer rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-zinc-500 dark:border-zinc-700 dark:hover:bg-zinc-800"
      >
        {open ? "Kevesebb" : `Továbbiak (${count})`}
      </button>
    </>
  );
}
