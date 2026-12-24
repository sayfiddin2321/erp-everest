import { useQuery } from "@tanstack/react-query";

import { useCan } from "@/features/auth/auth-provider";
import { api } from "@/lib/api";
import type { ReportIndex } from "@/types/api";

export function useReportIndex() {
  return useQuery({ queryKey: ["reports", "index"], queryFn: () => api<ReportIndex>("reports/"), enabled: useCan("report.view"), staleTime: 300_000 });
}
