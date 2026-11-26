import { MoreRows } from "./MoreRows";

// Látogatók-listák az Analitika oldalon (oldalak, források, országok, eszközök), a tölcsér ablakára.
// Server component; a „Továbbiak” lenyitás a MoreRows kliens-komponens.

const nf = new Intl.NumberFormat("hu-HU");
const fmt = (v) => (typeof v === "number" ? nf.format(Math.round(v)) : v);
const CARD = "rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const DEVICES = { desktop: "Számítógép", mobile: "Mobil", tablet: "Tablet" };
const countryName = new Intl.DisplayNames(["hu"], { type: "region" });

function safeCountry(code) {
  try {
    return code ? countryName.of(code) : "Ismeretlen";
  } catch {
    return code;
  }
}

// "Others" = the groups beyond the API limit → always last, in Hungarian.
function withOthersLast(items) {
  const others = items.filter((i) => i.label === "Others").map((i) => ({ ...i, label: "Egyéb" }));
  return [...items.filter((i) => i.label !== "Others"), ...others];
}

// collapsed: ennyi sor látszik alapból, a többi a „Továbbiak” gomb mögött (null: mind látszik).
function ListCard({ title, items, collapsed = null }) {
  const rows = withOthersLast(items);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const row = (r, i) => (
    <li key={i} className="relative flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm">
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 rounded-md bg-zinc-100 dark:bg-zinc-800"
        style={{ width: `${(r.value / max) * 100}%` }}
      />
      <span className="relative min-w-0 truncate" title={r.label}>{r.label}</span>
      <span className="relative shrink-0 tabular-nums text-zinc-600 dark:text-zinc-300">{fmt(r.value)}</span>
    </li>
  );
  const cut = collapsed && rows.length > collapsed ? collapsed : rows.length;
  return (
    <div className={CARD}>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-xs text-zinc-500">megtekintés</span>
      </div>
      {rows.length ? (
        <>
          <ul className="space-y-1">{rows.slice(0, cut).map(row)}</ul>
          {cut < rows.length && <MoreRows count={rows.length - cut}>{rows.slice(cut).map((r, i) => row(r, cut + i))}</MoreRows>}
        </>
      ) : (
        <p className="py-4 text-center text-sm text-zinc-500">Nincs adat ebben az időszakban.</p>
      )}
    </div>
  );
}

export function BreakdownCards({ data, collapsed = null }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <ListCard title="Legnézettebb oldalak" items={data.pages} collapsed={collapsed} />
      <ListCard title="Honnan jöttek" items={data.referrers.map((r) => ({ ...r, label: r.label || "Közvetlen / ismeretlen" }))} collapsed={collapsed} />
      <ListCard title="Országok" items={data.countries.map((r) => ({ ...r, label: r.label === "Others" ? r.label : safeCountry(r.label) }))} collapsed={collapsed} />
      <ListCard title="Eszközök" items={data.devices.map((r) => ({ ...r, label: DEVICES[r.label] ?? r.label }))} collapsed={collapsed} />
    </div>
  );
}
