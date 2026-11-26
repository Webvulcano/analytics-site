import { RANGES } from "@/lib/vercel-analytics";
import { ConversionList, DailyChart, ListCard, StatCard } from "@/components/analytics/Dashboard";

// Az Analitika oldal tartalma (kártyák, grafikon, konverziók, listák) — a valódi oldal és a /demo/analitika közös nézete.

const DEVICES = { desktop: "Számítógép", mobile: "Mobil", tablet: "Tablet" };
const countryName = new Intl.DisplayNames(["hu"], { type: "region" });

function safeCountry(code) {
  try {
    return code ? countryName.of(code) : "Ismeretlen";
  } catch {
    return code;
  }
}

// Oldalak, források, országok, eszközök. A SEO-oldal is ezt használja, a tölcsér 30 napos ablakára.
// collapsed: soronként ennyi látszik alapból (a SEO-oldalon 3), a többi lenyitható.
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

export default function AnalyticsView({ data, rangeKey, footer }) {
  const { totals } = data;
  const rate = totals.visitors ? `${Math.round((totals.converters / totals.visitors) * 100)}%` : "–";
  const goalNames = data.conversions.filter((c) => c.goal).map((c) => c.name).join(", ");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Oldalmegtekintés" value={totals.pageviews} info="Minden egyes oldalbetöltés. Ha valaki 3 oldalt megnéz, az 3 megtekintés." />
        <StatCard label="Látogató" value={totals.visitors} info="Hány különböző ember járt az oldalon. Süti nélkül, naponta újraszámolva: aki több napon is visszajön, vagy telefonról és gépről is megnézi, többször számít." />
        <StatCard
          label="Konverzió"
          value={totals.converters}
          info={`Hány különböző látogató lépett kapcsolatba legalább egyszer: ${goalNames || "—"}. Aki többször kattint, egynek számít. Kattintások összesen: ${totals.conversionClicks}.`}
        />
        <StatCard
          label="Konverziós arány"
          value={rate}
          info="Konvertáló látogatók ÷ összes látogató. Megmutatja, a látogatók hány százaléka foglalt, telefonált vagy írt."
        />
      </div>

      <DailyChart days={data.daily} rangeLabel={RANGES[rangeKey].label} />

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Konverziók</h2>
          <p className="text-sm text-zinc-500">
            Kattintások eseményenként — kattints egy sorra: melyik oldalon, melyik szekcióban, melyik gombra kattintottak.
            {totals.interest > 0 && <> Az „érdeklődés” jelűek nem konverziók (pl. útvonal, vélemények): {totals.interest} kattintás.</>}
          </p>
        </div>
        <ConversionList events={data.conversions} />
      </section>

      <BreakdownCards data={data} />

      <p className="text-xs text-zinc-500">
        {footer ?? "Forrás: Vercel Web Analytics (csak az éles oldal). Napok UTC szerint; az adatok kb. 15 percenként frissülnek."}
      </p>
    </div>
  );
}
