"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Plus, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Alert, Badge, Button, DataState, Modal, PageHeader, Table, TextField } from "@/components/ui";
import { confirmThen } from "@/components/ui/confirm";
import { useAuth, useCan } from "@/features/auth/auth-provider";
import { methods, MethodSelect, moneyKeys } from "@/features/finance/money";
import { MoneyDialog } from "@/features/finance/money-dialog";
import { Cell, Info, ReverseDialog } from "@/features/inventory/document-page";
import { api, ApiError, newKey } from "@/lib/api";
import { cents, formatDate, formatDateTime, formatMoney } from "@/lib/format";
import type { SaleDetail } from "@/types/api";

import { CustomerPicker, type PickedCustomer } from "./customer";
import { noPayment, PaymentFields, paidOf, paymentBody } from "./payment-fields";
import { ReceiptModal } from "./receipt";
import { saleStatuses } from "./use-sales";

export function SalePage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ["sale", id], queryFn: () => api<SaleDetail>(`sales/${id}/`) });
  return <DataState query={query}>{query.data && <Details sale={query.data} />}</DataState>;
}

function Details({ sale }: { sale: SaleDetail }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === "super_admin";
  const canRefund = useCan("sale.refund");
  const [dialog, setDialog] = useState<"pay" | "return" | "reject" | "complete" | "receipt" | { payment: number } | null>(null);
  const path = `sales/${sale.id}/`;
  const action = useMutation({
    mutationFn: ({ name, body }: { name: string; body?: object }) => api(`${path}${name}/`, { method: "POST", body }),
    onSuccess: () => {
      for (const key of moneyKeys) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const run = (name: string, body?: object) => action.mutate({ name, body });
  const close = () => setDialog(null);
  const status = saleStatuses[sale.status];
  const done = sale.status === "completed";
  const open = sale.status === "pending" || sale.status === "approved";
  const returnable = sale.items.some((item) => item.quantity > item.returned_quantity);
  const seesCost = done && sale.cost !== undefined;
  const wasReturned = Number(sale.returned_total) > 0;

  return (
    <>
      <PageHeader
        title={`Sotuv ${sale.number}`}
        action={
          <div className="flex flex-wrap gap-2">
            {open && (isAdmin || sale.created_by === user?.id) && <Button variant="ghost" disabled={action.isPending} onClick={() => confirmThen("Sotuv bekor qilinsinmi?", () => run("cancel"))}>Bekor qilish</Button>}
            {sale.status === "pending" && isAdmin && (
              <>
                <Button variant="secondary" disabled={action.isPending} onClick={() => setDialog("reject")}>Rad etish</Button>
                <Button loading={action.isPending} onClick={() => run("decide", { approved: true })}>Chegirmani tasdiqlash</Button>
              </>
            )}
            {sale.status === "approved" && <Button onClick={() => setDialog("complete")}>To&apos;lovni qabul qilish</Button>}
            {done && (
              <Button variant="secondary" className="rounded-full px-4" onClick={() => setDialog("receipt")}>
                <Printer size={16} aria-hidden /> Chek chiqarish
              </Button>
            )}
            {done && canRefund && returnable && <Button variant="secondary" className="rounded-full" onClick={() => setDialog("return")}>Mahsulotni qaytarish</Button>}
            {Number(sale.debt) > 0 && <Button className="rounded-full px-5" onClick={() => setDialog("pay")}>Qarz to&apos;lovi</Button>}
          </div>
        }
      />
      <div className="space-y-5">
        {action.error && <Alert>{action.error instanceof ApiError ? action.error.detail : action.error.message}</Alert>}
        {done && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-success/25 bg-success-soft px-4 py-3.5 text-sm">
            <span className="flex items-center gap-2 font-bold text-success">
              <CheckCircle2 size={18} aria-hidden />
              Sotuv rasmiylashtirildi — mijozga chek chiqarib berishingiz mumkin.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" className="rounded-full px-4" onClick={() => setDialog("receipt")}>
                <Printer size={15} aria-hidden /> Chek chiqarish
              </Button>
              <Link
                href="/erp/sales/new"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-extrabold text-ink transition-colors hover:border-edge hover:bg-subtle"
              >
                <Plus size={14} aria-hidden /> Yangi sotuv
              </Link>
            </div>
          </div>
        )}
        <section className="glass rounded-card p-6">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
            <Info label="Holati"><Badge tone={status.tone}>{status.label}</Badge></Info>
            <Info label="Ombor">{sale.warehouse_name}</Info>
            <Info label="Sotuvchi">{sale.created_by_name}, {formatDateTime(sale.completed_at ?? sale.created_at)}</Info>
            <Info label="Xaridor">{sale.customer_name ? `${sale.customer_name}, ${sale.customer_phone}` : "Ko'rsatilmagan"}</Info>
            {Number(sale.discount) > 0 && <Info label="Chegirma">{formatMoney(sale.discount)} ({((Number(sale.discount) / Number(sale.subtotal)) * 100).toFixed(1)}%)</Info>}
            {sale.decided_by_name && <Info label="Chegirma qarori">{sale.decided_by_name}{sale.decision_note && `: ${sale.decision_note}`}</Info>}
            {sale.order && <Info label="Onlayn buyurtma"><Link href={`/erp/orders/${sale.order}`} className="text-accent">Buyurtmani ochish</Link></Info>}
            {sale.note && <Info label="Izoh">{sale.note}</Info>}
          </dl>
          <dl className="mt-5 grid gap-x-6 gap-y-3 border-t border-line pt-5 text-sm sm:grid-cols-2 xl:grid-cols-4">
            <Info label="Jami">{formatMoney(sale.total)}</Info>
            {Number(sale.service_fee) > 0 && <Info label="Shundan yetkazish va yig'ish">{formatMoney(sale.service_fee)}</Info>}
            {wasReturned && <Info label="Qaytarilgan mahsulot">{formatMoney(sale.returned_total)}</Info>}
            {done && <Info label="To'langan">{formatMoney(sale.paid)}</Info>}
            {Number(sale.debt) > 0 && (
              <Info label="Qarz">
                <span className="text-danger">{formatMoney(sale.debt)}</span>
                {sale.due_date && <span className="block font-normal">{formatDate(sale.due_date)} gacha{sale.is_overdue && <> <Badge tone="danger">Muddati o&apos;tgan</Badge></>}</span>}
              </Info>
            )}
            {seesCost && <Info label="Yalpi foyda">{formatMoney(sale.profit ?? 0)}</Info>}
            {sale.net_profit !== null && <Info label="Sof foyda (taxminiy)">{formatMoney(sale.net_profit)}</Info>}
          </dl>
        </section>

        <Table head={["Mahsulot", "Miqdor", "Narxi", "Summa", ...(wasReturned ? ["Qaytgan"] : []), ...(seesCost ? ["Tannarx"] : [])]}>
          {sale.items.map((item) => (
            <tr key={item.id}>
              <td className="min-w-48"><span className="font-semibold">{item.variant_name}</span><span className="block text-muted">{item.sku}</span></td>
              <td className="tabular-nums">{item.quantity}</td>
              <td className="whitespace-nowrap tabular-nums">{formatMoney(item.unit_price)}</td>
              <td className="whitespace-nowrap tabular-nums">{formatMoney(item.total)}</td>
              {wasReturned && <td className="tabular-nums">{item.returned_quantity || ""}</td>}
              {seesCost && <td className="whitespace-nowrap tabular-nums">{formatMoney(item.cost ?? 0)}</td>}
            </tr>
          ))}
        </Table>

        {sale.payments.length > 0 && (
          <section className="glass rounded-card p-6">
            <h2 className="text-lg font-bold">To&apos;lovlar</h2>
            <ul className="mt-2 divide-y divide-line text-sm">
              {sale.payments.map((payment) => (
                <li key={payment.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                  <span className="text-muted tabular-nums">{formatDateTime(payment.created_at)}</span>
                  <b className="tabular-nums">{formatMoney(payment.amount)}</b>
                  <span>{methods[payment.method]}, {payment.created_by_name}</span>
                  {payment.reversed_at
                    ? <Badge tone="danger">Storno: {payment.reversal_reason}</Badge>
                    : isAdmin && sale.customer && <Button variant="ghost" className="ml-auto" onClick={() => setDialog({ payment: payment.id })}>Storno</Button>}
                </li>
              ))}
            </ul>
          </section>
        )}
        {sale.returns.length > 0 && (
          <section className="glass rounded-card p-6">
            <h2 className="text-lg font-bold">Qaytarishlar</h2>
            <ul className="mt-2 divide-y divide-line text-sm">
              {sale.returns.map((row) => (
                <li key={row.id} className="py-2.5">
                  <p><b>{row.number}</b>, {formatDateTime(row.created_at)}, {row.created_by_name}</p>
                  <p>{row.items.join("; ")}: {formatMoney(row.total)}. {row.method ? `Xaridorga berildi: ${formatMoney(row.refunded)}, ${methods[row.method].toLowerCase()}` : "Qarzdan ayirildi"}</p>
                  <p className="text-muted">Sabab: {row.reason}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {dialog === "pay" && (
        <MoneyDialog title="Qarz to'lovi" path={`${path}pay/`} submitLabel="Qabul qilish" onClose={close}>
          {(error) => (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Summa, so'm" name="amount" type="number" required min={1} max={Number(sale.debt)} step="any" defaultValue={Number(sale.debt)} error={error?.field("amount")} />
              <MethodSelect label="To'lov usuli" />
            </div>
          )}
        </MoneyDialog>
      )}
      {dialog === "return" && <ReturnDialog sale={sale} onClose={close} />}
      {dialog === "complete" && <CompleteDialog sale={sale} onClose={close} />}
      {dialog === "receipt" && <ReceiptModal sale={sale} onClose={close} />}
      {dialog === "reject" && <RejectDialog onClose={close} onSubmit={(note) => { close(); run("decide", { approved: false, note }); }} />}
      {typeof dialog === "object" && dialog && (
        <ReverseDialog
          text="Pul hisobdan chiqadi va xaridorga qarz bo'lib qaytadi. To'lov tarixda qoladi."
          onClose={close}
          onSubmit={(reason) => { close(); run(`payments/${dialog.payment}/reverse`, { reason }); }}
        />
      )}
    </>
  );
}

function RejectDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState("");
  return (
    <Modal title="Chegirmani rad etish" onClose={onClose}>
      <div className="space-y-4">
        <TextField label="Sabab" maxLength={255} autoFocus value={note} onChange={(event) => setNote(event.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Yopish</Button>
          <Button disabled={!note.trim()} onClick={() => onSubmit(note.trim())}>Rad etish</Button>
        </div>
      </div>
    </Modal>
  );
}

function ReturnDialog({ sale, onClose }: { sale: SaleDetail; onClose: () => void }) {
  const items = sale.items.filter((item) => item.quantity > item.returned_quantity);
  const [counts, setCounts] = useState<Record<number, string>>({});
  // Serverdagi hisobning ko'rinishi: avval qarz kamayadi, ortig'i pul bilan qaytadi.
  const worth = cents(items.reduce((sum, item) => {
    const left = item.quantity - item.returned_quantity;
    return sum + cents(((Number(item.total) - Number(item.returned_total)) * Number(counts[item.id] || 0)) / left);
  }, 0));
  const refund = Math.max(0, cents(worth - Number(sale.debt)));
  return (
    <MoneyDialog
      title="Mahsulotni qaytarish"
      path={`sales/${sale.id}/returns/`}
      submitLabel="Qaytarib olish"
      prepare={({ method, reason }) => ({
        reason,
        method: method ?? "",
        items: items.filter((item) => Number(counts[item.id]) > 0).map((item) => ({ id: item.id, quantity: Number(counts[item.id]) })),
      })}
      onClose={onClose}
    >
      {(error) => (
        <>
          <ul className="divide-y divide-line">
            {items.map((item) => {
              const left = item.quantity - item.returned_quantity;
              return (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span><span className="font-semibold">{item.variant_name}</span><span className="block text-muted">{left} tagacha</span></span>
                  <span className="w-24 shrink-0"><Cell editable min={0} max={left} label={`${item.variant_name}: qaytgan soni`} value={counts[item.id] ?? ""} onChange={(value) => setCounts({ ...counts, [item.id]: value })} /></span>
                </li>
              );
            })}
          </ul>
          {worth > 0 && (
            <p className="text-sm">
              Mahsulot summasi: <b>{formatMoney(worth)}</b>. {refund > 0 ? <>Xaridorga beriladi: <b>{formatMoney(refund)}</b>.</> : "Summa qarzdan ayiriladi, pul berilmaydi."}
            </p>
          )}
          {refund > 0 && <MethodSelect label="Pul qaysi hisobdan beriladi" error={error?.field("method")} />}
          <TextField label="Sabab" name="reason" required maxLength={255} error={error?.field("reason")} />
          <p className="text-sm text-muted">Mahsulot sotilgan omborga qaytadi. Shikastlangan bo&apos;lsa, keyin &quot;Chiqim&quot; qiling.</p>
        </>
      )}
    </MoneyDialog>
  );
}

function CompleteDialog({ sale, onClose }: { sale: SaleDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const canCredit = useCan("sale.credit");
  const total = Number(sale.total);
  const [payment, setPayment] = useState(noPayment);
  const [customer, setCustomer] = useState<PickedCustomer | null>(sale.customer ? { id: sale.customer, name: sale.customer_name ?? "", phone: sale.customer_phone ?? "", debt: "0" } : null);
  const [key] = useState(newKey);
  const rest = cents(total - paidOf(payment));
  const save = useMutation({
    mutationFn: () => api(`sales/${sale.id}/complete/`, { method: "POST", key, body: { customer: customer?.id ?? null, ...paymentBody(payment, total) } }),
    onSuccess: () => {
      for (const name of moneyKeys) queryClient.invalidateQueries({ queryKey: [name] });
      onClose();
    },
  });
  // Ichida xaridor qo'shish formasi ochilishi mumkin, shuning uchun bu oynada <form> yo'q.
  return (
    <Modal title={`To'lov: ${formatMoney(total)}`} onClose={onClose}>
      <div className="space-y-4">
        {save.error && <Alert>{save.error instanceof ApiError ? save.error.detail : save.error.message}</Alert>}
        <CustomerPicker value={customer} onChange={setCustomer} />
        <PaymentFields total={total} value={payment} onChange={setPayment} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Yopish</Button>
          <Button loading={save.isPending} disabled={rest < 0 || (rest > 0 && (!canCredit || !customer || !payment.due_date))} onClick={() => save.mutate()}>Sotish</Button>
        </div>
      </div>
    </Modal>
  );
}
