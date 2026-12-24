import { Suspense } from "react";

import { SaleList } from "@/features/sales/sale-list";

export default function Page() {
  return (
    <Suspense>
      <SaleList />
    </Suspense>
  );
}
