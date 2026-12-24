"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";

import { Button, Checkbox, DataState, PageHeader, Pager, TextField } from "@/components/ui";
import { SectionReport } from "@/features/reports/section-report";
import { CustomerForm } from "@/features/sales/customer";
import { api, query as toQuery } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { Customer, Page } from "@/types/api";

export default function CustomersPage() {
  const [filters, setFilters] = useState({ search: "", has_debt: "", page: 1 });
  const [dialog, setDialog] = useState<{ customer?: Customer } | null>(null);
  const params = toQuery(useDeferredValue(filters));
  const query = useQuery({ queryKey: ["customers", params], queryFn: () => api<Page<Customer>>(`customers/?${params}`), placeholderData: keepPreviousData });
  return (
    <>
      <PageHeader title="Xaridorlar" action={<Button onClick={() => setDialog({})}><Plus size={18} /> Qo&apos;shish</Button>} />
      <SectionReport code="customers" />
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <div className="w-full max-w-sm">
          <TextField label="Qidirish" type="search" placeholder="Ism yoki telefon" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })} />
        </div>
        <Checkbox label="Faqat qarzdorlar" checked={filters.has_debt === "true"} onChange={(e) => setFilters({ ...filters, has_debt: e.target.checked ? "true" : "", page: 1 })} />
      </div>
      <DataState query={query} empty={query.data?.count === 0 && "Xaridor topilmadi."}>
        <ul className="glass divide-y divide-line rounded-card">
          {query.data?.results.map((customer) => (
            <li key={customer.id} className="flex items-center gap-3 px-5 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <Link href={`/erp/sales?customer=${customer.id}`} className="font-semibold hover:text-accent">{customer.name}</Link>
                <p className="text-muted">{[customer.phone, customer.address].filter(Boolean).join(", ")}</p>
              </div>
              {Number(customer.debt) > 0 && <p className="text-right tabular-nums"><span className="text-muted">Qarzi: </span><b className="text-danger">{formatMoney(customer.debt)}</b></p>}
              <Button variant="ghost" icon aria-label={`${customer.name}: tahrirlash`} onClick={() => setDialog({ customer })}><Pencil size={18} /></Button>
            </li>
          ))}
        </ul>
        <Pager data={query.data} page={filters.page} onPage={(page) => setFilters({ ...filters, page })} />
      </DataState>
      {dialog && <CustomerForm customer={dialog.customer} onClose={() => setDialog(null)} />}
    </>
  );
}
