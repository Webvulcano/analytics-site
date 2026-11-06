"use server";

import { revalidatePath } from "next/cache";
import { requireSite } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";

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
  revalidatePath(`/${site.slug}/seo`);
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
  revalidatePath(`/${site.slug}/seo`);
}

export async function deleteSeoMilestone(siteSlug, id) {
  const { site } = await requireSite(String(siteSlug));
  const supabase = await createClient();
  const { error } = await supabase.rpc("seo_delete_milestone", { p_id: String(id) });
  if (error) throw new Error("A mérföldkő törlése nem sikerült.");
  revalidatePath(`/${site.slug}/seo`);
}
