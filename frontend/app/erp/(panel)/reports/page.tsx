import { Suspense } from "react";

import { ReportPage } from "@/features/reports/report-page";

export default function Page() {
  return (
    <Suspense>
      <ReportPage />
    </Suspense>
  );
}
