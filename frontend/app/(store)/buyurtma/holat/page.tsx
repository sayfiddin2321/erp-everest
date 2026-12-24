import type { Metadata } from "next";

import { OrderStatusPage } from "@/features/telegram/my-orders";

export const metadata: Metadata = { title: "Buyurtma holati", robots: { index: false } };

export default function Page() {
  return <OrderStatusPage />;
}
