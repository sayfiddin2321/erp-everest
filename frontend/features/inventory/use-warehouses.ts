import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { Page, Supplier, Warehouse } from "@/types/api";

/** Foydalanuvchi ishlay oladigan faol omborlar. */
export const useWarehouses = () =>
  useQuery({
    queryKey: ["warehouses", "active"],
    queryFn: () => api<Page<Warehouse>>("warehouses/?is_active=true&page_size=200"),
    select: (page) => page.results,
  });

export const useSuppliers = (enabled = true) =>
  useQuery({
    queryKey: ["suppliers", "active"],
    queryFn: () => api<Page<Supplier>>("suppliers/?is_active=true&page_size=200"),
    select: (page) => page.results,
    enabled,
  });

export const warehouseLabel = (warehouse: Warehouse) => `${warehouse.branch_name} / ${warehouse.name}`;
