"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { DataState, PageHeader, Pager, SelectField, TextField } from "@/components/ui";
import { actionLabels, AuditList } from "@/features/audit-list";
import { api } from "@/lib/api";
import type { AuditEntry, Page } from "@/types/api";

export default function AuditPage() {
  const [filters, setFilters] = useState({ action: "", date_from: "", date_to: "", page: 1 });
  const params = new URLSearchParams(
    Object.entries(filters).flatMap(([key, value]) => (value ? [[key, String(value)]] : [])),
  );
  const query = useQuery({
    queryKey: ["audit", params.toString()],
    queryFn: () => api<Page<AuditEntry>>(`audit/?${params}`),
    placeholderData: keepPreviousData,
  });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });

  return (
    <>
      <PageHeader title="Amallar tarixi" />
      <div className="filters mb-5 grid gap-3 sm:grid-cols-3">
        <SelectField label="Amal" value={filters.action} onChange={(e) => set({ action: e.target.value })}>
          <option value="">Barchasi</option>
          {Object.entries(actionLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField label="Sanadan" type="date" value={filters.date_from} onChange={(e) => set({ date_from: e.target.value })} />
        <TextField label="Sanagacha" type="date" value={filters.date_to} onChange={(e) => set({ date_to: e.target.value })} />
      </div>
      <DataState query={query} empty={query.data?.count === 0 && "Bu filtr bo'yicha amal topilmadi."}>
        <AuditList entries={query.data?.results ?? []} />
        <Pager data={query.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>
    </>
  );
}
