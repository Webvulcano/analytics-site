import { reportPeriod } from "@/lib/seo/period";
import { runSeoCron } from "@/lib/seo/run";

export const maxDuration = 300;

// Havi SEO-riport (Vercel Cron, ld. vercel.json). Ez a végpont ír az adatbázisba és fizetős API-t
// hív, ezért minden környezetben titkot vár. Kézi futtatás: ?site=<slug>&period=YYYY-MM.
export async function GET(request) {
  const { CRON_SECRET: secret, SEO_WRITER_SECRET: writer } = process.env;
  if (!secret || !writer) {
    return Response.json({ ok: false, error: "CRON_SECRET / SEO_WRITER_SECRET nincs beállítva" }, { status: 500 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const period = reportPeriod(searchParams.get("period"));
  if (!period) return Response.json({ ok: false, error: "Érvénytelen időszak" }, { status: 400 });

  try {
    const results = await runSeoCron(period, searchParams.get("site"));
    return Response.json({ ok: results.every((r) => r.status !== "failed"), period, results });
  } catch (error) {
    console.error("SEO cron:", error);
    return Response.json({ ok: false, error: "A futás nem sikerült" }, { status: 502 });
  }
}
