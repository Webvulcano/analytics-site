import "server-only";
import { isDemoId } from "@/lib/demo/seo-demo";
import { rpc } from "@/lib/seo/rpc";

// Lezárt időszak (a vége tegnap vagy korábbi) kész Vercel-eredménye a DB-ben (analytics_snapshots):
// első kéréskor élőben számol és elment, utána innen olvas. A DB hibája nem állítja meg az oldalt.
// Csak siteId-vel; a demo és a siteId nélküli hívó (havi riport) mindig élőben számol.
// valid (opcionális): a tárolt adat még a mostani formátumú-e; ha nem, újraszámol és felülírja.
export async function closedSnapshot(project, kind, start, end, compute, valid = () => true) {
  const today = new Date().toISOString().slice(0, 10);
  if (!project.siteId || isDemoId(project.projectId) || end >= today) return compute();
  const key = { p_site: project.siteId, p_kind: kind, p_start: start, p_end: end };
  try {
    const stored = await rpc("analytics_snapshot_get", key);
    if (stored && valid(stored)) return stored;
  } catch (error) {
    console.error("Analitika-pillanatkép (olvasás):", error);
  }
  const data = await compute();
  try {
    await rpc("analytics_snapshot_save", { ...key, p_data: data });
  } catch (error) {
    console.error("Analitika-pillanatkép (mentés):", error);
  }
  return data;
}

// Megvan-e már érvényes pillanatkép (a cron pótló futása ezzel hagyja ki a kész munkát). DB-hibánál false.
// valid: a tárolt adat még a mostani formátumú-e (a régit a cron újraszámolja).
export async function hasSnapshot(project, kind, start, end, valid = Boolean) {
  try {
    return valid(await rpc("analytics_snapshot_get", { p_site: project.siteId, p_kind: kind, p_start: start, p_end: end }));
  } catch {
    return false;
  }
}
