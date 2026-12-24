"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, CircleX, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Alert, Badge, Button, DataState, Modal, PageHeader, SelectField, Table, TextArea, TextField } from "@/components/ui";
import { useCan } from "@/features/auth/auth-provider";
import { moneyKeys } from "@/features/finance/money";
import { Cell, Info } from "@/features/inventory/document-page";
import { noPayment, PaymentFields, paidOf, paymentBody } from "@/features/sales/payment-fields";
import { api, ApiError, newKey } from "@/lib/api";
import { cents, formatDateTime, formatMoney } from "@/lib/format";
import type { OrderDetail, OrderStatus } from "@/types/api";
import type { StoreInfo } from "@/types/store";

import { orderStatuses } from "./statuses";
import { deliveryLabels, sourceLabels, stepLabels } from "./use-orders";

export function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ["order", id], queryFn: () => api<OrderDetail>(`orders/${id}/`) });
  return <DataState query={query}>{query.data && <Details order={query.data} />}</DataState>;
}

/** Buyurtma amali: natija darrov ko'rinadi, unga bog'liq ro'yxatlar yangilanadi. */
function useOrderAction(order: OrderDetail, onDone?: () => void) {
  const queryClient = useQueryClient();
  const [key] = useState(newKey);
  const refresh = () => {
    for (const name of ["orders", "order", ...moneyKeys]) queryClient.invalidateQueries({ queryKey: [name] });
  };
  return useMutation({
    mutationFn: ({ name = "", method = "POST", body }: { name?: string; method?: string; body: object }) =>
      api<OrderDetail>(`orders/${order.id}/${name && `${name}/`}`, { method, body, key }),
    onSuccess: (saved) => {
      queryClient.setQueryData(["order", String(order.id)], saved);
      refresh();
      onDone?.();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) refresh();
    },
  });
}

const Failure = ({ error }: { error: Error | null }) => error && <Alert>{error instanceof ApiError ? error.detail : error.message}</Alert>;

const courierFlow: OrderStatus[] = ["new", "confirmed", "processing", "ready", "delivering", "delivered", "completed"];
const pickupFlow: OrderStatus[] = ["new", "confirmed", "processing", "ready", "delivered", "completed"];

