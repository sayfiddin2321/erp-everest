"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";

import { Alert, Badge, Button, DataState, PageHeader, Pager, SelectField, Table, TextField } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { BranchSelect, expenseCategories, methods, MethodSelect, moneyKeys, useBranches } from "@/features/finance/money";
import { MoneyDialog } from "@/features/finance/money-dialog";
import { ReverseDialog } from "@/features/inventory/document-page";
import { SectionReport } from "@/features/reports/section-report";
import { api, query as toQuery } from "@/lib/api";
import { formatDate, formatMoney, today } from "@/lib/format";
import type { Expense, Page } from "@/types/api";

export default function ExpensesPage() {
  const queryClient = useQueryClient();
  const isAdmin = useAuth().user?.role === "super_admin";
  const branches = useBranches();
  const [creating, setCreating] = useState(false);
  const [reversing, setReversing] = useState<Expense | null>(null);
  const [filters, setFilters] = useState({ branch: "", category: "", date_from: "", date_to: "", page: 1 });
  const params = toQuery(filters);
  const query = useQuery({ queryKey: ["expenses", params], queryFn: () => api<Page<Expense>>(`expenses/?${params}`), placeholderData: keepPreviousData });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });
  const reverse = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => api(`expenses/${id}/reverse/`, { method: "POST", body: { reason } }),
    onSuccess: () => {
      for (const key of moneyKeys) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const categories = Object.entries(expenseCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>);
  return (
    <>
      <PageHeader
        title="Xarajatlar"
        subtitle="Ijara, maosh, reklama va boshqa operatsion xarajatlar hisobi"
        action={<Button className="rounded-full px-5" onClick={() => setCreating(true)}><Plus size={18} /> Xarajat kiritish</Button>}
      />
      <SectionReport code="expenses" />
      <div className="glass mb-5 rounded-panel p-4">
        <div className="filters grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SelectField label="Filial" value={filters.branch} onChange={(e) => set({ branch: e.target.value })}>
            <option value="">Barchasi</option>
            {branches.data?.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </SelectField>
          <SelectField label="Turi" value={filters.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="">Barchasi</option>
            {categories}
          </SelectField>
          <TextField label="Sanadan" type="date" value={filters.date_from} onChange={(e) => set({ date_from: e.target.value })} />
          <TextField label="Sanagacha" type="date" value={filters.date_to} onChange={(e) => set({ date_to: e.target.value })} />
        </div>
      </div>
      {reverse.error && <div className="mb-4"><Alert>{reverse.error.message}</Alert></div>}
      <DataState query={query} empty={query.data?.count === 0 && "Xarajat topilmadi."}>
        <ul className="space-y-3 sm:hidden">
          {query.data?.results.map((expense) => (
            <li key={expense.id} className={`glass rounded-card p-4 text-sm ${expense.reversed_at ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <b className="font-bold">{expenseCategories[expense.category]}</b>
                  <span className="block text-xs text-muted">{expense.branch_name} • {methods[expense.method]}</span>
                </div>
                <span className={`font-extrabold whitespace-nowrap tabular-nums ${expense.reversed_at ? "line-through" : ""}`}>{formatMoney(expense.amount)}</span>
              </div>
              {expense.note && <p className="mt-1.5 text-xs text-muted">{expense.note}</p>}
              <div className="mt-2.5 flex items-center justify-between border-t border-line/70 pt-2 text-xs text-muted">
                <span className="tabular-nums">{formatDate(expense.date)} • {expense.created_by_name}</span>
                {expense.reversed_at ? <Badge tone="danger">Storno</Badge> : isAdmin && <Button variant="ghost" size="sm" onClick={() => setReversing(expense)}>Storno</Button>}
              </div>
            </li>
          ))}
        </ul>

        <div className="hidden sm:block">
          <Table head={["Sana", "Turi", "Summa", "Filial", "Izoh", "Kiritdi", <span key="x" className="sr-only">Amallar</span>]}>
            {query.data?.results.map((expense) => (
              <tr key={expense.id} className={expense.reversed_at ? "text-muted" : ""}>
                <td className="whitespace-nowrap text-xs tabular-nums">{formatDate(expense.date)}</td>
                <td className="font-bold">{expenseCategories[expense.category]}</td>
                <td className={`whitespace-nowrap font-bold tabular-nums ${expense.reversed_at ? "line-through" : ""}`}>{formatMoney(expense.amount)}</td>
                <td className="min-w-32">{expense.branch_name}, {methods[expense.method].toLowerCase()}</td>
                <td className="min-w-32 text-muted">{expense.note}</td>
                <td>{expense.created_by_name}</td>
                <td className="min-w-28 text-right">
                  {expense.reversed_at ? <><Badge tone="danger">Storno</Badge> <span className="text-xs">{expense.reversal_reason}</span></> : isAdmin && <Button variant="ghost" size="sm" onClick={() => setReversing(expense)}>Storno</Button>}
                </td>
              </tr>
            ))}
          </Table>
        </div>
        <Pager data={query.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>
      {creating && (
        <MoneyDialog title="Xarajat kiritish" path="expenses/" submitLabel="Saqlash" onClose={() => setCreating(false)}>
          {(error) => (
            <>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <SelectField label="Turi" name="category" required defaultValue="" error={error?.field("category")}><option value="" disabled>Tanlang</option>{categories}</SelectField>
                <TextField label="Summa, so'm" name="amount" type="number" required min={1} step="any" error={error?.field("amount")} />
                <BranchSelect error={error?.field("branch")} />
                <MethodSelect label="Qaysi hisobdan" />
                <TextField label="Sana" name="date" type="date" required max={today()} defaultValue={today()} hint="Foyda shu sana bo'yicha hisoblanadi" error={error?.field("date")} />
              </div>
              <TextField label="Izoh" name="note" maxLength={255} error={error?.field("note")} />
              <p className="text-xs text-muted">Kirim hujjatida yozilgan transportni bu yerga qayta kiritmang, u tannarxda hisoblangan.</p>
            </>
          )}
        </MoneyDialog>
      )}
      {reversing && <ReverseDialog text="Pul hisobga qaytadi va xarajat foyda hisobidan chiqadi. Yozuv tarixda qoladi." onClose={() => setReversing(null)} onSubmit={(reason) => { reverse.mutate({ id: reversing.id, reason }); setReversing(null); }} />}
    </>
  );
}
