import { useQuery } from "@tanstack/react-query";

import { useCan } from "@/features/auth/auth-provider";
import { api } from "@/lib/api";
import type { OrderStatus } from "@/types/api";

/** Keyingi bosqichga o'tkazadigan tugma nomi. */
export const stepLabels: Partial<Record<OrderStatus, string>> = {
  confirmed: "Tasdiqlash",
  processing: "Tayyorlashni boshlash",
  ready: "Tayyor bo'ldi",
  delivering: "Yetkazishga berildi",
  delivered: "Mijozga topshirildi",
  completed: "To'lovni qabul qilish",
};

export const sourceLabels = { site: "Sayt", telegram: "Telegram" };
export const deliveryLabels = { courier: "Yetkazib berish", pickup: "Do'kondan olib ketish" };

export const useOrderTodo = () =>
  useQuery({
    queryKey: ["orders", "todo"],
    queryFn: () => api<{ new: number }>("orders/todo/"),
    enabled: useCan("order.view", "order.manage"),
    refetchInterval: 60_000,
  });
