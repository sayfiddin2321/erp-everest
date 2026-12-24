import type { Metadata } from "next";

import { DesignSystem } from "@/features/design/design-system";
import { getProducts } from "@/lib/store";

export const metadata: Metadata = { title: "Dizayn tizimi", robots: { index: false, follow: false } };

export default async function Page() {
  const [sale, popular] = await Promise.all([getProducts({ on_sale: "true", page_size: 1 }), getProducts({ ordering: "popular", page_size: 2 })]);
  const products = [...sale.results, ...popular.results.filter(({ id }) => id !== sale.results[0]?.id)].slice(0, 2);
  return <DesignSystem products={products} />;
}
