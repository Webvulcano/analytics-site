import { Suspense } from "react";
import { isSuperadmin } from "@/lib/dal";
import AdminAnalytics from "@/components/admin/AdminAnalytics";

// Admin-usage tracking (Vercel Web Analytics). Lehel (superadmin) is not tracked, so the numbers
// show client usage only. Login, invite (token in URL) and auth routes are outside this group.
export default function AdminGroupLayout({ children }) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <ClientTracking />
      </Suspense>
    </>
  );
}

async function ClientTracking() {
  // Only when we know it's a client (unknown role, e.g. RPC error → no tracking).
  return (await isSuperadmin()) === false ? <AdminAnalytics /> : null;
}
