"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Badge, Button, DataState, PageHeader, Pager, SelectField, Table, TextField } from "@/components/ui";
import { BranchSelect, entryKinds, methods, MethodSelect } from "@/features/finance/money";
import { MoneyDialog } from "@/features/finance/money-dialog";
import { SectionReport } from "@/features/reports/section-report";
import { api, query as toQuery } from "@/lib/api";
import { cents, formatDateTime, formatMoney } from "@/lib/format";
import type { BranchCash, Method, MoneyEntry, Page } from "@/types/api";

type Dialog = "deposit" | "withdraw" | "move" | { close: BranchCash } | null;

export default function CashPage() {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [filters, setFilters] = useState({ branch: "", method: "", kind: "", date_from: "", date_to: "", page: 1 });
  const balances = useQuery({ queryKey: ["cash", "balances"], queryFn: () => api<BranchCash[]>("cash/balances/") });
  const params = toQuery(filters);
  const entries = useQuery({ queryKey: ["cash", params], queryFn: () => api<Page<MoneyEntry>>(`cash/?${params}`), placeholderData: keepPreviousData });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });
  const close = () => setDialog(null);
  return (
    <>
      <PageHeader
        title="Kassa"
        subtitle="Filiallar kesimida naqd, terminal va hisob-raqam qoldiqlari"
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" className="rounded-full" onClick={() => setDialog("move")}>O&apos;tkazish</Button>
            <Button variant="secondary" className="rounded-full" onClick={() => setDialog("withdraw")}>Pul olish</Button>
            <Button className="rounded-full px-5" onClick={() => setDialog("deposit")}>Pul kiritish</Button>
          </div>
        }
      />
      <SectionReport code="cash" />
      <DataState query={balances}>
        <Table head={["Filial", ...Object.values(methods), "Kassa yopilgan", <span key="x" className="sr-only">Amallar</span>]}>
          {balances.data?.map((row) => (
            <tr key={row.branch}>
              <td className="font-bold">{row.branch_name}</td>
              {(Object.keys(methods) as Method[]).map((method) => <td key={method} className="whitespace-nowrap font-semibold tabular-nums">{formatMoney(row[method])}</td>)}
              <td className="whitespace-nowrap text-xs text-muted tabular-nums">{row.closed_at ? formatDateTime(row.closed_at) : "Hali yopilmagan"}</td>
              <td className="text-right"><Button variant="secondary" size="sm" className="rounded-full whitespace-nowrap" onClick={() => setDialog({ close: row })}>Kassani yopish</Button></td>
            </tr>
          ))}
        </Table>
      </DataState>

      <h2 className="mt-8 mb-3 text-lg font-extrabold">Pul harakatlari</h2>
      <div className="glass mb-5 rounded-panel p-4">
        <div className="filters grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <SelectField label="Filial" value={filters.branch} onChange={(e) => set({ branch: e.target.value })}>
            <option value="">Barchasi</option>
            {balances.data?.map((row) => <option key={row.branch} value={row.branch}>{row.branch_name}</option>)}
          </SelectField>
          <SelectField label="Hisob" value={filters.method} onChange={(e) => set({ method: e.target.value })}>
            <option value="">Barchasi</option>
            {Object.entries(methods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <SelectField label="Turi" value={filters.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="">Barchasi</option>
            {Object.entries(entryKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <TextField label="Sanadan" type="date" value={filters.date_from} onChange={(e) => set({ date_from: e.target.value })} />
          <TextField label="Sanagacha" type="date" value={filters.date_to} onChange={(e) => set({ date_to: e.target.value })} />
        </div>
      </div>
      <DataState query={entries} empty={entries.data?.count === 0 && "Pul harakati yo'q."}>
        <ul className="space-y-3 sm:hidden">
          {entries.data?.results.map((entry) => (
            <li key={entry.id} className="glass rounded-card p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <b className="font-bold">{entryKinds[entry.kind]}</b>
                  {entry.is_reversal && <span className="ml-1.5"><Badge tone="danger">Storno</Badge></span>}
                  <span className="block text-xs text-muted">{entry.branch_name} • {methods[entry.method]}</span>
                </div>
                <span className={`font-extrabold whitespace-nowrap tabular-nums ${Number(entry.amount) > 0 ? "text-success" : "text-danger"}`}>
                  {Number(entry.amount) > 0 && "+"}{formatMoney(entry.amount)}
                </span>
              </div>
              {entry.note && <p className="mt-1.5 text-xs text-muted">{entry.note}</p>}
              <div className="mt-2.5 flex justify-between border-t border-line/70 pt-2 text-xs text-muted tabular-nums">
                <span>{formatDateTime(entry.created_at)}</span>
                <span>Qoldiq: <b className="text-ink">{formatMoney(entry.balance_after)}</b></span>
              </div>
            </li>
          ))}
        </ul>

        <div className="hidden sm:block">
          <Table head={["Sana", "Turi", "Summa", "Qoldi", "Hisob", "Izoh", "Kim"]}>
            {entries.data?.results.map((entry) => (
              <tr key={entry.id}>
                <td className="whitespace-nowrap text-xs tabular-nums">{formatDateTime(entry.created_at)}</td>
                <td className="min-w-32 font-semibold">{entryKinds[entry.kind]}{entry.is_reversal && <> <Badge tone="danger">Storno</Badge></>}<span className="block text-xs font-normal text-muted">{entry.document_number}</span></td>
                <td className={`whitespace-nowrap font-extrabold tabular-nums ${Number(entry.amount) > 0 ? "text-success" : "text-danger"}`}>{Number(entry.amount) > 0 && "+"}{formatMoney(entry.amount)}</td>
                <td className="whitespace-nowrap tabular-nums">{formatMoney(entry.balance_after)}</td>
                <td className="min-w-32">{entry.branch_name}, {methods[entry.method].toLowerCase()}</td>
                <td className="min-w-32 text-muted">{entry.note}</td>
                <td>{entry.actor_name}</td>
              </tr>
            ))}
          </Table>
        </div>
        <Pager data={entries.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>

      {(dialog === "deposit" || dialog === "withdraw") && (
        <MoneyDialog title={dialog === "deposit" ? "Pul kiritish" : "Pul olish"} path="cash/operation/" submitLabel="Saqlash" extra={{ kind: dialog }} onClose={close}>
          {(error) => (
            <>
              <div className="grid gap-4 sm:grid-cols-2"><BranchSelect error={error?.field("branch")} /><MethodSelect /></div>
              <TextField label="Summa, so'm" name="amount" type="number" required min={1} step="any" error={error?.field("amount")} />
              <TextField label="Sabab" name="note" required maxLength={255} placeholder={dialog === "deposit" ? "Masalan: boshlang'ich qoldiq" : "Masalan: direktorga topshirildi"} />
              {dialog === "withdraw" && <p className="text-xs text-muted">Xarajat bo&apos;lsa, &quot;Xarajatlar&quot; bo&apos;limida kiriting. Bu yerda olingan pul foydani kamaytirmaydi.</p>}
            </>
          )}
        </MoneyDialog>
      )}
      {dialog === "move" && (
        <MoneyDialog title="Hisoblar orasida o'tkazish" path="cash/move/" submitLabel="O'tkazish" onClose={close}>
          {(error) => (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <BranchSelect label="Qaysi filialdan" />
                <MethodSelect label="Qaysi hisobdan" />
                <BranchSelect label="Qaysi filialga" name="to_branch" error={error?.field("to_branch")} />
                <MethodSelect label="Qaysi hisobga" name="to_method" defaultValue="bank" error={error?.field("to_method")} />
              </div>
              <TextField label="Summa, so'm" name="amount" type="number" required min={1} step="any" error={error?.field("amount")} />
              <TextField label="Izoh" name="note" maxLength={255} />
            </>
          )}
        </MoneyDialog>
      )}
      {dialog && typeof dialog === "object" && <CloseDialog row={dialog.close} onClose={close} />}
    </>
  );
}

function CloseDialog({ row, onClose }: { row: BranchCash; onClose: () => void }) {
  const [actual, setActual] = useState("");
  const difference = cents(Number(actual) - Number(row.cash));
  return (
    <MoneyDialog title={`Kassani yopish: ${row.branch_name}`} path="cash/close/" submitLabel="Kassani yopish" extra={{ branch: row.branch, expected: row.cash }} onClose={onClose}>
      {(error) => (
        <>
          <p>Tizim bo&apos;yicha naqd pul: <b className="tabular-nums">{formatMoney(row.cash)}</b></p>
          <TextField label="Sanalgan naqd pul, so'm" name="actual" type="number" required min={0} step="any" value={actual} onChange={(event) => setActual(event.target.value)} error={error?.field("actual")} />
          {actual !== "" && <p className="text-sm">Farq: <b className={difference < 0 ? "text-danger" : "text-success"}>{difference === 0 ? "yo'q" : formatMoney(difference)}</b></p>}
          <TextField label={difference && actual !== "" ? "Farq sababi" : "Izoh"} name="note" maxLength={255} required={actual !== "" && difference !== 0} error={error?.field("note")} />
        </>
      )}
    </MoneyDialog>
  );
}
