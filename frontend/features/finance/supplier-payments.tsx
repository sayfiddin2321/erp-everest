"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Alert, Badge, Button, DataState, Modal, TextField } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { ReverseDialog } from "@/features/inventory/document-page";
import { api } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { MoneyDocument, Page, Supplier } from "@/types/api";

import { BranchSelect, methods, MethodSelect, moneyKeys } from "./money";
import { MoneyDialog } from "./money-dialog";

export function SupplierPayments({ supplier, onClose }: { supplier: Supplier; onClose: () => void }) {
  const queryClient = useQueryClient();
  const isAdmin = useAuth().user?.role === "super_admin";
  const [paying, setPaying] = useState(false);
  const [reversing, setReversing] = useState<number | null>(null);
  const query = useQuery({
    queryKey: ["supplier-payments", supplier.id],
    queryFn: () => api<Page<MoneyDocument>>(`supplier-payments/?supplier=${supplier.id}&page_size=50`),
  });
  const reverse = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => api(`supplier-payments/${id}/reverse/`, { method: "POST", body: { reason } }),
    onSuccess: () => {
      for (const key of moneyKeys) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  if (paying) {
    return (
      <MoneyDialog title={`To'lov: ${supplier.name}`} path="supplier-payments/" submitLabel="To'lash" extra={{ supplier: supplier.id }} onClose={() => setPaying(false)}>
        {(error) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <BranchSelect label="Qaysi filial hisobidan" error={error?.field("branch")} />
              <MethodSelect />
            </div>
            <TextField label="Summa, so'm" name="amount" type="number" min={1} step="any" required error={error?.field("amount")} />
            <TextField label="Izoh" name="note" maxLength={255} />
          </>
        )}
      </MoneyDialog>
    );
  }
  if (reversing) {
    return <ReverseDialog text="Pul hisobga qaytadi, qarz tiklanadi. To'lov tarixda qoladi." onClose={() => setReversing(null)} onSubmit={(reason) => { reverse.mutate({ id: reversing, reason }); setReversing(null); }} />;
  }
  return (
    <Modal title={`${supplier.name}: to'lovlar`} onClose={onClose}>
      <div className="space-y-4">
        {reverse.error && <Alert>{reverse.error.message}</Alert>}
        <p className="text-sm text-muted">Qarz tasdiqlangan kirimlar summasidan (transporti bilan) hisoblanadi.</p>
        <Button onClick={() => setPaying(true)}>Yangi to&apos;lov</Button>
        <DataState query={query} empty={query.data?.count === 0 && "Hali to'lov qilinmagan."}>
          <ul className="divide-y divide-line text-sm">
            {query.data?.results.map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <span className="text-muted tabular-nums">{formatDateTime(payment.created_at)}</span>
                <b className="tabular-nums">{formatMoney(payment.amount)}</b>
                <span>{payment.branch_name}, {methods[payment.method]}</span>
                {payment.note && <span className="text-muted">{payment.note}</span>}
                {payment.reversed_at ? <Badge tone="danger">Storno qilingan</Badge> : isAdmin && <Button variant="ghost" className="ml-auto" onClick={() => setReversing(payment.id)}>Storno</Button>}
              </li>
            ))}
          </ul>
        </DataState>
      </div>
    </Modal>
  );
}
