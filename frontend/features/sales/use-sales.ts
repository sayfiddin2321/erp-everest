import { useQuery } from "@tanstack/react-query";

import { useCan } from "@/features/auth/auth-provider";
import { api } from "@/lib/api";
import type { SaleStatus } from "@/types/api";

export const saleStatuses: Record<SaleStatus, { label: string; tone: "neutral" | "success" | "danger" | "accent" }> = {
  pending: { label: "Chegirma tasdig'i kutilmoqda", tone: "accent" },
  approved: { label: "Chegirma tasdiqlandi", tone: "accent" },
  completed: { label: "Sotildi", tone: "success" },
  rejected: { label: "Rad etildi", tone: "danger" },
  cancelled: { label: "Bekor qilindi", tone: "neutral" },
};

export const useSaleTodo = () =>
  useQuery({
    queryKey: ["sales", "todo"],
    queryFn: () => api<{ approve: number; complete: number }>("sales/todo/"),
    enabled: useCan("sale.create"),
    refetchInterval: 60_000,
  });
