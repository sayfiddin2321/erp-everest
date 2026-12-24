import { Suspense } from "react";

import { OrderList } from "@/features/orders/order-list";

export default function Page() {
  return (
    <Suspense>
      <OrderList />
    </Suspense>
  );
}
