"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { type FormEvent, useDeferredValue, useState } from "react";

import { Alert, Badge, Button, Checkbox, DataState, Modal, PageHeader, Pager, TextArea, TextField } from "@/components/ui";
import { useCan } from "@/features/auth/auth-provider";
import { SupplierPayments } from "@/features/finance/supplier-payments";
import { SectionReport } from "@/features/reports/section-report";
import { api, ApiError, query as toQuery } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { Page, Supplier } from "@/types/api";

function SupplierForm({ supplier, onClose }: { supplier?: Supplier; onClose: () => void }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (body: object) => api(supplier ? `suppliers/${supplier.id}/` : "suppliers/", { method: supplier ? "PATCH" : "POST", body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      onClose();
    },
  });
  const error = save.error instanceof ApiError ? save.error : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save.mutate({ ...Object.fromEntries(form), is_active: form.has("is_active") });
  }
  return (
    <Modal title={supplier ? "Yetkazib beruvchini tahrirlash" : "Yangi yetkazib beruvchi"} onClose={onClose}>
      <form method="post" onSubmit={submit} className="space-y-4">
        {save.error && <Alert>{save.error.message}</Alert>}
        <TextField label="Kompaniya nomi" name="name" required maxLength={200} defaultValue={supplier?.name} error={error?.field("name")} />
        <TextField label="Telefon" name="phone" type="tel" maxLength={20} defaultValue={supplier?.phone} error={error?.field("phone")} />
        <TextField label="Manzil" name="address" maxLength={255} defaultValue={supplier?.address} />
        <TextArea label="Izoh" name="note" maxLength={2000} defaultValue={supplier?.note} />
        <Checkbox label="Faol" name="is_active" defaultChecked={supplier?.is_active ?? true} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button type="submit" loading={save.isPending}>Saqlash</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function SuppliersPage() {
  const canPay = useCan("supplier.pay");
  const [paying, setPaying] = useState<Supplier | null>(null);
  const [filters, setFilters] = useState({ search: "", page: 1 });
  const [dialog, setDialog] = useState<{ supplier?: Supplier } | null>(null);
  const params = toQuery(useDeferredValue(filters));
  const query = useQuery({
    queryKey: ["suppliers", params],
    queryFn: () => api<Page<Supplier>>(`suppliers/?${params}`),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="Yetkazib beruvchilar" action={<Button onClick={() => setDialog({})}><Plus size={18} /> Qo&apos;shish</Button>} />
      <SectionReport code="supplier-debts" />
      <div className="mb-5 max-w-sm">
        <TextField label="Qidirish" type="search" placeholder="Nom yoki telefon" value={filters.search} onChange={(e) => setFilters({ search: e.target.value, page: 1 })} />
      </div>
      <DataState query={query} empty={query.data?.count === 0 && "Yetkazib beruvchi topilmadi."}>
        <ul className="glass divide-y divide-line rounded-card">
          {query.data?.results.map((supplier) => (
            <li key={supplier.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <div>
                <p className="flex items-center gap-2 font-semibold">{supplier.name}{!supplier.is_active && <Badge tone="danger">Nofaol</Badge>}</p>
                <p className="text-muted">{[supplier.phone, supplier.address].filter(Boolean).join(", ")}</p>
              </div>
              <div className="ml-auto text-right">
                {supplier.debt !== null && Number(supplier.debt) !== 0 && (
                  <p className="tabular-nums">
                    <span className="text-muted">{Number(supplier.debt) > 0 ? "Qarzimiz" : "Avans"}: </span>
                    <b>{formatMoney(Math.abs(Number(supplier.debt)))}</b>
                  </p>
                )}
              </div>
              {canPay && <Button variant="secondary" onClick={() => setPaying(supplier)}>To&apos;lovlar</Button>}
              <Button variant="ghost" icon aria-label={`${supplier.name}: tahrirlash`} onClick={() => setDialog({ supplier })}><Pencil size={18} /></Button>
            </li>
          ))}
        </ul>
        <Pager data={query.data} page={filters.page} onPage={(page) => setFilters({ ...filters, page })} />
      </DataState>
      {paying && <SupplierPayments supplier={paying} onClose={() => setPaying(null)} />}
      {dialog && <SupplierForm supplier={dialog.supplier} onClose={() => setDialog(null)} />}
    </>
  );
}
