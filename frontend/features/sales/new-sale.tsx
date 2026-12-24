"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ShoppingBag, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Alert, Button, PageHeader, SelectField, Table, TextField } from "@/components/ui";
import { useAuth, useCan } from "@/features/auth/auth-provider";
import { moneyKeys } from "@/features/finance/money";
import { Cell } from "@/features/inventory/document-page";
import { useWarehouses, warehouseLabel } from "@/features/inventory/use-warehouses";
import { VariantPicker } from "@/features/inventory/variant-picker";
import { Picture } from "@/features/store/parts";
import { api, ApiError, newKey } from "@/lib/api";
import { cents, formatMoney } from "@/lib/format";
import type { SaleDetail, SaleProduct } from "@/types/api";

import { CustomerPicker, type PickedCustomer } from "./customer";
import { noPayment, PaymentFields, paidOf, paymentBody } from "./payment-fields";

export function NewSale() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === "super_admin";
  const canDiscount = useCan("sale.discount");
  const canCredit = useCan("sale.credit");
  const warehouses = useWarehouses();
  const [picked, setPicked] = useState("");
  const warehouse = picked || (warehouses.data?.length === 1 ? String(warehouses.data[0].id) : "");
  const [lines, setLines] = useState<(SaleProduct & { quantity: string })[]>([]);
  const [discount, setDiscount] = useState("");
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [payment, setPayment] = useState(noPayment);
  const [note, setNote] = useState("");
  const [key] = useState(newKey);

  const subtotal = cents(lines.reduce((sum, line) => sum + Number(line.price) * Number(line.quantity || 0), 0));
  const total = cents(subtotal - Number(discount || 0));
  const percent = subtotal ? (Number(discount || 0) / subtotal) * 100 : 0;
  const needsApproval = !isAdmin && subtotal > 0 && Number(discount || 0) > (subtotal * Number(user?.discount_limit ?? 0)) / 100;
  const rest = cents(total - paidOf(payment));
  const setQuantity = (id: number, quantity: string) => setLines(lines.map((line) => (line.id === id ? { ...line, quantity } : line)));

  const create = useMutation({
    mutationFn: () =>
      api<SaleDetail>("sales/", {
        method: "POST",
        key,
        body: {
          warehouse,
          customer: customer?.id ?? null,
          items: lines.map((line) => ({ variant: line.id, quantity: Number(line.quantity) })),
          discount: discount || 0,
          expected_total: total,
          note,
          ...(needsApproval ? { payments: [], due_date: null } : paymentBody(payment, total)),
        },
      }),
    onSuccess: (sale) => {
      for (const name of moneyKeys) queryClient.invalidateQueries({ queryKey: [name] });
      router.replace(`/erp/sales/${sale.id}`);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  const blocked = !lines.length || total < 0 || (!needsApproval && (rest < 0 || (rest > 0 && (!canCredit || !customer))));

  return (
    <form method="post" onSubmit={submit}>
      <PageHeader title="Yangi sotuv (POS)" subtitle="Shtrix-kod yoki nom bo'yicha tezkor savdo rasmiylashtirish" />
      {create.error && <div className="mb-5"><Alert>{create.error instanceof ApiError ? create.error.detail : create.error.message}</Alert></div>}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="space-y-5">
          <div className="glass space-y-4 rounded-panel p-5">
            <SelectField label="Qaysi ombordan" required value={warehouse} onChange={(event) => { setPicked(event.target.value); setLines([]); }} hint={lines.length ? "Ombor o'zgarsa, ro'yxat tozalanadi" : undefined}>
              <option value="" disabled>Tanlang</option>
              {warehouses.data?.map((w) => <option key={w.id} value={w.id}>{warehouseLabel(w)}</option>)}
            </SelectField>
            {warehouse && (
              <VariantPicker<SaleProduct>
                path={`sales/products/?warehouse=${warehouse}&`}
                details={(variant) => (
                  <span className="block text-xs">
                    <b className="tabular-nums">{formatMoney(variant.price)}</b> •{" "}
                    <span className={variant.available ? "font-semibold text-success" : "font-semibold text-danger"}>
                      {variant.available ? `${variant.available} ta bor` : "tugagan"}
                    </span>
                  </span>
                )}
                onPick={(variant) => {
                  const present = lines.find((line) => line.id === variant.id);
                  if (present) setQuantity(variant.id, String(Number(present.quantity || 0) + 1));
                  else setLines([...lines, { ...variant, quantity: "1" }]);
                }}
              />
            )}
          </div>

          {lines.length ? (
            <Table head={["Mahsulot", "Miqdor", "Narxi", "Summa", <span key="x" className="sr-only">Amallar</span>]}>
              {lines.map((line) => (
                <tr key={line.id}>
                  <td className="min-w-56">
                    <span className="flex items-center gap-3">
                      <Picture src={line.image} alt="" className="h-12 w-16 shrink-0 rounded-lg bg-subtle" />
                      <span>
                        <span className="font-bold">{line.display_name}</span>
                        <span className={`block text-xs ${Number(line.quantity) > line.available ? "font-bold text-danger" : "text-muted"}`}>{line.available} ta mavjud</span>
                      </span>
                    </span>
                  </td>
                  <td className="w-28 min-w-24"><Cell editable required min={1} max={line.available} label={`${line.display_name}: miqdor`} value={line.quantity} onChange={(quantity) => setQuantity(line.id, quantity)} /></td>
                  <td className="whitespace-nowrap tabular-nums">{formatMoney(line.price)}</td>
                  <td className="whitespace-nowrap font-extrabold tabular-nums">{formatMoney(Number(line.price) * Number(line.quantity || 0))}</td>
                  <td className="w-12"><Button variant="ghost" icon className="rounded-full text-muted hover:bg-danger-soft hover:text-danger" aria-label={`${line.display_name}: olib tashlash`} onClick={() => setLines(lines.filter((other) => other.id !== line.id))}><Trash2 size={16} /></Button></td>
                </tr>
              ))}
            </Table>
          ) : (
            <div className="glass grid justify-items-center gap-3 rounded-panel p-10 text-center text-muted">
              <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent"><ShoppingBag size={22} aria-hidden /></span>
              <p className="text-sm font-medium">{warehouse ? "Mahsulotni qidiring yoki shtrix-kodini skanerlang." : "Avval sotuv amalga oshiriladigan omborni tanlang."}</p>
            </div>
          )}
        </div>

        <section className="glass space-y-4 rounded-panel p-5 sm:p-6 xl:sticky xl:top-24">
          <h2 className="text-base font-extrabold">To&apos;lov va yakunlash</h2>
          <CustomerPicker value={customer} onChange={setCustomer} />
          {(canDiscount || isAdmin) && (
            <TextField
              label="Chegirma, so'm"
              type="number"
              min={0}
              max={subtotal}
              step="any"
              value={discount}
              onChange={(event) => setDiscount(event.target.value)}
              hint={`${percent.toFixed(1)}%${isAdmin ? "" : `, limitingiz ${Number(user?.discount_limit ?? 0)}%`}`}
            />
          )}
          <dl className="space-y-1.5 border-y border-line py-3.5 text-sm">
            {Number(discount) > 0 && <div className="flex justify-between"><dt className="text-muted">Chegirmasiz</dt><dd className="tabular-nums">{formatMoney(subtotal)}</dd></div>}
            <div className="flex items-baseline justify-between"><dt className="font-bold text-muted">To&apos;lanadi</dt><dd className="text-2xl font-extrabold tabular-nums">{formatMoney(Math.max(0, total))}</dd></div>
          </dl>
          {needsApproval ? (
            <Alert tone="warning">Chegirma limitingizdan katta. So&apos;rov Super Adminga boradi, tasdiqlagach to&apos;lovni qabul qilasiz.</Alert>
          ) : (
            <PaymentFields total={total} value={payment} onChange={setPayment} />
          )}
          <TextField label="Izoh" maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} />
          <Button type="submit" size="lg" className="w-full rounded-full" disabled={blocked} loading={create.isPending}>
            {needsApproval ? "Tasdiqqa yuborish" : "Sotuvni yakunlash"}
          </Button>
          {!needsApproval && rest > 0 && canCredit && !customer && lines.length > 0 && (
            <p className="text-xs font-medium text-muted">Qarzga sotish uchun xaridorni tanlang yoki to&apos;liq to&apos;lovni kiriting.</p>
          )}
        </section>
      </div>
    </form>
  );
}
