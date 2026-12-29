"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Alert, Badge, Button, DataState, Modal, PageHeader, Pager, SelectField, Table, TextField } from "@/components/ui";
import { useCan } from "@/features/auth/auth-provider";
import { SectionReport } from "@/features/reports/section-report";
import { api, ApiError, query as toQuery } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { Page, Transfer } from "@/types/api";

import { todoLabels, transferStatuses, useTransferPlaces } from "./use-transfers";

function CreateDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const places = useTransferPlaces();
  const own = places.data?.filter((place) => place.is_own) ?? [];
  const [picked, setPicked] = useState<{ source?: string; destination?: string }>({});
  const source = picked.source ?? "";
  // Ko'pincha xodim o'z omboriga so'raydi.
  const destination = picked.destination ?? (own.length === 1 ? String(own[0].id) : "");
  const isOwn = (id: string) => own.some((place) => String(place.id) === id);
  const foreign = Boolean(source && destination && !isOwn(source) && !isOwn(destination));
  const create = useMutation({
    mutationFn: () => api<Transfer>("transfers/", { method: "POST", body: { source, destination, items: [] } }),
    onSuccess: (transfer) => {
      queryClient.invalidateQueries({ queryKey: ["transfers"] });
      router.push(`/erp/transfers/${transfer.id}`);
    },
  });
  const error = create.error instanceof ApiError ? create.error : null;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!foreign) create.mutate();
  }
  const options = (except: string) =>
    places.data?.filter((place) => String(place.id) !== except).map((place) => (
      <option key={place.id} value={place.id}>{place.label}{place.is_own ? "" : " (boshqa filial)"}</option>
    ));
  return (
    <Modal title="Yangi ko'chirish" onClose={onClose}>
      <form method="post" onSubmit={submit} className="space-y-4">
        {(create.error ?? places.error) && <Alert>{error?.field("non_field_errors") ?? (create.error ?? places.error)?.message}</Alert>}
        <SelectField label="Qayerdan" name="source" required value={source} onChange={(e) => setPicked({ ...picked, source: e.target.value })} error={error?.field("source")}>
          <option value="" disabled>Tanlang</option>
          {options(destination)}
        </SelectField>
        <SelectField
          label="Qayerga"
          name="destination"
          required
          value={destination}
          onChange={(e) => setPicked({ ...picked, destination: e.target.value })}
          error={foreign ? "Omborlardan bittasi sizniki bo'lishi kerak" : error?.field("destination")}
        >
          <option value="" disabled>Tanlang</option>
          {options(source)}
        </SelectField>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button type="submit" loading={create.isPending}>Davom etish</Button>
        </div>
      </form>
    </Modal>
  );
}

export function TransferList() {
  const canRequest = useCan("transfer.request");
  const [creating, setCreating] = useState(false);
  const [filters, setFilters] = useState({
    number: "", status: "", source: "", destination: "", todo: useSearchParams().get("todo") ?? "", page: 1,
  });
  const places = useTransferPlaces();
  const params = toQuery(filters);
  const query = useQuery({
    queryKey: ["transfers", params],
    queryFn: () => api<Page<Transfer>>(`transfers/?${params}`),
    placeholderData: keepPreviousData,
  });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });
  const placeOptions = places.data?.map((place) => <option key={place.id} value={place.id}>{place.label}</option>);

  return (
    <>
      <PageHeader title="Ko'chirish" action={canRequest && <Button onClick={() => setCreating(true)}><Plus size={18} /> Yangi ko&apos;chirish</Button>} />
      <SectionReport code="transfers" />
      <div className="filters mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <TextField label="Hujjat raqami" type="search" value={filters.number} onChange={(e) => set({ number: e.target.value })} />
        <SelectField label="Navbatdagi ish" value={filters.todo} onChange={(e) => set({ todo: e.target.value })}>
          <option value="">Barchasi</option>
          {Object.entries(todoLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </SelectField>
        <SelectField label="Holati" value={filters.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Barchasi</option>
          {Object.entries(transferStatuses).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
        </SelectField>
        <SelectField label="Qayerdan" value={filters.source} onChange={(e) => set({ source: e.target.value })}>
          <option value="">Barchasi</option>
          {placeOptions}
        </SelectField>
        <SelectField label="Qayerga" value={filters.destination} onChange={(e) => set({ destination: e.target.value })}>
          <option value="">Barchasi</option>
          {placeOptions}
        </SelectField>
      </div>
      <DataState query={query} empty={query.data?.count === 0 && "Ko'chirish topilmadi."}>
        {/* Mobile Transfer Cards */}
        <ul className="space-y-3 sm:hidden">
          {query.data?.results.map((transfer) => {
            const status = transferStatuses[transfer.status];
            const unresolved = transfer.items.some((item) => item.difference && !item.resolution);
            return (
              <li key={transfer.id}>
                <Link href={`/erp/transfers/${transfer.id}`} className="glass block rounded-card p-4 transition-colors hover:border-edge">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-extrabold">{transfer.number}</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      <Badge tone={status.tone} dot>{status.label}</Badge>
                      {unresolved && <Badge tone="danger">Farq bor</Badge>}
                    </div>
                  </div>
                  <p className="mt-2 text-sm font-semibold">
                    {transfer.source_name} <span className="text-muted">→</span> {transfer.destination_name}
                  </p>
                  <div className="mt-2.5 flex items-center justify-between border-t border-line/70 pt-2 text-xs text-muted">
                    <span>{transfer.items.length} xil • {transfer.created_by_name}</span>
                    <span className="tabular-nums">{formatDateTime(transfer.created_at)}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="hidden sm:block">
          <Table head={["Raqam", "Holati", "Qayerdan", "Qayerga", "Mahsulot", "Yaratdi", "Sana"]}>
            {query.data?.results.map((transfer) => {
              const status = transferStatuses[transfer.status];
              const unresolved = transfer.items.some((item) => item.difference && !item.resolution);
              return (
                <tr key={transfer.id}>
                  <td className="whitespace-nowrap"><Link href={`/erp/transfers/${transfer.id}`} className="font-semibold hover:text-accent">{transfer.number}</Link></td>
                  <td>
                    <Badge tone={status.tone} dot>{status.label}</Badge>
                    {unresolved && <span className="mt-1 block"><Badge tone="danger">Farq bor</Badge></span>}
                  </td>
                  <td className="min-w-36">{transfer.source_name}</td>
                  <td className="min-w-36">{transfer.destination_name}</td>
                  <td className="whitespace-nowrap tabular-nums">{transfer.items.length} xil</td>
                  <td>{transfer.created_by_name}</td>
                  <td className="whitespace-nowrap tabular-nums">{formatDateTime(transfer.created_at)}</td>
                </tr>
              );
            })}
          </Table>
        </div>
        <Pager data={query.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
    </>
  );
}
