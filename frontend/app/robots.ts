import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { siteUrl } from "@/lib/store";

export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/erp", "/api/", "/savat", "/buyurtma"] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
