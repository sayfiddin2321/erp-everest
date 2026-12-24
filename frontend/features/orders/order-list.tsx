"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";

import { Badge, DataState, PageHeader, Pager, SelectField, Table, TextField } from "@/components/ui";
import { useWarehouses, warehouseLabel } from "@/features/inventory/use-warehouses";
import { SectionReport } from "@/features/reports/section-report";
import { api, query as toQuery } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Order, Page } from "@/types/api";

import { orderStatuses } from "./statuses";
import { deliveryLabels, sourceLabels } from "./use-orders";

export function OrderList() {
  const initial = useSearchParams();
  const [filters, setFilters] = useState({ number: "", search: "", status: initial.get("status") ?? "", warehouse: "", delivery_method: "", source: "", date_from: "", date_to: "", page: 1 });
  const warehouses = useWarehouses();
  const params = toQuery(useDeferredValue(filters));
  const query = useQuery({ queryKey: ["orders", params], queryFn: () => api<Page<Order>>(`orders/?${params}`), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });
  return (
    <>
      <PageHeader title="Onlayn buyurtmalar" subtitle="Qabul qilish, tasdiqlash, tayyorlash, yetkazish va yakunlash boshqaruvi" />
      <SectionReport code="online" />
      <div className="glass mb-5 rounded-panel p-4">
        <div className="filters grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <TextField label="Mijoz" type="search" leading={<Search size={16} />} placeholder="Ism yoki telefon" value={filters.search} onChange={(e) => set({ search: e.target.value })} />
          <TextField label="Buyurtma raqami" type="search" placeholder="BU-000001" value={filters.number} onChange={(e) => set({ number: e.target.value })} />
          <SelectField label="Holati" value={filters.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Barchasi</option>
            {Object.entries(orderStatuses).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <SelectField label="Olish usuli" value={filters.delivery_method} onChange={(e) => set({ delivery_method: e.target.value })}>
            <option value="">Barchasi</option>
            {Object.entries(deliveryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <SelectField label="Manbasi" value={filters.source} onChange={(e) => set({ source: e.target.value })}>
            <option value="">Barchasi</option>
            {Object.entries(sourceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <SelectField label="Ombor" value={filters.warehouse} onChange={(e) => set({ warehouse: e.target.value })}>
            <option value="">Barchasi</option>
            {warehouses.data?.map((w) => <option key={w.id} value={w.id}>{warehouseLabel(w)}</option>)}
          </SelectField>
          <TextField label="Sanadan" type="date" value={filters.date_from} onChange={(e) => set({ date_from: e.target.value })} />
          <TextField label="Sanagacha" type="date" value={filters.date_to} onChange={(e) => set({ date_to: e.target.value })} />
        </div>
      </div>

      <DataState query={query} empty={query.data?.count === 0 && "Buyurtma topilmadi."}>
        {/* Mobile Order Cards */}
        <ul className="space-y-3 sm:hidden">
          {query.data?.results.map((order) => (
            <li key={order.id}>
              <Link href={`/erp/orders/${order.id}`} className="glass block rounded-card p-4 transition-colors active:bg-subtle">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-extrabold tabular-nums">{order.number}</span>
                  <Badge tone={orderStatuses[order.status].tone} dot>{orderStatuses[order.status].label}</Badge>
                </div>
                <p className="mt-1.5 text-sm font-bold text-ink">{order.name} <span className="font-normal text-muted tabular-nums">• {order.phone}</span></p>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {order.items[0]?.variant_name}{order.items.length > 1 && ` va yana ${order.items.length - 1} xil`}
                </p>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/70 pt-2.5 text-xs">
                  <span className="text-muted">
                    {order.pickup_branch_name ? `Olib ketadi: ${order.pickup_branch_name}` : deliveryLabels[order.delivery_method]}
                  </span>
                  <span className="flex items-center gap-1 text-sm font-extrabold text-ink tabular-nums">
                    {formatMoney(order.total)}
                    <ChevronRight size={15} aria-hidden className="text-muted" />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>

        {/* Tablet & Desktop Table */}
        <div className="hidden sm:block">
          <Table head={["Raqam", "Holati", "Jami", "Mijoz", "Mahsulot", "Olish usuli", "Ombor"]}>
            {query.data?.results.map((order) => (
              <tr key={order.id}>
                <td className="whitespace-nowrap">
                  <Link href={`/erp/orders/${order.id}`} className="font-bold hover:text-accent">{order.number}</Link>
                  <span className="block text-xs text-muted">{sourceLabels[order.source]} • {formatDateTime(order.created_at)}</span>
                </td>
                <td><Badge tone={orderStatuses[order.status].tone} dot>{orderStatuses[order.status].label}</Badge></td>
                <td className="font-bold whitespace-nowrap tabular-nums">{formatMoney(order.total)}</td>
                <td className="min-w-36">{order.name}<span className="block text-xs text-muted tabular-nums">{order.phone}</span></td>
                <td className="min-w-40">{order.items[0]?.variant_name}{order.items.length > 1 && ` va yana ${order.items.length - 1} xil`}</td>
                <td className="min-w-32">{order.pickup_branch_name ? `Olib ketadi: ${order.pickup_branch_name}` : deliveryLabels[order.delivery_method]}</td>
                <td className="min-w-32">{order.warehouse_name ?? "Tanlanmagan"}</td>
              </tr>
            ))}
          </Table>
        </div>

        <Pager data={query.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>
    </>
  );
}
