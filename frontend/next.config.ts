import type { NextConfig } from "next";

// Productionda /api ni Nginx yo'naltiradi. Bu qoida faqat lokal ishlash uchun.
const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8010";

const config: NextConfig = {
  output: "standalone",
  skipTrailingSlashRedirect: true,
  poweredByHeader: false,
  devIndicators: false,
  turbopack: { root: import.meta.dirname },
  async headers() {
    // Sahifani faqat Telegram'ning veb-versiyasi o'z ichida ocha oladi, begona sayt emas.
    return [{ source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self' https://*.telegram.org" }] }];
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*/` },
      { source: "/admin/:path*", destination: `${backend}/admin/:path*/` },
      { source: "/admin", destination: `${backend}/admin/` },
      { source: "/static/:path*", destination: `${backend}/static/:path*` },
      { source: "/media/:path*", destination: `${backend}/media/:path*` },
    ];
  },
};

export default config;