function OrderStepper({ order }: { order: OrderDetail }) {
  const steps = order.delivery_method === "pickup" ? pickupFlow : courierFlow;
  const closed = order.status === "cancelled" || order.status === "returned";
  const currentIdx = steps.indexOf(order.status);

  return (
    <section aria-label="Buyurtma bosqichlari" className="glass rounded-panel p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-extrabold tracking-wider text-muted uppercase">Buyurtma jarayoni</span>
        <Badge tone={orderStatuses[order.status].tone} dot>{orderStatuses[order.status].label}</Badge>
      </div>
      {closed ? (
        <div className={`flex items-center gap-3 rounded-card border p-3.5 text-sm font-semibold ${order.status === "returned" ? "border-danger/25 bg-danger-soft text-danger" : "border-line bg-subtle text-muted"}`}>
          {order.status === "returned" ? <RotateCcw size={18} aria-hidden /> : <CircleX size={18} aria-hidden />}
          <span>{order.status === "returned" ? "Mijoz mahsulotni qaytargan." : "Bu buyurtma bekor qilingan."}</span>
        </div>
      ) : (
        <ol className="no-bar flex items-center gap-2 overflow-x-auto pb-1">
          {steps.map((code, idx) => {
            const done = idx < currentIdx || order.status === "completed";
            const active = idx === currentIdx && order.status !== "completed";
            return (
              <li key={code} className="flex shrink-0 items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                    done
                      ? "bg-success-soft text-success"
                      : active
                        ? "bg-brand text-white shadow-xs"
                        : "border border-line bg-canvas text-muted"
                  }`}
                >
                  {done ? <Check size={13} strokeWidth={3} aria-hidden /> : <span className="tabular-nums">{idx + 1}.</span>}
                  {orderStatuses[code].label}
                </span>
                {idx < steps.length - 1 && <span aria-hidden className={`h-0.5 w-4 rounded-full ${done ? "bg-success/50" : "bg-line"}`} />}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Details({ order }: { order: OrderDetail }) {
  const [dialog, setDialog] = useState<"confirm" | "complete" | "close" | "edit" | null>(null);
  const action = useOrderAction(order);
  const canSell = useCan("sale.create");
  const status = orderStatuses[order.status];
  const next = order.next_status;
  const handed = order.status === "delivered";
  const close = () => setDialog(null);

  function step() {
    if (next === "confirmed") setDialog("confirm");
    else if (next === "completed") setDialog("complete");
    else action.mutate({ name: "advance", body: { status: next } });
  }
  return (
    <>
      <PageHeader
        title={`Buyurtma ${order.number}`}
        subtitle={`${sourceLabels[order.source]} • ${formatDateTime(order.created_at)}`}
        action={
          <div className="flex flex-wrap gap-2">
            {order.can_close && <Button variant="ghost" className="rounded-full" onClick={() => setDialog("close")}>{handed ? "Mijoz qaytardi" : "Bekor qilish"}</Button>}
            {order.can_close && <Button variant="secondary" className="rounded-full" onClick={() => setDialog("edit")}>Tahrirlash</Button>}
            {next && (
              <Button className="rounded-full px-5" loading={action.isPending} onClick={step}>
                {stepLabels[next]} <ArrowRight size={16} aria-hidden />
              </Button>
            )}
          </div>
        }
      />
      <div className="space-y-5">
        <Failure error={action.error} />
        <OrderStepper order={order} />

        <section className="glass rounded-panel p-5 sm:p-6">
          <dl className="grid gap-x-6 gap-y-3.5 text-sm sm:grid-cols-2 xl:grid-cols-4">
            <Info label="Holati"><Badge tone={status.tone} dot>{status.label}</Badge></Info>
            <Info label="Mijoz">{order.name}</Info>
            <Info label="Telefon"><a href={`tel:${order.phone}`} className="font-bold text-accent tabular-nums">{order.phone}</a></Info>
            <Info label="Kelgan vaqti">{formatDateTime(order.created_at)}</Info>
            <Info label="Manbasi">{sourceLabels[order.source]}</Info>
            <Info label="Olish usuli">{deliveryLabels[order.delivery_method]}</Info>
            <Info label={order.pickup_branch ? "Olib ketish joyi" : "Manzil"}>{order.pickup_branch_name ?? order.address}</Info>
            <Info label="Ombor">{order.warehouse_name ?? "Tasdiqlashda tanlanadi"}</Info>
            {order.sale && <Info label="Sotuv">{canSell ? <Link href={`/erp/sales/${order.sale}`} className="font-bold text-accent">Sotuvni ochish</Link> : "Yozilgan"}</Info>}
            {order.comment && <Info label="Mijoz izohi">{order.comment}</Info>}
            {order.note && <Info label="Ichki izoh">{order.note}</Info>}
          </dl>
        </section>

        <Table head={["Mahsulot", "Miqdor", "Narxi", "Summa"]}>
          {order.items.map((item) => (
            <tr key={item.id}>
              <td className="min-w-44"><span className="font-bold">{item.variant_name}</span><span className="block text-xs text-muted">{item.sku}</span></td>
              <td className="tabular-nums">{item.quantity}</td>
              <td className="whitespace-nowrap tabular-nums">{formatMoney(item.unit_price)}</td>
              <td className="whitespace-nowrap font-bold tabular-nums">{formatMoney(item.total)}</td>
            </tr>
          ))}
          {Number(order.service_fee) > 0 && <tr><td colSpan={3}>Yetkazib berish va yig&apos;ish</td><td className="whitespace-nowrap tabular-nums">{formatMoney(order.service_fee)}</td></tr>}
          <tr className="bg-canvas/50 font-extrabold"><td colSpan={3}>Jami</td><td className="whitespace-nowrap tabular-nums">{formatMoney(order.total)}</td></tr>
        </Table>

        <section className="glass rounded-panel p-5 sm:p-6">
          <h2 className="text-base font-extrabold">Buyurtma tarixi</h2>
          <ol className="mt-3 divide-y divide-line text-sm">
            {order.events.map((event) => (
              <li key={event.id} className="flex flex-wrap items-baseline gap-x-3 py-2.5">
                <span className="text-xs text-muted tabular-nums">{formatDateTime(event.created_at)}</span>
                <b className="font-bold">{orderStatuses[event.status].label}</b>
                <span className="text-muted">{event.actor_name ?? "Mijoz"}</span>
                {event.comment && <span className="basis-full text-xs text-muted">{event.comment}</span>}
              </li>
            ))}
          </ol>
        </section>
      </div>
      {dialog === "confirm" && <ConfirmDialog order={order} onClose={close} />}
      {dialog === "complete" && <CompleteDialog order={order} onClose={close} />}
      {dialog === "close" && <CloseDialog order={order} handed={handed} onClose={close} />}
      {dialog === "edit" && <EditDialog order={order} onClose={close} />}
    </>
  );
}

interface DialogProps {
  order: OrderDetail;
  onClose: () => void;
}

const Actions = ({ onClose, label, loading, disabled, onClick }: { onClose: () => void; label: string; loading: boolean; disabled?: boolean; onClick?: () => void }) => (
  <div className="flex justify-end gap-2">
    <Button variant="secondary" onClick={onClose}>Yopish</Button>
    <Button type={onClick ? "button" : "submit"} loading={loading} disabled={disabled} onClick={onClick}>{label}</Button>
  </div>
);

function ConfirmDialog({ order, onClose }: DialogProps) {
  const action = useOrderAction(order, onClose);
  const [warehouse, setWarehouse] = useState(() => order.places.find((place) => !place.missing.length)?.id ?? null);
  const canTransfer = useCan("transfer.request");
  const ready = order.places.some((place) => !place.missing.length);
  return (
    <Modal title="Buyurtmani tasdiqlash" onClose={onClose}>
      <div className="space-y-4">
        <Failure error={action.error} />
        <p className="text-sm text-muted">Mahsulot tanlangan omborda shu buyurtma uchun band qilinadi.</p>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold">Qaysi ombordan beriladi</legend>
          {order.places.map((place) => (
            <label key={place.id} className="flex items-start gap-3 rounded-control border border-line px-4 py-3 text-sm has-checked:border-accent has-checked:bg-accent-soft has-disabled:text-muted">
              <input type="radio" name="warehouse" className="mt-0.5 size-4.5 shrink-0 accent-accent" disabled={place.missing.length > 0} checked={warehouse === place.id} onChange={() => setWarehouse(place.id)} />
              <span><b>{place.name}</b>{place.missing.length > 0 ? <span className="block">Yetmaydi: {place.missing.join("; ")}</span> : <span className="block text-success">Hammasi bor</span>}</span>
            </label>
          ))}
          {!order.places.length && <Alert>Bu buyurtmani bajara oladigan omboringiz yo&apos;q.</Alert>}
        </fieldset>
        {order.places.length > 0 && !ready && (
          <p className="text-sm">
            Mahsulotni avval bitta omborga yig&apos;ing.{" "}
            {canTransfer && <Link href="/erp/transfers" className="font-semibold text-accent">Ko&apos;chirish so&apos;rash</Link>}
          </p>
        )}
        <Actions onClose={onClose} label="Tasdiqlash" loading={action.isPending} disabled={warehouse === null} onClick={() => action.mutate({ name: "confirm", body: { warehouse } })} />
      </div>
    </Modal>
  );
}

function CompleteDialog({ order, onClose }: DialogProps) {
  const action = useOrderAction(order, onClose);
  const canCredit = useCan("sale.credit");
  const total = Number(order.total);
  const [payment, setPayment] = useState(noPayment);
  const rest = cents(total - paidOf(payment));
  return (
    <Modal title={`To'lov: ${formatMoney(total)}`} onClose={onClose}>
      <div className="space-y-4">
        <Failure error={action.error} />
        <PaymentFields total={total} value={payment} onChange={setPayment} />
        <p className="text-sm text-muted">Shundan keyin sotuv yoziladi va mahsulot ombordan chiqadi.</p>
        <Actions onClose={onClose} label="Yakunlash" loading={action.isPending} disabled={rest < 0 || (rest > 0 && (!canCredit || !payment.due_date))} onClick={() => action.mutate({ name: "complete", body: paymentBody(payment, total) })} />
      </div>
    </Modal>
  );
}

function CloseDialog({ order, handed, onClose }: DialogProps & { handed: boolean }) {
  const action = useOrderAction(order, onClose);
  const [reason, setReason] = useState("");
  return (
    <Modal title={handed ? "Mijoz qaytardi" : "Buyurtmani bekor qilish"} onClose={onClose}>
      <form method="post" className="space-y-4" onSubmit={(event) => { event.preventDefault(); action.mutate({ name: "close", body: { reason } }); }}>
        <Failure error={action.error} />
        {order.warehouse && <p className="text-sm text-muted">Band qilingan mahsulot yana sotuvga qaytadi.</p>}
        <TextField label="Sabab" required maxLength={255} autoFocus value={reason} onChange={(event) => setReason(event.target.value)} />
        <Actions onClose={onClose} label={handed ? "Qaytarilgan deb belgilash" : "Buyurtmani bekor qilish"} loading={action.isPending} disabled={!reason.trim()} />
      </form>
    </Modal>
  );
}

function EditDialog({ order, onClose }: DialogProps) {
  const action = useOrderAction(order, onClose);
  const fresh = order.status === "new";
  const [method, setMethod] = useState(order.delivery_method);
  const [counts, setCounts] = useState<Record<number, string>>(() => Object.fromEntries(order.items.map((item) => [item.id, String(item.quantity)])));
  const info = useQuery({ queryKey: ["store-info"], queryFn: () => api<StoreInfo>("store/info/"), enabled: fresh });
  const error = action.error instanceof ApiError ? action.error : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { pickup_branch, service_fee, ...form } = Object.fromEntries(new FormData(event.currentTarget));
    const body = { ...form, service_fee: service_fee || 0 };
    action.mutate({
      method: "PATCH",
      body: fresh
        ? {
            ...body,
            delivery_method: method,
            pickup_branch: method === "pickup" ? Number(pickup_branch) || null : null,
            items: order.items.map((item) => ({ id: item.id, quantity: Number(counts[item.id] || 0) })),
          }
        : body,
    });
  }
  return (
    <Modal title={`${order.number}: tahrirlash`} onClose={onClose}>
      <form method="post" onSubmit={submit} className="space-y-4">
        <Failure error={action.error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Mijoz ismi" name="name" required maxLength={150} defaultValue={order.name} error={error?.field("name")} />
          <TextField label="Yetkazish va yig'ish, so'm" name="service_fee" type="number" min={0} step="any" inputMode="decimal" defaultValue={Number(order.service_fee) || ""} hint="Jami summaga qo'shiladi" error={error?.field("service_fee")} />
          {fresh && (
            <SelectField label="Olish usuli" value={method} onChange={(event) => setMethod(event.target.value as typeof method)}>
              {Object.entries(deliveryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </SelectField>
          )}
          {method === "courier" && <TextField label="Manzil" name="address" required maxLength={255} defaultValue={order.address} error={error?.field("address")} />}
          {fresh && method === "pickup" && (
            <SelectField key={info.dataUpdatedAt} label="Olib ketish joyi" name="pickup_branch" required defaultValue={order.pickup_branch ?? ""} error={error?.field("pickup_branch")}>
              <option value="" disabled>Tanlang</option>
              {info.data?.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </SelectField>
          )}
        </div>
        {fresh ? (
          <fieldset>
            <legend className="text-sm font-semibold">Miqdor</legend>
            <ul className="divide-y divide-line text-sm">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                  <span>{item.variant_name}</span>
                  <span className="w-24 shrink-0"><Cell editable min={0} label={`${item.variant_name}: miqdor`} value={counts[item.id]} onChange={(value) => setCounts({ ...counts, [item.id]: value })} /></span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted">0 yozilsa, mahsulot buyurtmadan chiqadi.</p>
          </fieldset>
        ) : (
          <p className="text-sm text-muted">Mahsulotlar band qilingan, shuning uchun tarkibi o&apos;zgarmaydi. O&apos;zgartirish kerak bo&apos;lsa, buyurtmani bekor qilib, mijozdan yangisini oling.</p>
        )}
        <TextArea label="Ichki izoh (mijoz ko'rmaydi)" name="note" maxLength={1000} rows={2} defaultValue={order.note} />
        <Actions onClose={onClose} label="Saqlash" loading={action.isPending} />
      </form>
    </Modal>
  );
}
