"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, CheckCircle2, Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useState } from "react";

import { Badge, DataState, PageHeader, Pager, SelectField, Table, TextField } from "@/components/ui";
import { toast } from "@/components/ui/controls";
import { useCan } from "@/features/auth/auth-provider";
import { indent, useCategories } from "@/features/catalog/use-references";
import { SectionReport } from "@/features/reports/section-report";
import { Picture } from "@/features/store/parts";
import { QuickTransferModal, type QuickTransferTarget } from "@/features/transfers/quick-transfer-modal";
import { api, query as toQuery } from "@/lib/api";
import { formatMoney, formatNumber } from "@/lib/format";
import type { Page, StockRow, Transfer, TransferPlace } from "@/types/api";

function Stock() {
  const queryClient = useQueryClient();
  const seesCost = useCan("cost.view");
  const canTransfer = useCan("transfer.request");
  const categories = useCategories();
  const places = useQuery({
    queryKey: ["stock", "places"],
    queryFn: () => api<TransferPlace[]>("inventory/stock/places/"),
  });
  const ownPlaces = (places.data ?? []).filter((place) => place.is_own);
  const ownIds = new Set(ownPlaces.map((place) => place.id));

  const [filters, setFilters] = useState({
    search: "", warehouse: "", category: "", state: useSearchParams().get("state") ?? "", price_min: "", price_max: "", page: 1,
  });
  const [asking, setAsking] = useState<QuickTransferTarget | null>(null);
  const [sentTransfer, setSentTransfer] = useState<Transfer | null>(null);

  const params = toQuery(useDeferredValue(filters));
  const query = useQuery({
    queryKey: ["stock", params],
    queryFn: () => api<Page<StockRow>>(`inventory/stock/?${params}`),
    placeholderData: keepPreviousData,
  });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });

  function askFromOther(row: StockRow, initialSourceId?: number) {
    const sources = row.places
      .filter((place) => place.available > 0 && (!ownIds.has(place.warehouse) || ownPlaces.length > 1))
      .map((place) => ({
        warehouse: place.warehouse,
        warehouse_name: place.warehouse_name,
        available: place.available,
      }));
    if (!sources.length || !ownPlaces.length) return;
    setAsking({
      variantId: row.id,
      displayName: row.display_name,
      sku: row.sku,
      price: row.price,
      image: row.image,
      sources,
      initialSourceId,
    });
  }

  return (
    <>
      <PageHeader
        title="Ombor qoldig'i"
        subtitle="O'zingiz va boshqa barcha do'konlardagi qoldiqlar — kerakli mahsulotni 1 bosishda so'rang"
      />
      <SectionReport code="stock" />

      {sentTransfer && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-success/25 bg-success-soft px-4 py-3 text-sm text-success">
          <span className="flex items-center gap-2 font-semibold">
            <CheckCircle2 size={18} aria-hidden />
            So&apos;rov yuborildi: <b>{sentTransfer.number}</b> ({sentTransfer.source_name} → {sentTransfer.destination_name})
          </span>
          <Link href={`/erp/transfers/${sentTransfer.id}`} className="font-extrabold underline">
            Holatini ko&apos;rish
          </Link>
        </div>
      )}

      <div className="glass mb-5 rounded-panel p-4">
        <div className="filters grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <TextField label="Qidirish" type="search" leading={<Search size={16} />} placeholder="Nom, SKU, shtrix-kod, rang, brend" value={filters.search} onChange={(e) => set({ search: e.target.value })} />
          <SelectField label="Do'kon / Ombor" value={filters.warehouse} onChange={(e) => set({ warehouse: e.target.value })}>
            <option value="">Barcha do&apos;konlar</option>
            {places.data?.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}{w.is_own ? " (Mening)" : ""}
              </option>
            ))}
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
              <div className="mt-3 space-y-1.5 border-t border-line/70 pt-2.5 text-xs">
                {row.places.map((place) => {
                  const foreign = !ownIds.has(place.warehouse);
                  const canAsk = canTransfer && ownPlaces.length > 0 && place.available > 0 && (foreign || ownPlaces.length > 1);
                  return (
                    <div key={place.warehouse} className="flex items-center justify-between gap-2">
                      <span className={`truncate ${foreign ? "text-muted" : "font-bold text-ink"}`}>
                        {place.warehouse_name}
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <b className="whitespace-nowrap tabular-nums">{formatNumber(place.on_hand)} ta</b>
                        {canAsk && (
                          <button
                            type="button"
                            onClick={() => askFromOther(row, place.warehouse)}
                            className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-[0.7rem] font-extrabold text-accent"
                          >
                            <ArrowLeftRight size={11} aria-hidden /> So&apos;rash
                          </button>
                        )}
                      </span>
                    </div>
                  );
                })}
                <div className="flex justify-between gap-2 pt-1 font-bold">
                  <span className="text-muted">Tavsiya narx</span>
                  <span className="tabular-nums">{formatMoney(row.price)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <div className="hidden sm:block">
          <Table head={["Mahsulot", "Sotish mumkin", "Do'konlar va omborlar", "Tavsiya narx", ...(seesCost ? ["Tannarx qiymati"] : [])]}>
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
                <td className="min-w-64 text-xs leading-relaxed">
                  <div className="space-y-1.5">
                    {row.places.map((place) => {
                      const foreign = !ownIds.has(place.warehouse);
                      const canAsk = canTransfer && ownPlaces.length > 0 && place.available > 0 && (foreign || ownPlaces.length > 1);
                      return (
                        <div key={place.warehouse} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <span className={foreign ? "text-muted" : "font-bold text-ink"}>{place.warehouse_name}:</span>{" "}
                            <b className="tabular-nums">{formatNumber(place.on_hand)}</b>
                            {place.reserved > 0 && <span className="text-muted"> (rezerv {formatNumber(place.reserved)})</span>}
                            {place.incoming > 0 && <span className="text-muted"> (yo&apos;lda {formatNumber(place.incoming)})</span>}
                          </span>
                          {canAsk && (
                            <button
                              type="button"
                              onClick={() => askFromOther(row, place.warehouse)}
                              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-[0.7rem] font-extrabold text-accent transition-colors hover:border-brand hover:bg-brand hover:text-white"
                            >
                              <ArrowLeftRight size={11} aria-hidden /> So&apos;rash
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {!row.places.length && <span className="text-muted">Hech qayerda yo&apos;q</span>}
                  </div>
                </td>
                <td className="whitespace-nowrap font-bold tabular-nums">{formatMoney(row.price)}</td>
                {seesCost && <td className="whitespace-nowrap tabular-nums">{formatMoney(row.value ?? 0)}</td>}
              </tr>
            ))}
          </Table>
        </div>
        <Pager data={query.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>

      {asking && ownPlaces.length > 0 && (
        <QuickTransferModal
          target={asking}
          destinations={ownPlaces.map((p) => ({ id: p.id, name: p.label }))}
          defaultNote="Qoldiq bo'limidan tezkor so'rov"
          onClose={() => setAsking(null)}
          onSent={(transfer) => {
            setAsking(null);
            setSentTransfer(transfer);
            toast(`So'rov yuborildi: ${transfer.number}`);
            for (const key of ["transfers", "transfer", "stock"]) queryClient.invalidateQueries({ queryKey: [key] });
          }}
        />
      )}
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
