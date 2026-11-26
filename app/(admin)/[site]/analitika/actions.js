"use server";

import { revalidatePath } from "next/cache";
import { requireSite } from "@/lib/dal";
import { collectSuggestions } from "@/lib/seo/dataforseo";
import { cleanKeywords, parseSeeds, pickSuggestions } from "@/lib/seo/suggest";
import { createClient } from "@/lib/supabase/server";
import { ctaButtonsOf } from "@/lib/seo/cta";
import { getCtaPages } from "@/lib/vercel-analytics";

// Jogosultság a DB-ben: csak superadmin. A hibát visszaadjuk, mert élesben a Next elrejti a dobott üzenetet.
export async function saveSeoKeywords(siteSlug, list) {
  const { site } = await requireSite(String(siteSlug));
  const keywords = cleanKeywords(list);
  if (!keywords) return { error: "Érvénytelen kulcsszólista." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("seo_set_keywords", { p_site: site.id, p_keywords: keywords });
  if (error) {
    console.error("SEO kulcsszavak:", error);
    return { error: "A mentés nem sikerült." };
  }
  revalidatePath(`/${site.slug}/analitika/kulcsszavak`);
  return { keywords };
}

// Fizetős hívás, ezért a jogosultságot előtte, az alkalmazásban is ellenőrizzük.
export async function requestSeoSuggestions(siteSlug, seedText) {
  const { site } = await requireSite(String(siteSlug));
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("seo_is_superadmin");
  if (isAdmin !== true) return { error: "Nincs jogosultságod." };
  const { data: settings, error: settingsError } = await supabase.rpc("seo_keyword_settings", { p_site: site.id });
  if (settingsError || !settings) return { error: "A SEO-beállítás nem érhető el." };

  const seeds = parseSeeds(seedText);
  if (!seeds.length && !site.site_url) return { error: "Írj be legalább egy szót, ennél az ügyfélnél nincs weboldalcím." };

  let result;
  try {
    result = await collectSuggestions({ seeds, siteUrl: site.site_url });
  } catch (error) {
    console.error("SEO javaslat:", error);
    return { error: error.message };
  }

  const suggestions = {
    created_at: new Date().toISOString(),
    source: seeds.length ? "seeds" : "site",
    seeds,
    items: pickSuggestions(result.rows, { existing: settings.keywords, brandTerms: settings.brand_terms }),
    cost: result.cost,
  };
  // A hívást már kifizettük: mentési hibánál is megkapod az eredményt, csak újratöltés után nem lesz meg.
  const { error: saveError } = await supabase.rpc("seo_save_keyword_suggestions", {
    p_site: site.id,
    p_source: suggestions.source,
    p_seeds: seeds,
    p_items: suggestions.items,
    p_cost: suggestions.cost,
  });
  if (saveError) console.error("SEO javaslat mentése:", saveError);
  revalidatePath(`/${site.slug}/analitika/kulcsszavak`);
  return { suggestions, unsaved: Boolean(saveError) };
}

// Server Actions are public endpoints: a jogosultságot a seo_publish_report ellenőrzi a DB-ben (csak superadmin).
export async function publishSeoReport(siteSlug, reportId) {
  const { site } = await requireSite(String(siteSlug));
  const supabase = await createClient();
  const { error } = await supabase.rpc("seo_publish_report", { p_id: String(reportId) });
  if (error) throw new Error("A riport közzététele nem sikerült.");
  revalidatePath(`/${site.slug}`, "layout");
}

// Jogosultság a DB-ben: csak superadmin. override: "done", "hidden" vagy null (jelölés törlése).
export async function setSeoTaskOverride(siteSlug, key, override) {
  const { site } = await requireSite(String(siteSlug));
  if (override !== null && override !== "done" && override !== "hidden") throw new Error("Érvénytelen jelölés.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("seo_set_task_override", { p_site: site.id, p_key: String(key), p_override: override });
  if (error) throw new Error("A jelölés mentése nem sikerült.");
  revalidatePath(`/${site.slug}/analitika`);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Jogosultság a DB-ben: mindkét RPC csak superadminnak fut le.
export async function addSeoMilestone(siteSlug, formData) {
  const { site } = await requireSite(String(siteSlug));
  const date = String(formData.get("date") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!DATE.test(date) || !title || title.length > 120) throw new Error("Érvénytelen mérföldkő.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("seo_add_milestone", { p_site: site.id, p_date: date, p_title: title });
  if (error) throw new Error("A mérföldkő mentése nem sikerült.");
  revalidatePath(`/${site.slug}/analitika`);
}

export async function deleteSeoMilestone(siteSlug, id) {
  const { site } = await requireSite(String(siteSlug));
  const supabase = await createClient();
  const { error } = await supabase.rpc("seo_delete_milestone", { p_id: String(id) });
  if (error) throw new Error("A mérföldkő törlése nem sikerült.");
  revalidatePath(`/${site.slug}/analitika`);
}

// CTA-lista: a kiválasztott gombsor nyomásai aloldalanként. A gomb (esemény + helyek) a site manifestjéből jön,
// a kliens csak a kulcsát és az időszakot küldi; az időszak a tölcsér lezárt Vercel-ablaka (max. 366 nap).
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export async function getCtaPagesAction(siteSlug, key, start, end, view = "total") {
  const { site } = await requireSite(String(siteSlug));
  if (!site.vercel_project_id) return { error: "Nincs mérés ehhez az oldalhoz." };
  const button = ctaButtonsOf(site).find((b) => b.key === key);
  if (!button) return { error: "Ismeretlen gomb." };
  const days = (Date.parse(end) - Date.parse(start)) / 86400000;
  if (!DAY_RE.test(start) || !DAY_RE.test(end) || !(days >= 0 && days <= 366)) return { error: "Érvénytelen időszak." };
  try {
    const project = { projectId: site.vercel_project_id, teamId: site.vercel_team_id };
    return { pages: await getCtaPages(project, button, start, end, view === "google") };
  } catch (error) {
    console.error("SEO gombok aloldalanként:", error);
    return { error: "Az aloldalankénti bontás most nem érhető el." };
  }
}
