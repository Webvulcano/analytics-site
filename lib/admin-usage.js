import "server-only";
import { cacheLife } from "next/cache";
import { odata, query } from "@/lib/vercel-analytics";

// Admin usage per client site (superadmin card on "/"). Source: the admin's own Vercel Web
// Analytics (ADMIN_VERCEL_PROJECT_ID). Only clients are tracked (see app/(admin)/layout.jsx), and
// admin paths are `/<site-slug>/<menu>/...`, so each site is queried with a path-prefix filter
// (the API caps groups at 100, a single by-path query would overflow into "Others").
// Per site: by route → pageviews per menu; by deviceType → visitors (a visitor uses one device,
// so the sum is ~unique visitors; summing visitors across routes would double count).

export const USAGE_DAYS = 28;

export function adminProject() {
  const projectId = process.env.ADMIN_VERCEL_PROJECT_ID;
  return projectId ? { projectId, teamId: process.env.ADMIN_VERCEL_TEAM_ID || undefined } : null;
}

// → { [slug]: { visitors, pageviews, topMenu } }
export async function getAdminUsage(project, slugs) {
  "use cache";
  // 28 napos összesítő: óránkénti frissítés bőven elég (site-onként 2 Vercel-kérés, a cron keretéből fogy).
  cacheLife({ stale: 3600, revalidate: 3600, expire: 21600 });

  const until = new Date();
  const since = new Date(until.getTime() - USAGE_DAYS * 86400_000);
  const range = { since: since.toISOString(), until: until.toISOString(), limit: 100 };

  const entries = await Promise.all(
    slugs.map(async (slug) => {
      const filter = `requestPath eq ${odata(`/${slug}`)} or startswith(requestPath, ${odata(`/${slug}/`)})`;
      const [routes, devices] = await Promise.all([
        query("visits", project, { ...range, by: "route", filter }),
        query("visits", project, { ...range, by: "deviceType", filter }),
      ]);
      // route: "/[site]/seo/kulcsszavak" → menu "seo"; "/[site]" → "".
      const menus = {};
      for (const r of routes) {
        const menu = String(r.route ?? "").split("/").filter(Boolean)[1] ?? "";
        menus[menu] = (menus[menu] ?? 0) + (r.pageviews ?? 0);
      }
      const topMenu = Object.entries(menus).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      return [
        slug,
        {
          visitors: devices.reduce((n, r) => n + (r.visitors ?? 0), 0),
          pageviews: devices.reduce((n, r) => n + (r.pageviews ?? 0), 0),
          topMenu,
        },
      ];
    }),
  );
  return Object.fromEntries(entries);
}
