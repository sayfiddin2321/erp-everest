"use client";

import { useCallback, useEffect, useState } from "react";

import { DataState } from "@/components/ui";
import { OrderResult, Tracking } from "@/features/store/tracking";
import { api } from "@/lib/api";
import { useTelegram } from "@/lib/telegram";
import type { TrackedOrder } from "@/types/store";

/** Telegram'da buyurtmalar o'zi chiqadi, saytda raqam va telefon so'raladi. */
export function OrderStatusPage() {
  const inTelegram = useTelegram() !== null;
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-6 text-3xl font-bold sm:text-4xl">{inTelegram ? "Buyurtmalarim" : "Buyurtma holati"}</h1>
      {inTelegram ? <MyOrders /> : <Tracking />}
    </div>
  );
}

function MyOrders() {
  const [orders, setOrders] = useState<TrackedOrder[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const load = useCallback(() => {
    setError(null);
    api<TrackedOrder[]>("store/telegram/orders/").then(setOrders, setError);
  }, []);
  useEffect(load, [load]);
  return (
    <DataState query={{ isPending: !orders && !error, error, refetch: load }} empty={orders?.length === 0 && "Telegram orqali hali buyurtma bermagansiz."}>
      <div className="space-y-6">{orders?.map((order) => <OrderResult key={order.number} order={order} />)}</div>
    </DataState>
  );
}
