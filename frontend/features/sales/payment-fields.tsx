"use client";

import { Banknote, Building2, CreditCard } from "lucide-react";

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

const methodIcons: Record<Method, typeof Banknote> = {
  cash: Banknote,
  card: CreditCard,
  bank: Building2,
};

/** 1 bosishda to'liq to'lash yoki aralash (Naqd + Karta / Qarz) to'lov. */
export function PaymentFields({ total, value, onChange }: { total: number; value: PaymentState; onChange: (value: PaymentState) => void }) {
  const canCredit = useCan("sale.credit");
  const rest = cents(total - paidOf(value));
  const setAmount = (method: Method, amount: string) => onChange({ ...value, amounts: { ...value.amounts, [method]: amount } });
  const payFull = (method: Method) =>
    onChange({
      ...value,
      amounts: { cash: "", card: "", bank: "", [method]: total > 0 ? String(total) : "" },
    });

  return (
    <div className="space-y-3.5">
      {/* 1 bosishda to'liq to'lov tugmalari */}
      {total > 0 && (
        <div>
          <p className="mb-2 text-xs font-bold tracking-wide text-muted uppercase">Tezkor to&apos;lov (1 bosishda)</p>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(methods) as Method[]).map((method) => {
              const Icon = methodIcons[method];
              const isFull = Number(value.amounts[method] || 0) === total && rest === 0;
              return (
                <button
                  key={method}
                  type="button"
                  onClick={() => payFull(method)}
                  className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-control border px-2 py-2 text-xs font-bold transition-all ${
                    isFull
                      ? "border-brand bg-brand text-white shadow-xs"
                      : "border-line bg-canvas text-ink hover:border-edge hover:bg-subtle"
                  }`}
                >
                  <Icon size={16} aria-hidden />
                  <span className="truncate">{methods[method]}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Aralash to'lov maydonlari */}
      <div className="space-y-2.5">
        {(Object.keys(methods) as Method[]).map((method) => (
          <div key={method} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField
                label={`${methods[method]}, so'm`}
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                placeholder="0"
                value={value.amounts[method]}
                onChange={(event) => setAmount(method, event.target.value)}
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="min-h-11 rounded-control"
              disabled={rest <= 0}
              aria-label={`Qolganini to'liq: ${methods[method]}`}
              onClick={() => setAmount(method, String(cents(Number(value.amounts[method] || 0) + rest)))}
            >
              Qolgani
            </Button>
          </div>
        ))}
      </div>

      {rest > 0 && (
        <p className="text-xs font-medium">
          To&apos;lanmagan: <b className="text-danger tabular-nums">{formatMoney(rest)}</b>
          {!canCredit && <span className="block text-muted">Qarzga sotish ruxsatingiz yo&apos;q, to&apos;liq to&apos;lov kerak.</span>}
        </p>
      )}
      {rest < 0 && (
        <p className="text-xs font-medium">
          Ortiqcha: <b className="text-danger tabular-nums">{formatMoney(-rest)}</b>. Qaytim bering va summani to&apos;g&apos;rilang.
        </p>
      )}
      {rest > 0 && canCredit && (
        <TextField label="Qarz muddati" type="date" required min={today()} value={value.due_date} onChange={(event) => onChange({ ...value, due_date: event.target.value })} hint="Qarzga sotuvda xaridor ham majburiy" />
      )}
    </div>
  );
}
