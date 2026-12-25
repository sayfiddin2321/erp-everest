"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useState } from "react";

import { Badge, DataState, PageHeader, Pager, SelectField, Table, TextField } from "@/components/ui";
import { useCan } from "@/features/auth/auth-provider";
import { indent, useCategories } from "@/features/catalog/use-references";
import { useWarehouses, warehouseLabel } from "@/features/inventory/use-warehouses";
import { SectionReport } from "@/features/reports/section-report";
import { Picture } from "@/features/store/parts";
import { api, query as toQuery } from "@/lib/api";
import { formatMoney, formatNumber } from "@/lib/format";
import type { Page, StockRow } from "@/types/api";

function Stock() {
  const seesCost = useCan("cost.view");
  const categories = useCategories();
  const warehouses = useWarehouses();
  const [filters, setFilters] = useState({
    search: "", warehouse: "", category: "", state: useSearchParams().get("state") ?? "", price_min: "", price_max: "", page: 1,
  });
  const params = toQuery(useDeferredValue(filters));
  const query = useQuery({
    queryKey: ["stock", params],
    queryFn: () => api<Page<StockRow>>(`inventory/stock/?${params}`),
    placeholderData: keepPreviousData,
  });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });

  return (
    <>
      <PageHeader title="Ombor qoldig'i" subtitle="Barcha omborlar bo'yicha mavjudlik, rezerv va minimal chegara nazorati" />
      <SectionReport code="stock" />
      <div className="glass mb-5 rounded-panel p-4">
        <div className="filters grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <TextField label="Qidirish" type="search" leading={<Search size={16} />} placeholder="Nom, SKU, shtrix-kod, rang, brend" value={filters.search} onChange={(e) => set({ search: e.target.value })} />
          <SelectField label="Ombor" value={filters.warehouse} onChange={(e) => set({ warehouse: e.target.value })}>
            <option value="">Barcha omborlar</option>
            {warehouses.data?.map((w) => <option key={w.id} value={w.id}>{warehouseLabel(w)}</option>)}
          </SelectField>
          <SelectField label="Kategoriya" value={filters.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="">Barchasi</option>
            {categories.data?.map((c) => <option key={c.id} value={c.id}>{indent(c)}</option>)}
          </SelectField>
          <SelectField label="Mavjudligi" value={filters.state} onChange={(e) => set({ state: e.target.value })}>
            <option value="">Barchasi</option>
            <option value="in">Bor</option>
            <option value="low">Kam qolgan</option>
            <option value="out">Tugagan</option>
          </SelectField>
          <TextField label="Narx, so'mdan" type="number" min={0} value={filters.price_min} onChange={(e) => set({ price_min: e.target.value })} />
          <TextField label="Narx, so'mgacha" type="number" min={0} value={filters.price_max} onChange={(e) => set({ price_max: e.target.value })} />
        </div>
      </div>
      <DataState query={query} empty={query.data?.count === 0 && "Mahsulot topilmadi."}>
        {/* Mobile Stock Cards */}
        <ul className="space-y-3 sm:hidden">
          {query.data?.results.map((row) => (
            <li key={row.id} className="glass rounded-card p-4">
              <div className="flex gap-3">
                <Picture src={row.image} alt="" className="h-14 w-18 shrink-0 rounded-xl bg-subtle" />
                <div className="min-w-0 flex-1">
                  <Link href={`/erp/products/${row.product}`} className="block truncate text-sm font-extrabold hover:text-accent">{row.display_name}</Link>
                  <p className="text-xs text-muted">{row.sku} • {row.category_name}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold tabular-nums">{formatNumber(row.available)} dona</span>
                    {row.available === 0 ? <Badge tone="danger" dot>Tugagan</Badge> : row.is_low && <Badge tone="gold" dot>Kam qolgan</Badge>}
                  </div>
                </div>
              </div>
              <div className="mt-3 space-y-1 border-t border-line/70 pt-2.5 text-xs">
                {row.places.map((place) => (
                  <div key={place.warehouse} className="flex justify-between gap-2">
                    <span className="truncate text-muted">{place.warehouse_name}</span>
                    <b className="whitespace-nowrap tabular-nums">{formatNumber(place.on_hand)} ta</b>
                  </div>
                ))}
                <div className="flex justify-between gap-2 pt-1 font-bold">
                  <span className="text-muted">Tavsiya narx</span>
                  <span className="tabular-nums">{formatMoney(row.price)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <div className="hidden sm:block">
          <Table head={["Mahsulot", "Sotish mumkin", "Omborlar", "Narx", ...(seesCost ? ["Tannarx qiymati"] : [])]}>
            {query.data?.results.map((row) => (
              <tr key={row.id} className="align-top">
                <td className="min-w-64">
                  <span className="flex gap-3">
                    <Picture src={row.image} alt="" className="h-12 w-16 shrink-0 rounded-lg bg-subtle" />
                    <span>
                      <Link href={`/erp/products/${row.product}`} className="font-bold hover:text-accent">{row.display_name}</Link>
                      <span className="block text-xs text-muted">{row.sku} • {row.category_name}</span>
                    </span>
                  </span>
                </td>
                <td>
                  <span className="text-base font-extrabold tabular-nums">{formatNumber(row.available)}</span>
                  <span className="mt-1 block">
                    {row.available === 0 ? <Badge tone="danger" dot>Tugagan</Badge> : row.is_low && <Badge tone="gold" dot>Kam qolgan</Badge>}
                  </span>
                </td>
                <td className="min-w-52 text-xs leading-relaxed">
                  {row.places.map((place) => (
                    <span key={place.warehouse} className="block">
                      {place.warehouse_name}: <b className="tabular-nums">{formatNumber(place.on_hand)}</b>
                      {place.reserved > 0 && <span className="text-muted"> (rezerv {formatNumber(place.reserved)})</span>}
                      {place.incoming > 0 && <span className="text-muted"> (yo&apos;lda {formatNumber(place.incoming)})</span>}
                    </span>
                  ))}
                  {!row.places.length && <span className="text-muted">Hech qayerda yo&apos;q</span>}
                </td>
                <td className="whitespace-nowrap font-bold tabular-nums">{formatMoney(row.price)}</td>
                {seesCost && <td className="whitespace-nowrap tabular-nums">{formatMoney(row.value ?? 0)}</td>}
              </tr>
            ))}
          </Table>
        </div>
        <Pager data={query.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>
    </>
  );
}

export default function InventoryPage() {
  return (
    <Suspense>
      <Stock />
    </Suspense>
  );
}
