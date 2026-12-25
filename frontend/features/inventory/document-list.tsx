"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Alert, Badge, Button, DataState, Modal, PageHeader, Pager, SelectField, Table, TextField } from "@/components/ui";
import { indent, useCategories } from "@/features/catalog/use-references";
import { SectionReport } from "@/features/reports/section-report";
import { api, ApiError, query as toQuery } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney, today } from "@/lib/format";
import type { Page, StockDocument } from "@/types/api";

import { type DocumentKind, documentKinds, reasons, statuses } from "./kinds";
import { useSuppliers, useWarehouses, warehouseLabel } from "./use-warehouses";

function CreateDialog({ kind, onClose }: { kind: DocumentKind; onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const warehouses = useWarehouses();
  const suppliers = useSuppliers(kind === "purchases");
  const categories = useCategories();
  const create = useMutation({
    mutationFn: (body: object) => api<StockDocument>(`${documentKinds[kind].api}/`, { method: "POST", body }),
    onSuccess: (document) => {
      queryClient.invalidateQueries({ queryKey: ["documents", kind] });
      router.push(`/erp/${kind}/${document.id}`);
    },
  });
  const error = create.error instanceof ApiError ? create.error : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entries = [...new FormData(event.currentTarget)].filter(([, value]) => value !== "");
    create.mutate(Object.fromEntries(entries));
  }
  return (
    <Modal title={documentKinds[kind].create} onClose={onClose}>
      <form method="post" onSubmit={submit} className="space-y-4">
        {create.error && <Alert>{create.error.message}</Alert>}
        <SelectField key={`w${warehouses.data?.length}`} label="Ombor" name="warehouse" required defaultValue={warehouses.data?.[0]?.id ?? ""} error={error?.field("warehouse")}>
          <option value="" disabled>Tanlang</option>
          {warehouses.data?.map((w) => <option key={w.id} value={w.id}>{warehouseLabel(w)}</option>)}
        </SelectField>
        {kind === "purchases" && (
          <>
            <SelectField key={`s${suppliers.data?.length}`} label="Yetkazib beruvchi" name="supplier" required defaultValue={suppliers.data?.length === 1 ? suppliers.data[0].id : ""} error={error?.field("supplier")} hint={suppliers.data?.length === 0 ? "Avval \"Yetkazib beruvchilar\" bo'limida qo'shing" : undefined}>
              <option value="" disabled>Tanlang</option>
              {suppliers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </SelectField>
            <TextField label="Kelgan sana" name="date" type="date" required max={today()} defaultValue={today()} error={error?.field("date")} />
          </>
        )}
        {kind === "writeoffs" && (
          <SelectField label="Sabab" name="reason" required defaultValue="" error={error?.field("reason")}>
            <option value="" disabled>Tanlang</option>
            {Object.entries(reasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
        )}
        {kind === "counts" && (
          <SelectField label="Kategoriya" name="category" defaultValue="" hint="Ombordagi mahsulotlar ro'yxati avtomatik tuziladi">
            <option value="">Butun ombor</option>
            {categories.data?.map((c) => <option key={c.id} value={c.id}>{indent(c)}</option>)}
          </SelectField>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button type="submit" loading={create.isPending}>Davom etish</Button>
        </div>
      </form>
    </Modal>
  );
}

export function DocumentList({ kind }: { kind: DocumentKind }) {
  const config = documentKinds[kind];
  const [creating, setCreating] = useState(false);
  const [filters, setFilters] = useState({ number: "", status: "", warehouse: "", page: 1 });
  const warehouses = useWarehouses();
  const params = toQuery(filters);
  const query = useQuery({
    queryKey: ["documents", kind, params],
    queryFn: () => api<Page<StockDocument>>(`${config.api}/?${params}`),
    placeholderData: keepPreviousData,
  });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });
  const detail = { purchases: "Yetkazib beruvchi", writeoffs: "Sabab", counts: "Kategoriya" }[kind];
  const seesTotal = query.data?.results.some((document) => document.total !== undefined);

  return (
    <>
      <PageHeader
        title={config.title}
        action={
          <Button className="rounded-full px-5" onClick={() => setCreating(true)}>
            <Plus size={18} /> {config.create}
          </Button>
        }
      />
      <SectionReport code={kind === "counts" ? "stock-flow" : kind} />
      <div className="glass mb-5 rounded-panel p-4">
        <div className="filters grid gap-3 sm:grid-cols-3">
          <TextField label="Hujjat raqami" type="search" leading={<Search size={16} />} placeholder="KR-000001" value={filters.number} onChange={(e) => set({ number: e.target.value })} />
          <SelectField label="Holati" value={filters.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Barchasi</option>
            {Object.entries(statuses).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <SelectField label="Ombor" value={filters.warehouse} onChange={(e) => set({ warehouse: e.target.value })}>
            <option value="">Barchasi</option>
            {warehouses.data?.map((w) => <option key={w.id} value={w.id}>{warehouseLabel(w)}</option>)}
          </SelectField>
        </div>
      </div>

      <DataState query={query} empty={query.data?.count === 0 && "Hujjat topilmadi."}>
        {/* Mobile stacked cards: zero clipped columns */}
        <ul className="space-y-3 sm:hidden">
          {query.data?.results.map((document) => {
            const extra = document.supplier_name ?? (document.reason ? reasons[document.reason] : (document.category_name ?? "Butun ombor"));
            return (
              <li key={document.id}>
                <Link href={`/erp/${kind}/${document.id}`} className="glass block rounded-card p-4 transition-colors active:bg-subtle">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-extrabold tabular-nums">{document.number}</span>
                    <Badge tone={statuses[document.status].tone} dot>{statuses[document.status].label}</Badge>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-ink">{document.warehouse_name}</p>
                  <p className="mt-0.5 text-xs text-muted">{extra}</p>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/70 pt-2.5 text-xs">
                    <span className="text-muted tabular-nums">
                      {document.date ? formatDate(document.date) : formatDateTime(document.created_at)} • {document.items.length} xil
                    </span>
                    <span className="flex items-center gap-1 font-extrabold text-ink tabular-nums">
                      {seesTotal && document.total !== undefined ? formatMoney(document.total) : "Ochish"}
                      <ChevronRight size={15} aria-hidden className="text-muted" />
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>

        {/* Tablet & Desktop Table */}
        <div className="hidden sm:block">
          <Table head={["Raqam", "Sana", "Ombor", detail, "Mahsulot", ...(seesTotal ? ["Jami"] : []), "Holati"]}>
            {query.data?.results.map((document) => (
              <tr key={document.id}>
                <td className="whitespace-nowrap"><Link href={`/erp/${kind}/${document.id}`} className="font-bold hover:text-accent">{document.number}</Link></td>
                <td className="whitespace-nowrap tabular-nums">{document.date ? formatDate(document.date) : formatDateTime(document.created_at)}</td>
                <td className="min-w-40">{document.warehouse_name}</td>
                <td className="min-w-32">{document.supplier_name ?? (document.reason ? reasons[document.reason] : (document.category_name ?? "Butun ombor"))}</td>
                <td className="tabular-nums">{document.items.length} xil</td>
                {seesTotal && <td className="whitespace-nowrap font-bold tabular-nums">{formatMoney(document.total ?? 0)}</td>}
                <td><Badge tone={statuses[document.status].tone} dot>{statuses[document.status].label}</Badge></td>
              </tr>
            ))}
          </Table>
        </div>

        <Pager data={query.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>
      {creating && <CreateDialog kind={kind} onClose={() => setCreating(false)} />}
    </>
  );
}
