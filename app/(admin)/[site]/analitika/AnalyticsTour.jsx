"use client";

import { useEffect } from "react";
import "driver.js/dist/driver.css";

// Bemutató az Analitika oldalhoz: első látogatáskor magától indul, utána a „?” gombbal.
// Hogy látta-e, csak ebben a böngészőben jegyezzük meg (localStorage).
const SEEN_KEY = "analitika-tour-seen-v1";
const HINT = "Mi mit jelent az oldalon? Kattints!";

// Csak azok a lépések jönnek, amelyek elemei az oldalon vannak (pl. kulcsszavak, mérföldkövek nem mindenhol).
const STEPS = [
  {
    tour: "view",
    title: "Google vagy minden forrás",
    text: "Itt váltasz: csak a Google-ből érkezőket nézed, vagy az összes látogatót (közösségi média, közvetlen beírás is). Az egész oldal ehhez igazodik.",
  },
  {
    tour: "range",
    title: "Időszak",
    text: "Válaszd ki, mekkora időszakot nézel. A tölcsér, a grafikon és a listák is erre az időszakra mutatnak.",
  },
  {
    tour: "funnel",
    title: "A megjelenéstől a gombnyomásig",
    text: "A lényeg egy képen: hányszor jelentél meg a Google-ben, ebből hányan jöttek át a weboldalra, és közülük hányan nyomtak meg egy gombot (hívás, e-mail, ajánlatkérés).",
  },
  {
    tour: "trend",
    title: "Hogyan alakul",
    text: "Ugyanez időben. Vidd az egeret (vagy koppints) egy pontra, és megmutatja az adott napot vagy hetet.",
  },
  {
    tour: "cta",
    title: "Melyik gomb hoz megkeresést?",
    text: "A weboldal gombjai és hogy hányszor nyomták meg őket. Kattints egy gombra a listában: az előnézet megmutatja, hol van az oldaladon.",
  },
  {
    tour: "keywords",
    title: "Kulcsszavak",
    text: "Ezekre a keresésekre jelent meg a weboldalad a Google-ben.",
  },
  {
    tour: "monthly-positions",
    title: "Helyezés havonta",
    text: "Kulcsszavanként látod, hányadik helyen jelent meg átlagosan a weboldalad a Google-ben az egyes hónapokban. Google nézetben a sima találatok, Összesítettben a térképes (Cégprofil) találattal együtt. A grafikonra mutatva az oldal is látszik.",
  },
  {
    tour: "visitors",
    title: "Látogatók",
    text: "Honnan jönnek a látogatók, melyik oldalakat nézik, milyen eszközről és országból.",
  },
  {
    tour: "milestones",
    title: "Előtte és utána",
    text: "Egy-egy munka (pl. SEO-javítás, új oldal) indulása óta mennyit változtak a számok.",
  },
  {
    tour: "help",
    title: "Bármikor újranézheted",
    text: "Ha valami nem világos, erre a gombra kattintva újra elindul ez a bemutató.",
  },
];

async function startTour() {
  const { driver } = await import("driver.js");
  const steps = STEPS.filter((step) => document.querySelector(`[data-tour="${step.tour}"]`)).map((step) => ({
    element: `[data-tour="${step.tour}"]`,
    popover: { title: step.title, description: step.text },
  }));
  if (!steps.length) return;
  window.scrollTo({ top: 0 });
  const tour = driver({
    steps,
    showProgress: true,
    progressText: "{{current}} / {{total}}",
    nextBtnText: "Tovább",
    prevBtnText: "Vissza",
    doneBtnText: "Kész",
    stagePadding: 8,
    stageRadius: 12,
    onDestroyed: () => {
      try {
        localStorage.setItem(SEEN_KEY, "1");
      } catch {}
    },
  });
  tour.drive();
}

export default function AnalyticsTour() {
  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(SEEN_KEY) === "1";
    } catch {}
    if (seen) return;
    // Várunk, hogy a lassabb blokkok (grafikon, gombok) is a helyükre kerüljenek.
    const timer = setTimeout(startTour, 1200);
    return () => clearTimeout(timer);
  }, []);

  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        data-tour="help"
        onClick={startTour}
        aria-label={HINT}
        className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-300 text-sm font-semibold text-zinc-600 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
      >
        ?
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute top-1/2 left-full z-40 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 dark:bg-white dark:text-zinc-900"
      >
        {HINT}
      </span>
    </span>
  );
}
