"use client";

import { useQuery } from "@tanstack/react-query";

import { SelectField } from "@/components/ui";
import { api } from "@/lib/api";
import type { Branch, Method, Page } from "@/types/api";

export const methods: Record<Method, string> = { cash: "Naqd", card: "Karta", bank: "Bank / O'tkazma" };

export const expenseCategories: Record<string, string> = {
  rent: "Ijara",
  salary: "Ish haqi",
  transport: "Transport",
  delivery: "Yetkazib berish",
  utilities: "Kommunal",
  advertising: "Reklama",
  repair: "Ta'mirlash",
  other: "Boshqa",
};

export const entryKinds: Record<string, string> = {
  sale: "Sotuv to'lovi",
  refund: "Xaridorga qaytarildi",
  expense: "Xarajat",
  supplier: "Yetkazib beruvchiga",
  deposit: "Kiritildi",
  withdraw: "Olindi",
  move: "Hisoblar orasida",
  difference: "Kassa farqi",
};

/** Pul harakati ta'sir qiladigan barcha ro'yxatlar. */
export const moneyKeys = ["cash", "expenses", "profit", "sales", "sale", "customers", "suppliers", "supplier-payments", "stock", "audit"];

export const useBranches = () =>
  useQuery({
    queryKey: ["branches", "active"],
    queryFn: () => api<Page<Branch>>("branches/?is_active=true&page_size=200"),
    select: (page) => page.results,
  });

type SelectProps = Omit<React.ComponentProps<typeof SelectField>, "label" | "children"> & { label?: string };

export function MethodSelect({ label = "Hisob", ...props }: SelectProps) {
  return (
    <SelectField label={label} name="method" required {...props}>
      {Object.entries(methods).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </SelectField>
  );
}

export function BranchSelect({ label = "Filial", ...props }: SelectProps) {
  const branches = useBranches();
  const only = branches.data?.length === 1 ? branches.data[0].id : "";
  return (
    <SelectField key={branches.data?.length} label={label} name="branch" required defaultValue={only} {...props}>
      <option value="" disabled>Tanlang</option>
      {branches.data?.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
    </SelectField>
  );
}
