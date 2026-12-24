import { Suspense } from "react";

import { TransferList } from "@/features/transfers/transfer-list";

export default function Page() {
  return (
    <Suspense>
      <TransferList />
    </Suspense>
  );
}
