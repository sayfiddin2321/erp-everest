"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, CheckCircle2, Minus, Plus, Send, ShoppingBag, Store, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Alert, Badge, Button, Modal, PageHeader, SelectField, Table, TextField } from "@/components/ui";
import { toast } from "@/components/ui/controls";
import { useAuth, useCan } from "@/features/auth/auth-provider";
import { moneyKeys } from "@/features/finance/money";
import { Cell } from "@/features/inventory/document-page";
import { useWarehouses, warehouseLabel } from "@/features/inventory/use-warehouses";
import { VariantPicker } from "@/features/inventory/variant-picker";
import { Picture } from "@/features/store/parts";
import { api, ApiError, newKey } from "@/lib/api";
import { cents, formatMoney } from "@/lib/format";
import type { OtherWarehouseStock, Page, SaleDetail, SaleProduct, Transfer } from "@/types/api";

import { CustomerPicker, type PickedCustomer } from "./customer";
import { noPayment, PaymentFields, paidOf, paymentBody } from "./payment-fields";

interface TransferAsk {
  variant: SaleProduct;
  source: OtherWarehouseStock;
}

export function NewSale() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === "super_admin";
  const canDiscount = useCan("sale.discount");
  const canCredit = useCan("sale.credit");
  const canTransfer = useCan("transfer.request");
  const warehouses = useWarehouses();

  // Xodim doim o'zining biriktirilgan omborida sotuv qiladi (avtomatik tanlanadi).
  const defaultWarehouse = warehouses.data?.find((w) => w.is_default) ?? warehouses.data?.[0];
  const [picked, setPicked] = useState("");
  const warehouse = picked || (defaultWarehouse ? String(defaultWarehouse.id) : "");
  const currentWarehouse = warehouses.data?.find((w) => String(w.id) === warehouse);
  const singleWarehouse = (warehouses.data?.length ?? 0) === 1;

  const [lines, setLines] = useState<(SaleProduct & { quantity: string; unitPrice: string })[]>([]);
  const [discount, setDiscount] = useState("");
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [payment, setPayment] = useState(noPayment);
  const [note, setNote] = useState("");
  const [key] = useState(newKey);
  const [asking, setAsking] = useState<TransferAsk | null>(null);
  const [sentTransfer, setSentTransfer] = useState<Transfer | null>(null);

  // Tezkor tanlash: shu ombordagi mahsulotlar darhol ko'rinadi
  const quickProducts = useQuery({
    queryKey: ["sales", "quick-products", warehouse],
    queryFn: () => api<Page<SaleProduct>>(`sales/products/?warehouse=${warehouse}&page_size=8`),
    enabled: Boolean(warehouse),
  });

  const subtotal = cents(lines.reduce((sum, line) => sum + Number(line.unitPrice || 0) * Number(line.quantity || 0), 0));
  const total = cents(subtotal - Number(discount || 0));
  const percent = subtotal ? (Number(discount || 0) / subtotal) * 100 : 0;
  const needsApproval = !isAdmin && subtotal > 0 && Number(discount || 0) > (subtotal * Number(user?.discount_limit ?? 0)) / 100;
  const rest = cents(total - paidOf(payment));
  const setQuantity = (id: number, quantity: string) => setLines(lines.map((line) => (line.id === id ? { ...line, quantity } : line)));
  const setUnitPrice = (id: number, unitPrice: string) => setLines(lines.map((line) => (line.id === id ? { ...line, unitPrice } : line)));

  function addLine(variant: SaleProduct) {
    if (variant.available <= 0) {
      if (canTransfer && variant.other_warehouses?.length) {
        setAsking({ variant, source: variant.other_warehouses[0] });
      } else {
        toast("Bu mahsulot omboringizda tugagan");
      }
      return;
    }
    const present = lines.find((line) => line.id === variant.id);
    if (present) setQuantity(variant.id, String(Number(present.quantity || 0) + 1));
    else setLines([...lines, { ...variant, quantity: "1", unitPrice: String(Number(variant.price)) }]);
  }

  const create = useMutation({
    mutationFn: () =>
      api<SaleDetail>("sales/", {
        method: "POST",
        key,
        body: {
          warehouse,
          customer: customer?.id ?? null,
          items: lines.map((line) => ({
            variant: line.id,
            quantity: Number(line.quantity),
            unit_price: Number(line.unitPrice),
          })),
          discount: discount || 0,
          expected_total: total,
          note,
          ...(needsApproval ? { payments: [], due_date: null } : paymentBody(payment, total)),
        },
      }),
    onSuccess: (sale) => {
      for (const name of moneyKeys) queryClient.invalidateQueries({ queryKey: [name] });
      toast(`Sotuv yakunlandi: ${sale.number}`);
      router.replace(`/erp/sales/${sale.id}`);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  const hasOverStock = lines.some((line) => Number(line.quantity) > line.available);
  const hasInvalidPrice = lines.some((line) => !(Number(line.unitPrice) > 0));
  const blocked = !lines.length || hasOverStock || hasInvalidPrice || total < 0 || (!needsApproval && (rest < 0 || (rest > 0 && (!canCredit || !customer))));

  return (
    <>
      <form method="post" onSubmit={submit}>
        <PageHeader
          title="Yangi sotuv (POS)"
          subtitle="Tezkor sotuv — o'zingizda yo'q mahsulotni boshqa do'kondan 1 bosishda so'rash mumkin"
          action={
            currentWarehouse && singleWarehouse ? (
              <Badge tone="sky" dot>
                <Store size={13} aria-hidden /> {warehouseLabel(currentWarehouse)}
              </Badge>
            ) : undefined
          }
        />

        {create.error && <div className="mb-5"><Alert>{create.error instanceof ApiError ? create.error.detail : create.error.message}</Alert></div>}
        {sentTransfer && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-success/25 bg-success-soft px-4 py-3 text-sm text-success">
            <span className="flex items-center gap-2 font-semibold">
              <CheckCircle2 size={18} aria-hidden />
              So&apos;rov yuborildi: <b>{sentTransfer.number}</b> ({sentTransfer.source_name} → {sentTransfer.destination_name})
            </span>
            <Link href={`/erp/transfers/${sentTransfer.id}`} className="font-extrabold underline">
              Holatini ko&apos;rish
            </Link>
          </div>
        )}

        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_23rem]">
          <div className="space-y-5">
            {/* Ombor + Qidiruv */}
            <div className="glass space-y-4 rounded-panel p-4 sm:p-5">
              {!singleWarehouse && (
                <SelectField
                  label="Sotuv ombori"
                  required
                  value={warehouse}
                  onChange={(event) => {
                    setPicked(event.target.value);
                    setLines([]);
                  }}
                  hint={lines.length ? "Ombor o'zgarsa, savat tozalanadi" : "Faqat sizga biriktirilgan ombordan sotuv qilinadi"}
                >
                  <option value="" disabled>Tanlang</option>
                  {warehouses.data?.map((w) => <option key={w.id} value={w.id}>{warehouseLabel(w)}</option>)}
                </SelectField>
              )}

              {warehouse && (
                <VariantPicker<SaleProduct>
                  path={`sales/products/?warehouse=${warehouse}&`}
                  details={(variant) => (
                    <span className="mt-0.5 block text-xs">
                      <b className="tabular-nums">{formatMoney(variant.price)}</b> •{" "}
                      <span className={variant.available ? "font-bold text-success" : "font-bold text-danger"}>
                        {variant.available ? `O'zingizda ${variant.available} ta bor` : "O'zingizda tugagan"}
                      </span>
                    </span>
                  )}
                  extraAction={(variant, close) =>
                    variant.other_warehouses && variant.other_warehouses.length > 0 && (variant.available <= 0 || variant.available <= 2) ? (
                      <div className="rounded-control border border-sky/25 bg-sky-soft/70 p-2.5 text-xs">
                        <p className="mb-1.5 font-bold text-sky-deep">
                          Boshqa do&apos;konlarda mavjud{canTransfer ? " — so'rov yuboring:" : ":"}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {variant.other_warehouses.map((other) =>
                            canTransfer ? (
                              <button
                                key={other.warehouse}
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  close();
                                  setAsking({ variant, source: other });
                                }}
                                className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-surface px-3 py-1 font-bold text-ink shadow-2xs transition-colors hover:bg-brand hover:text-white"
                              >
                                <ArrowLeftRight size={13} aria-hidden />
                                <span>{other.warehouse_name} ({other.available} ta)</span>
                              </button>
                            ) : (
                              <span key={other.warehouse} className="rounded-full bg-surface px-2.5 py-1 font-semibold text-ink">
                                {other.warehouse_name}: {other.available} ta
                              </span>
                            ),
                          )}
                        </div>
                      </div>
                    ) : null
                  }
                  onPick={addLine}
                />
              )}
            </div>

            {/* Savatdagi mahsulotlar */}
            {lines.length ? (
              <Table head={["Mahsulot", "Miqdor", "Sotuv narxi, so'm", "Summa", <span key="x" className="sr-only">Amallar</span>]}>
                {lines.map((line) => {
                  const qty = Number(line.quantity || 0);
                  const priceNum = Number(line.unitPrice || 0);
                  const recommended = Number(line.price);
                  const short = qty > line.available;
                  return (
                    <tr key={line.id}>
                      <td className="min-w-48">
                        <span className="flex items-center gap-3">
                          <Picture src={line.image} alt="" className="h-12 w-16 shrink-0 rounded-lg bg-subtle" />
                          <span>
                            <span className="font-bold">{line.display_name}</span>
                            <span className={`block text-xs ${short ? "font-bold text-danger" : "text-muted"}`}>
                              {line.available} ta mavjud
                            </span>
                            {short && canTransfer && line.other_warehouses && line.other_warehouses.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setAsking({ variant: line, source: line.other_warehouses![0] })}
                                className="mt-1 inline-flex items-center gap-1 text-xs font-extrabold text-accent hover:underline"
                              >
                                <ArrowLeftRight size={12} aria-hidden /> Boshqa do&apos;kondan so&apos;rash ({line.other_warehouses[0].warehouse_name}: {line.other_warehouses[0].available} ta)
                              </button>
                            )}
                          </span>
                        </span>
                      </td>
                      <td className="w-36 min-w-32">
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" icon className="size-8 rounded-full" aria-label="Kamaytirish" disabled={qty <= 1} onClick={() => setQuantity(line.id, String(Math.max(1, qty - 1)))}>
                            <Minus size={14} />
                          </Button>
                          <div className="w-16">
                            <Cell editable required min={1} max={line.available} label={`${line.display_name}: miqdor`} value={line.quantity} onChange={(quantity) => setQuantity(line.id, quantity)} />
                          </div>
                          <Button variant="ghost" icon className="size-8 rounded-full" aria-label="Ko'paytirish" disabled={qty >= line.available} onClick={() => setQuantity(line.id, String(qty + 1))}>
                            <Plus size={14} />
                          </Button>
                        </div>
                      </td>
                      <td className="w-44 min-w-36">
                        <Cell
                          editable
                          required
                          min={1}
                          step="any"
                          label={`${line.display_name}: sotuv narxi`}
                          value={line.unitPrice}
                          onChange={(value) => setUnitPrice(line.id, value)}
                        />
                        <span className="mt-1 block text-[0.7rem] text-muted tabular-nums">
                          Tavsiya: {formatMoney(recommended)}
                          {priceNum !== recommended && (
                            <button
                              type="button"
                              onClick={() => setUnitPrice(line.id, String(recommended))}
                              className="ml-1.5 font-bold text-accent hover:underline"
                            >
                              Qaytarish
                            </button>
                          )}
                        </span>
                      </td>
                      <td className="whitespace-nowrap font-extrabold tabular-nums">{formatMoney(priceNum * qty)}</td>
                      <td className="w-12">
                        <Button variant="ghost" icon className="size-9 rounded-full text-muted hover:bg-danger-soft hover:text-danger" aria-label={`${line.display_name}: olib tashlash`} onClick={() => setLines(lines.filter((other) => other.id !== line.id))}>
                          <Trash2 size={16} />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            ) : (
              <div className="glass grid justify-items-center gap-2.5 rounded-panel p-8 text-center text-muted">
                <span className="grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent"><ShoppingBag size={20} aria-hidden /></span>
                <p className="text-sm font-semibold">{warehouse ? "Yuqoridan qidiring yoki pastdagi mahsulotlardan 1 bosishda tanlang." : "Avval omborni tanlang."}</p>
              </div>
            )}

            {/* Tezkor tanlash kartalari */}
            {warehouse && quickProducts.data && quickProducts.data.results.length > 0 && (
              <section aria-label="Tezkor tanlash">
                <h2 className="mb-3 text-xs font-extrabold tracking-widest text-muted uppercase">Tezkor tanlash (ombordagi mahsulotlar)</h2>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {quickProducts.data.results.map((item) => {
                    const out = item.available <= 0;
                    const hasElsewhere = (item.other_warehouses?.length ?? 0) > 0;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => addLine(item)}
                          className="glass group flex h-full w-full flex-col overflow-hidden rounded-card text-left transition-all hover:-translate-y-0.5 hover:border-edge hover:shadow-lift"
                        >
                          <div className="relative w-full bg-subtle/60">
                            <Picture src={item.image} alt="" className="aspect-4/3 w-full" />
                            <span className={`absolute top-2 left-2 rounded-full px-2 py-0.5 text-[0.65rem] font-extrabold tabular-nums ${out ? "bg-danger text-white" : "bg-surface/90 text-ink"}`}>
                              {out ? "0 ta" : `${item.available} ta`}
                            </span>
                          </div>
                          <div className="flex flex-1 flex-col p-2.5">
                            <span className="line-clamp-2 text-xs font-bold leading-snug group-hover:text-accent">{item.display_name}</span>
                            <span className="mt-auto pt-1.5 text-xs font-extrabold tabular-nums">{formatMoney(item.price)}</span>
                            {out && hasElsewhere && canTransfer && (
                              <span className="mt-1 inline-flex items-center gap-1 text-[0.65rem] font-extrabold text-accent">
                                <ArrowLeftRight size={11} aria-hidden /> Boshqa do&apos;kondan so&apos;rash
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

          {/* O'ng to'lov paneli */}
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
                placeholder="0"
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
            <TextField label="Izoh" maxLength={2000} placeholder="Ixtiyoriy izoh..." value={note} onChange={(event) => setNote(event.target.value)} />
            <Button type="submit" size="lg" className="w-full rounded-full" disabled={blocked} loading={create.isPending}>
              {needsApproval ? "Tasdiqqa yuborish" : "Sotuvni yakunlash"}
            </Button>
            {!needsApproval && rest > 0 && canCredit && !customer && lines.length > 0 && (
              <p className="text-xs font-medium text-muted">Qarzga sotish uchun xaridorni tanlang yoki yuqoridan 1 bosishda to&apos;liq to&apos;lovni bosing.</p>
            )}
          </section>
        </div>
      </form>

      {/* Boshqa do'kondan 1 bosishda mahsulot so'rash oynasi */}
      {asking && currentWarehouse && (
        <QuickTransferModal
          ask={asking}
          destination={{ id: currentWarehouse.id, name: warehouseLabel(currentWarehouse) }}
          onClose={() => setAsking(null)}
          onSent={(transfer) => {
            setAsking(null);
            setSentTransfer(transfer);
            toast(`So'rov yuborildi: ${transfer.number}`);
            for (const k of ["transfers", "transfer"]) queryClient.invalidateQueries({ queryKey: [k] });
          }}
        />
      )}
    </>
  );
}

function QuickTransferModal({
  ask,
  destination,
  onClose,
  onSent,
}: {
  ask: TransferAsk;
  destination: { id: number; name: string };
  onClose: () => void;
  onSent: (transfer: Transfer) => void;
}) {
  const options = ask.variant.other_warehouses ?? [ask.source];
  const [sourceId, setSourceId] = useState(String(ask.source.warehouse));
  const chosen = options.find((item) => String(item.warehouse) === sourceId) ?? ask.source;
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("Mijoz kutmoqda — sotuv oynasidan so'rov");

  const send = useMutation({
    mutationFn: async () => {
      const created = await api<Transfer>("transfers/", {
        method: "POST",
        body: {
          source: chosen.warehouse,
          destination: destination.id,
          note,
          items: [{ variant: ask.variant.id, quantity: qty }],
        },
      });
      return api<Transfer>(`transfers/${created.id}/submit/`, { method: "POST", body: {} });
    },
    onSuccess: onSent,
  });

  return (
    <Modal title="Boshqa do'kondan mahsulot so'rash" onClose={onClose}>
      <form
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          send.mutate();
        }}
        className="space-y-4"
      >
        {send.error && <Alert>{send.error instanceof ApiError ? send.error.detail : send.error.message}</Alert>}

        <div className="flex items-center gap-3 rounded-card border border-line bg-canvas/60 p-3">
          <Picture src={ask.variant.image} alt="" className="h-14 w-18 shrink-0 rounded-lg bg-subtle" />
          <div className="min-w-0">
            <b className="block truncate text-sm font-extrabold">{ask.variant.display_name}</b>
            <span className="block text-xs text-muted">{ask.variant.sku} • {formatMoney(ask.variant.price)}</span>
          </div>
        </div>

        <SelectField label="Qaysi do'kondan / ombordan so'raladi" value={sourceId} onChange={(event) => { setSourceId(event.target.value); setQty(1); }}>
          {options.map((item) => (
            <option key={item.warehouse} value={item.warehouse}>
              {item.warehouse_name} ({item.available} ta bor)
            </option>
          ))}
        </SelectField>

        <div className="rounded-control border border-line bg-canvas/50 px-4 py-2.5 text-sm">
          <span className="text-xs text-muted">Qayerga keladi (mening omborim):</span>
          <b className="block font-bold">{destination.name}</b>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold">So&apos;ralayotgan miqdor (maks. {chosen.available} ta)</label>
          <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface p-1">
            <Button variant="ghost" icon className="size-9 rounded-full" disabled={qty <= 1} onClick={() => setQty(Math.max(1, qty - 1))}>
              <Minus size={15} />
            </Button>
            <span className="min-w-10 text-center text-base font-extrabold tabular-nums">{qty}</span>
            <Button variant="ghost" icon className="size-9 rounded-full" disabled={qty >= chosen.available} onClick={() => setQty(Math.min(chosen.available, qty + 1))}>
              <Plus size={15} />
            </Button>
          </div>
        </div>

        <TextField label="Izoh" maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" className="rounded-full" onClick={onClose}>Bekor qilish</Button>
          <Button type="submit" className="rounded-full px-5" loading={send.isPending}>
            <Send size={15} aria-hidden /> So&apos;rovni yuborish
          </Button>
        </div>
      </form>
    </Modal>
  );
}
