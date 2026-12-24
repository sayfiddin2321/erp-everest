import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { query } from "@/lib/api";
import type { Page } from "@/types/api";
import type { Facets, StoreCategory, StoreInfo, StoreProduct, StoreProductDetail } from "@/types/store";

/** Do'kon ma'lumoti serverda olinadi, shuning uchun qidiruv tizimlari tayyor sahifani ko'radi. */
const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8010";

/** Saytning tashqi manzili: sitemap va Open Graph havolalari uchun. Build'da emas, ishga tushganda o'qiladi. */
export const siteUrl = () => process.env.SITE_URL ?? "http://localhost:3000";

const get = cache(async (path: string): Promise<unknown> => {
  await connection(); // build paytida API'ga murojaat qilinmasin
  const response = await fetch(`${backend}/api/v1/store/${path}`, {
    headers: { "X-Forwarded-Proto": "https" },
    next: { revalidate: 30 },
  });
  if (response.status === 404 || response.status === 400) notFound();
  if (!response.ok) throw new Error(`Do'kon API'si: ${response.status}`);
  return response.json();
});

export const getInfo = () => get("info/") as Promise<StoreInfo>;
export const getCategories = () => get("categories/") as Promise<StoreCategory[]>;
export const getProducts = (params: Record<string, string | number | undefined>) =>
  get(`products/?${query(params)}`) as Promise<Page<StoreProduct>>;
export const getFacets = (params: Record<string, string | number | undefined>) =>
  get(`facets/?${query(params)}`) as Promise<Facets>;

/** "12-ofis-stoli" manzilidan 12. Nom qismi faqat o'qish uchun. */
export function slugId(slug: string): number {
  const id = Number(/^\d{1,15}(?=-|$)/.exec(slug)?.[0]);
  return id || notFound();
}

export const getProduct = (slug: string) => get(`products/${slugId(slug)}/`) as Promise<StoreProductDetail>;
