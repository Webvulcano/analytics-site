// A SEO-modul három színe (Lehel döntése, 2026-11-18): minden SEO-elem innen veszi, ne írj új árnyalatot.
//   megjelenés = teal, látogató (és GSC-kattintás) = narancs, gombnyomás = zöld.
//   Mérföldkő-jelölés (grafikonon): lila (violet-600), hogy ne keveredjen a narancs látogatóval.
// A Tailwind-osztályok szó szerint itt vannak, hogy a Tailwind megtalálja őket.

export const SEO_HEX = {
  impressions: "#2bb3c0",
  visitors: "#f97316", // orange-500
  clicks: "#16a34a", // green-600
};

// A vízszintes (500 feletti) tölcsér pasztell sávjai: ugyanaz a három árnyalat, világosabban.
export const SEO_PASTEL = ["#5fb6bd", "#ee9d5c", "#74bd80"];

export const SEO_COLORS = {
  impressions: { text: "text-[#2bb3c0]", bg: "bg-[#2bb3c0]", borderTop: "border-t-[#2bb3c0]" },
  visitors: { text: "text-orange-500", bg: "bg-orange-500", borderTop: "border-t-orange-500" },
  clicks: {
    text: "text-green-600 dark:text-green-400",
    bg: "bg-green-600 dark:bg-green-400",
    borderTop: "border-t-green-600 dark:border-t-green-400",
    // Kiválasztott elem (CTA-lista): halvány zöld háttér, zöld keret.
    selected: "border-green-600 bg-green-50 dark:border-green-400 dark:bg-green-950/40",
  },
};
