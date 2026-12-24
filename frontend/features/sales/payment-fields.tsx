"use client";

import { Button, TextField } from "@/components/ui";
import { useCan } from "@/features/auth/auth-provider";
import { methods } from "@/features/finance/money";
import { cents, formatMoney, today } from "@/lib/format";
import type { Method } from "@/types/api";

export interface PaymentState {
  amounts: Record<Method, string>;
  due_date: string;
}

export const noPayment: PaymentState = { amounts: { cash: "", card: "", bank: "" }, due_date: "" };

export const paidOf = ({ amounts }: PaymentState) => cents(Object.values(amounts).reduce((sum, value) => sum + Number(value || 0), 0));

export const paymentBody = (state: PaymentState, total: number) => ({
  payments: Object.entries(state.amounts).filter(([, amount]) => Number(amount) > 0).map(([method, amount]) => ({ method, amount })),
  due_date: paidOf(state) < total ? state.due_date || null : null,
});

/** Aralash to'lov: har usulga alohida summa. Yetmagani qarz bo'ladi. */
export function PaymentFields({ total, value, onChange }: { total: number; value: PaymentState; onChange: (value: PaymentState) => void }) {
  const canCredit = useCan("sale.credit");
  const rest = cents(total - paidOf(value));
  const setAmount = (method: Method, amount: string) => onChange({ ...value, amounts: { ...value.amounts, [method]: amount } });
  return (
    <div className="space-y-3">
      {(Object.keys(methods) as Method[]).map((method) => (
        <div key={method} className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <TextField label={`${methods[method]}, so'm`} type="number" min={0} step="any" inputMode="decimal" value={value.amounts[method]} onChange={(event) => setAmount(method, event.target.value)} />
          </div>
          <Button variant="secondary" disabled={rest <= 0} aria-label={`Qolganini to'liq: ${methods[method]}`} onClick={() => setAmount(method, String(cents(Number(value.amounts[method] || 0) + rest)))}>To&apos;liq</Button>
        </div>
      ))}
      {rest > 0 && (
        <p className="text-sm">
          To&apos;lanmagan: <b className="text-danger tabular-nums">{formatMoney(rest)}</b>
          {!canCredit && <span className="block text-muted">Qarzga sotish ruxsatingiz yo&apos;q, to&apos;liq to&apos;lov kerak.</span>}
        </p>
      )}
      {rest < 0 && <p className="text-sm">Ortiqcha: <b className="text-danger tabular-nums">{formatMoney(-rest)}</b>. Xaridorga qaytim bering va summani to&apos;g&apos;rilang.</p>}
      {rest > 0 && canCredit && (
        <TextField label="Qarz muddati" type="date" required min={today()} value={value.due_date} onChange={(event) => onChange({ ...value, due_date: event.target.value })} hint="Qarzga sotuvda xaridor ham majburiy" />
      )}
    </div>
  );
}
