import type { MetadataRoute } from "next";

import { getCategories, getProducts, siteUrl } from "@/lib/store";
import type { StoreProduct } from "@/types/store";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products: StoreProduct[] = [];
  for (let page = 1, more = true; more; page++) {
    const part = await getProducts({ page, page_size: 200, ordering: "name" });
    products.push(...part.results);
    more = part.next !== null;
  }
  const paths = [
    ...["", "/katalog", "/aksiyalar", "/yetkazish", "/haqimizda", "/faq", "/aloqa", "/maxfiylik", "/shartlar"],
    ...(await getCategories()).map((category) => `/katalog/${category.slug}`),
    ...products.map((product) => `/mahsulot/${product.slug}`),
  ];
  return paths.map((path) => ({ url: `${siteUrl()}${path}` }));
}
