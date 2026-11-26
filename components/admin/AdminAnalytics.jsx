"use client";

import { Analytics } from "@vercel/analytics/next";

// Vercel Web Analytics for the admin itself (do clients use it, and which site).
// Rendered only for client users (superadmin excluded server-side). Only the path goes out
// (`/<site-slug>/<menu>`): query string and hash are stripped, no email/name is ever sent.
function stripQuery(event) {
  const url = new URL(event.url);
  url.search = "";
  url.hash = "";
  return { ...event, url: url.toString() };
}

export default function AdminAnalytics() {
  return <Analytics beforeSend={stripQuery} />;
}
