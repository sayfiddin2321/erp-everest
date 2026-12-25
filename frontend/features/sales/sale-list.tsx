"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";

import { Badge, Button, DataState, PageHeader, Pager, SelectField, Table, TextField } from "@/components/ui";
import { useWarehouses, warehouseLabel } from "@/features/inventory/use-warehouses";
import { SectionReport } from "@/features/reports/section-report";
import { api, query as toQuery } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Page, Sale } from "@/types/api";

import { saleStatuses } from "./use-sales";

export function SaleList() {
  const initial = useSearchParams();
  const [filters, setFilters] = useState({
    number: "", search: "", status: "", warehouse: "", debt: initial.get("debt") ?? "", customer: initial.get("customer") ?? "", date_from: "", date_to: "", page: 1,
  });
  const warehouses = useWarehouses();
  const params = toQuery(useDeferredValue(filters));
  const query = useQuery({ queryKey: ["sales", params], queryFn: () => api<Page<Sale>>(`sales/?${params}`), placeholderData: keepPreviousData });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });
  const customerName = filters.customer && query.data?.results[0]?.customer_name;
  return (
    <>
      <PageHeader
        title="Sotuvlar"
        subtitle="Do'kon va ombor savdolari, to'lovlar va qarzdorlik nazorati"
        action={
          <Link href="/erp/sales/new" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-white shadow-xs transition-all hover:bg-brand-press hover:shadow-brand">
            <Plus size={18} /> Yangi sotuv
          </Link>
        }
      />
      <SectionReport code="sales" />
      {filters.customer && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          Xaridor: <b>{customerName || "tanlangan"}</b>
          <Button variant="ghost" size="sm" onClick={() => set({ customer: "" })}>Barcha sotuvlarni ko&apos;rsatish</Button>
        </p>
      )}
      <div className="glass mb-5 rounded-panel p-4">
        <div className="filters grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <TextField label="Xaridor" type="search" leading={<Search size={16} />} placeholder="Ism yoki telefon" value={filters.search} onChange={(e) => set({ search: e.target.value })} />
          <TextField label="Sotuv raqami" type="search" placeholder="S-000001" value={filters.number} onChange={(e) => set({ number: e.target.value })} />
          <SelectField label="Holati" value={filters.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Barchasi</option>
            {Object.entries(saleStatuses).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <SelectField label="Qarz" value={filters.debt} onChange={(e) => set({ debt: e.target.value })}>
            <option value="">Barchasi</option>
            <option value="any">Qarzi bor</option>
            <option value="overdue">Muddati o&apos;tgan</option>
          </SelectField>
          <SelectField label="Ombor" value={filters.warehouse} onChange={(e) => set({ warehouse: e.target.value })}>
            <option value="">Barchasi</option>
            {warehouses.data?.map((w) => <option key={w.id} value={w.id}>{warehouseLabel(w)}</option>)}
          </SelectField>
          <TextField label="Sanadan" type="date" value={filters.date_from} onChange={(e) => set({ date_from: e.target.value })} />
          <TextField label="Sanagacha" type="date" value={filters.date_to} onChange={(e) => set({ date_to: e.target.value })} />
        </div>
      </div>
      <DataState query={query} empty={query.data?.count === 0 && "Sotuv topilmadi."}>
        {/* Mobile Sale Cards */}
        <ul className="space-y-3 sm:hidden">
          {query.data?.results.map((sale) => (
            <li key={sale.id}>
              <Link href={`/erp/sales/${sale.id}`} className="glass block rounded-card p-4 transition-colors active:bg-subtle">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-extrabold tabular-nums">{sale.number}</span>
                  <Badge tone={saleStatuses[sale.status].tone} dot>{saleStatuses[sale.status].label}</Badge>
                </div>
                <p className="mt-1.5 truncate text-sm font-bold text-ink">
                  {sale.items[0]?.variant_name}{sale.items.length > 1 && ` va yana ${sale.items.length - 1} xil`}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {sale.warehouse_name} • {sale.customer_name ?? "Xaridor ko'rsatilmagan"}
                </p>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/70 pt-2.5 text-xs">
                  <span className="text-muted tabular-nums">{formatDateTime(sale.completed_at ?? sale.created_at)}</span>
                  <span className="flex items-center gap-1 text-sm font-extrabold text-ink tabular-nums">
                    {formatMoney(sale.total)}
                    {Number(sale.debt) > 0 && <span className="text-xs font-bold text-danger">(qarz)</span>}
                    <ChevronRight size={15} aria-hidden className="text-muted" />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>

        <div className="hidden sm:block">
          <Table head={["Raqam", "Holati", "Jami", "Qarz", "Xaridor", "Mahsulot", "Ombor", "Sotuvchi"]}>
            {query.data?.results.map((sale) => (
              <tr key={sale.id}>
                <td className="whitespace-nowrap">
                  <Link href={`/erp/sales/${sale.id}`} className="font-bold hover:text-accent">{sale.number}</Link>
                  <span className="block text-xs text-muted tabular-nums">{formatDateTime(sale.completed_at ?? sale.created_at)}</span>
                </td>
                <td>
                  <Badge tone={saleStatuses[sale.status].tone} dot>{saleStatuses[sale.status].label}</Badge>
                  {Number(sale.returned_total) > 0 && <span className="mt-1 block"><Badge>Qaytarish bor</Badge></span>}
                </td>
                <td className="whitespace-nowrap font-bold tabular-nums">{formatMoney(sale.total)}</td>
                <td className={`whitespace-nowrap tabular-nums ${sale.is_overdue ? "font-bold text-danger" : ""}`}>{Number(sale.debt) > 0 ? formatMoney(sale.debt) : "Yo'q"}</td>
                <td className="min-w-32">{sale.customer_name ?? "Ko'rsatilmagan"}</td>
                <td className="min-w-40">{sale.items[0]?.variant_name}{sale.items.length > 1 && ` va yana ${sale.items.length - 1} xil`}</td>
                <td className="min-w-36">{sale.warehouse_name}</td>
                <td>{sale.created_by_name}</td>
              </tr>
            ))}
          </Table>
        </div>
        <Pager data={query.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>
    </>
  );
}
