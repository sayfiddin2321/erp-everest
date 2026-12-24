import type { DocumentStatus, MovementKind } from "@/types/api";

export type DocumentKind = "purchases" | "writeoffs" | "counts";

export const documentKinds: Record<DocumentKind, { api: string; title: string; create: string }> = {
  purchases: { api: "purchases", title: "Kirim", create: "Yangi kirim" },
  writeoffs: { api: "writeoffs", title: "Chiqim", create: "Yangi chiqim" },
  counts: { api: "stock-counts", title: "Inventarizatsiya", create: "Sanashni boshlash" },
};

/** Harakat turi: nomi va hujjati ochiladigan bo'lim. */
export const movementKinds: Record<MovementKind, { title: string; path: string }> = {
  receipt: { title: "Kirim", path: "purchases" },
  writeoff: { title: "Chiqim", path: "writeoffs" },
  count: { title: "Inventarizatsiya", path: "counts" },
  transfer_out: { title: "Ko'chirish: chiqdi", path: "transfers" },
  transfer_in: { title: "Ko'chirish: kirdi", path: "transfers" },
  sale: { title: "Sotuv", path: "sales" },
  sale_return: { title: "Xaridordan qaytdi", path: "sales" },
};

export const statuses: Record<DocumentStatus, { label: string; tone: "neutral" | "success" | "danger" | "accent" }> = {
  draft: { label: "Qoralama", tone: "accent" },
  confirmed: { label: "Tasdiqlangan", tone: "success" },
  cancelled: { label: "Bekor qilingan", tone: "neutral" },
  reversed: { label: "Storno qilingan", tone: "danger" },
};

export const reasons: Record<string, string> = {
  damaged: "Shikastlangan",
  lost: "Yo'qolgan",
  sample: "Namuna uchun",
  other: "Boshqa",
};
