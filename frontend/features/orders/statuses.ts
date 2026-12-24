import type { OrderStatus } from "@/types/api";

export const orderStatuses: Record<OrderStatus, { label: string; tone: "neutral" | "success" | "danger" | "accent" }> = {
  new: { label: "Yangi", tone: "accent" },
  confirmed: { label: "Tasdiqlandi", tone: "success" },
  processing: { label: "Tayyorlanmoqda", tone: "accent" },
  ready: { label: "Tayyor", tone: "success" },
  delivering: { label: "Yetkazilmoqda", tone: "accent" },
  delivered: { label: "Topshirildi", tone: "success" },
  completed: { label: "Yakunlandi", tone: "success" },
  cancelled: { label: "Bekor qilindi", tone: "neutral" },
  returned: { label: "Qaytarildi", tone: "danger" },
};
