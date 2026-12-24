import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { Brand, Category, Page } from "@/types/api";

export interface CategoryNode extends Category {
  depth: number;
}

/** Kategoriyalarni daraxt tartibida tekis ro'yxatga yoyadi. */
function flatten(items: Category[], parent: number | null = null, depth = 0): CategoryNode[] {
  return items
    .filter((item) => item.parent === parent)
    .flatMap((item) => [{ ...item, depth }, ...flatten(items, item.id, depth + 1)]);
}

export const useCategories = () =>
  useQuery({
    queryKey: ["categories"],
    queryFn: () => api<Page<Category>>("categories/?page_size=200"),
    select: (page) => flatten(page.results),
  });

export const useBrands = () =>
  useQuery({
    queryKey: ["brands"],
    queryFn: () => api<Page<Brand>>("brands/?page_size=200"),
    select: (page) => page.results,
  });

export const indent = ({ depth, name }: CategoryNode) => `${"\u00a0\u00a0\u00a0".repeat(depth)}${name}`;
