"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { Badge, DataState, PageHeader, Pager, SelectField, Table, TextField } from "@/components/ui";
import { useCan } from "@/features/auth/auth-provider";
import { movementKinds } from "@/features/inventory/kinds";
import { useWarehouses, warehouseLabel } from "@/features/inventory/use-warehouses";
import { SectionReport } from "@/features/reports/section-report";
import { api, query as toQuery } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Movement, Page } from "@/types/api";

export default function MovementsPage() {
  const seesCost = useCan("cost.view");
  const warehouses = useWarehouses();
  const [filters, setFilters] = useState({ warehouse: "", kind: "", date_from: "", date_to: "", page: 1 });
  const params = toQuery(filters);
  const query = useQuery({
    queryKey: ["stock", "movements", params],
    queryFn: () => api<Page<Movement>>(`inventory/movements/?${params}`),
    placeholderData: keepPreviousData,
  });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });
  return (
    <>
      <PageHeader title="Ombor harakatlari" />
      <SectionReport code="stock-flow" />
      <div className="filters mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SelectField label="Ombor" value={filters.warehouse} onChange={(e) => set({ warehouse: e.target.value })}>
          <option value="">Barchasi</option>
          {warehouses.data?.map((w) => <option key={w.id} value={w.id}>{warehouseLabel(w)}</option>)}
        </SelectField>
        <SelectField label="Turi" value={filters.kind} onChange={(e) => set({ kind: e.target.value })}>
          <option value="">Barchasi</option>
          {Object.entries(movementKinds).map(([value, { title }]) => (
            <option key={value} value={value}>{title}</option>
          ))}
        </SelectField>
        <TextField label="Sanadan" type="date" value={filters.date_from} onChange={(e) => set({ date_from: e.target.value })} />
        <TextField label="Sanagacha" type="date" value={filters.date_to} onChange={(e) => set({ date_to: e.target.value })} />
      </div>
      <DataState query={query} empty={query.data?.count === 0 && "Harakat topilmadi."}>
        <Table head={["Sana", "Mahsulot", "Ombor", "Hujjat", "Miqdor", "Qoldi", ...(seesCost ? ["Tannarx"] : []), "Kim"]}>
          {query.data?.results.map((row) => {
            const kind = movementKinds[row.kind];
            return (
              <tr key={row.id}>
                <td className="whitespace-nowrap tabular-nums">{formatDateTime(row.created_at)}</td>
                <td className="min-w-44">{row.variant_name}<span className="block text-muted">{row.sku}</span></td>
                <td className="min-w-40">{row.warehouse_name}</td>
                <td className="whitespace-nowrap">
                  <Link href={`/erp/${kind.path}/${row.document_id}`} className="font-semibold hover:text-accent">{row.document_number}</Link>
                  <span className="mt-1 block">{row.is_reversal ? <Badge tone="danger">Storno</Badge> : <Badge>{kind.title}</Badge>}</span>
                </td>
                <td className={`font-bold tabular-nums ${row.quantity > 0 ? "text-success" : "text-danger"}`}>{row.quantity > 0 ? `+${row.quantity}` : row.quantity}</td>
                <td className="tabular-nums">{row.balance_after}</td>
                {seesCost && <td className="whitespace-nowrap tabular-nums">{formatMoney(row.cost ?? 0)}</td>}
                <td>{row.actor_name}</td>
              </tr>
            );
          })}
        </Table>
        <Pager data={query.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>
    </>
  );
}
