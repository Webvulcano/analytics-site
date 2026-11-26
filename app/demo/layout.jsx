import { notFound } from "next/navigation";
import Sidebar from "@/components/admin/Sidebar";

export const metadata = { title: "Demó" };

// Bemutató-környezet kamu adattal: élesben (production build) nem létezik.
export default function DemoLayout({ children }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <Sidebar
        site={{ slug: "demo", name: "Minta Fogászat", siteUrl: "https://example.com", onlyAnalytics: true }}
        sites={[]}
        user={{ email: "demo@webvulcano.hu" }}
      />
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
