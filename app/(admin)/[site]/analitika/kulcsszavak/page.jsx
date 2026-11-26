import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSite } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { KeywordManager } from "./KeywordManager";

export const metadata = { title: "SEO kulcsszavak" };

export default async function SeoKeywordsPage({ params }) {
  const { site: slug } = await params;
  const { site } = await requireSite(slug);
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("seo_is_superadmin");
  if (isAdmin !== true) notFound();
  const { data: settings, error } = await supabase.rpc("seo_keyword_settings", { p_site: site.id });
  if (error) console.error("SEO kulcsszó-beállítás:", error);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <div>
        <Link href={`/${site.slug}/analitika`} className="text-sm text-zinc-500 underline hover:text-zinc-900 dark:hover:text-zinc-100">
          Vissza az Analitikához
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">SEO kulcsszavak</h1>
        <p className="mt-1 text-sm text-zinc-500">Ezeket méri a rendszer, és ezekből készülnek a teendők. Az ügyfél ezt az oldalt nem látja.</p>
      </div>
      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          A beállítás most nem érhető el. Próbáld újra pár perc múlva.
        </p>
      ) : !settings ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-white p-6 text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900">
          Ennél az ügyfélnél még nincs SEO-beállítás. A Search Console-tulajdont és a helyszínt egyelőre SQL-lel kell felvenni.
        </p>
      ) : (
        <KeywordManager slug={site.slug} siteUrl={site.site_url} settings={settings} />
      )}
    </div>
  );
}
