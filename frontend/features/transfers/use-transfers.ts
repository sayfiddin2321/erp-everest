import { useQuery } from "@tanstack/react-query";

import { useCan } from "@/features/auth/auth-provider";
import { api } from "@/lib/api";
import type { TransferPlace, TransferStatus, TransferTodo } from "@/types/api";

export const transferStatuses: Record<TransferStatus, { label: string; tone: "neutral" | "success" | "danger" | "accent" }> = {
  draft: { label: "Qoralama", tone: "neutral" },
  pending: { label: "Tasdiqlash kutilmoqda", tone: "accent" },
  approved: { label: "Tasdiqlandi", tone: "success" },
  preparing: { label: "Tayyorlanmoqda", tone: "accent" },
  in_transit: { label: "Yo'lda", tone: "accent" },
  received: { label: "Qabul qilindi", tone: "success" },
  rejected: { label: "Rad etildi", tone: "danger" },
  cancelled: { label: "Bekor qilindi", tone: "neutral" },
};

export const todoLabels: Record<keyof TransferTodo, string> = {
  approve: "Tasdiqlash kerak",
  send: "Jo'natish kerak",
  receive: "Qabul qilish kerak",
  resolve: "Farqni hal qilish kerak",
};

/** Barcha faol omborlar: boshqa filialdan so'rash uchun faqat nomi ko'rinadi. */
export const useTransferPlaces = () =>
  useQuery({ queryKey: ["transfer-places"], queryFn: () => api<TransferPlace[]>("transfers/places/") });

export function useTransferTodo() {
  const requests = useCan("transfer.request");
  const approves = useCan("transfer.approve");
  return useQuery({
    queryKey: ["transfers", "todo"],
    queryFn: () => api<TransferTodo>("transfers/todo/"),
    enabled: requests || approves,
    refetchInterval: 60_000,
  });
}
