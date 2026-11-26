import { adminProject, getAdminUsage, USAGE_DAYS } from "@/lib/admin-usage";

// Superadmin-only card on "/": how much each client uses the admin (last 28 days).
const MENU_LABELS = {
  "": "Kezdőlap",
  szerkesztes: "Szerkesztés",
  analitika: "Analitika",
  seo: "Analitika (régi SEO)",
  blog: "Blog",
  portfolio: "Portfólió",
  ertekelesek: "Értékelések",
  csomagok: "Csomagok",
};

const nf = new Intl.NumberFormat("hu-HU");
const CARD = "mt-8 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900";

export default async function AdminUsage({ sites }) {
  const project = adminProject();
  if (!project) {
    return (
      <section className={`${CARD} p-4 text-sm text-zinc-500`}>
        <h2 className="font-semibold text-zinc-900 dark:text-zinc-100">Admin-használat ügyfelenként</h2>
        <p className="mt-1">Még nincs bekötve (ADMIN_VERCEL_PROJECT_ID hiányzik).</p>
      </section>
    );
  }

  let usage;
  try {
    usage = await getAdminUsage(project, sites.map((s) => s.slug));
  } catch (e) {
    return (
      <section className={`${CARD} p-4 text-sm text-zinc-500`}>
        <h2 className="font-semibold text-zinc-900 dark:text-zinc-100">Admin-használat ügyfelenként</h2>
        <p className="mt-1">Nem sikerült lekérni: {e.message}</p>
      </section>
    );
  }

  const rows = sites
    .map((s) => {
      const u = usage[s.slug];
      return { slug: s.slug, name: s.name, visitors: u?.visitors ?? 0, pageviews: u?.pageviews ?? 0, top: u?.topMenu ?? null };
    })
    .sort((a, b) => b.pageviews - a.pageviews || a.name.localeCompare(b.name, "hu"));

  return (
    <section className={CARD}>
      <div className="px-4 pt-4">
        <h2 className="font-semibold">Admin-használat ügyfelenként</h2>
        <p className="mt-0.5 text-sm text-zinc-500">Ügyfelek látogatásai az adminban, utolsó {USAGE_DAYS} nap (te nem számítasz bele)</p>
      </div>
      <table className="mt-3 w-full text-sm">
        <thead className="text-left text-xs text-zinc-500">
          <tr>
            <th className="px-4 py-2 font-medium">Weboldal</th>
            <th className="px-4 py-2 font-medium">Leginkább</th>
            <th className="px-4 py-2 text-right font-medium">Látogató</th>
            <th className="px-4 py-2 text-right font-medium">Megtekintés</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {rows.map((r) => (
            <tr key={r.slug} className={r.pageviews ? "" : "text-zinc-400"}>
              <td className="px-4 py-2">{r.name}</td>
              <td className="px-4 py-2">{r.top == null ? "–" : (MENU_LABELS[r.top] ?? r.top)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{nf.format(r.visitors)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{nf.format(r.pageviews)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
