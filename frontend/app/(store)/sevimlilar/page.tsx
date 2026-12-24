import type { Metadata } from "next";

import { FavoritesPage } from "@/features/store/favorites-page";
import { Crumbs } from "@/features/store/parts";

export const metadata: Metadata = { title: "Sevimlilar", robots: { index: false } };

export default function Page() {
  return (
    <>
      <Crumbs items={[{ name: "Sevimlilar", href: "/sevimlilar" }]} />
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight sm:text-4xl">Sevimlilar</h1>
      <FavoritesPage />
    </>
  );
}
