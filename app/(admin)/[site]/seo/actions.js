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
