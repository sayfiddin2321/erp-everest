import type { Metadata } from "next";

import { Checkout } from "@/features/store/checkout";
import { getInfo } from "@/lib/store";

export const metadata: Metadata = { title: "Buyurtma berish", robots: { index: false } };

export default async function Page() {
  const { branches, payment_options } = await getInfo();
  return <Checkout info={{ branches, payment_options }} />;
}
