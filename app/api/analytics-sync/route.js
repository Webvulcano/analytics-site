import { runAnalyticsSync } from "@/lib/analytics/daily";
import { runKeywordSync } from "@/lib/seo/keyword-sync";

export const maxDuration = 300;

// Napi Vercel-forgalom mentése a DB-be (Vercel Cron, ld. vercel.json). Első futáskor 366 napot tölt vissza,
// utána a tegnapot és az utolsó 3 napot. Utána a Search Console-kulcsszólista napi mentése (a kettő független:
// az egyik hibája nem állítja meg a másikat). Titkot vár. Kézi futtatás egy site-ra: ?site=<slug>.
export async function GET(request) {
  const { CRON_SECRET: secret, SEO_WRITER_SECRET: writer } = process.env;
  if (!secret || !writer) {
    return Response.json({ ok: false, error: "CRON_SECRET / SEO_WRITER_SECRET nincs beállítva" }, { status: 500 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }
  const site = new URL(request.url).searchParams.get("site");
  let results = null;
  let keywords = null;
  try {
    results = await runAnalyticsSync(site);
  } catch (error) {
    console.error("Analitika-szinkron:", error);
  }
  try {
    keywords = await runKeywordSync(site);
  } catch (error) {
    console.error("Kulcsszó-mentés:", error);
  }
  if (!results && !keywords) return Response.json({ ok: false, error: "A futás nem sikerült" }, { status: 502 });
  const ok = Boolean(results?.every((r) => !r.error)) && Boolean(keywords?.every((r) => !r.error));
  return Response.json({ ok, results, keywords });
}
