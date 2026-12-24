import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { ActivityBoard } from "@/types/api";

/** O'zi yangilanadi: sahifa ochiq turganda har 20 soniyada. */
export const useActivity = () =>
  useQuery({ queryKey: ["activity"], queryFn: () => api<ActivityBoard>("activity/"), refetchInterval: 20_000 });

export function ago(value: string | null): string {
  if (!value) return "Hali kirmagan";
  const minutes = Math.max(Math.floor((Date.now() - new Date(value).getTime()) / 60_000), 0);
  if (minutes < 1) return "hozirgina";
  if (minutes < 60) return `${minutes} daqiqa oldin`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} soat oldin`;
  return `${Math.floor(minutes / 1440)} kun oldin`;
}
