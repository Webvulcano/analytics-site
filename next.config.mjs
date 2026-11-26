/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The admin frames the client sites, but is never framed itself → frame-ancestors 'none'
  // (clickjacking). Cross-origin requests only get our origin as referrer (e.g. preview links).
  // A régi SEO menü az Analitika lett (2026-11-26): a régi linkek ide mutatnak.
  async redirects() {
    return [{ source: "/:site/seo/:path*", destination: "/:site/analitika/:path*", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
