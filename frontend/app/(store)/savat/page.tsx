import type { Metadata } from "next";

import { CartPage } from "@/features/store/cart-page";
import { Crumbs } from "@/features/store/parts";

export const metadata: Metadata = { title: "Savatcha", robots: { index: false } };

export default function Page() {
  return (
    <>
      <Crumbs items={[{ name: "Savatcha", href: "/savat" }]} />
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight sm:text-4xl">Savatcha</h1>
      <CartPage />
    </>
  );
}
