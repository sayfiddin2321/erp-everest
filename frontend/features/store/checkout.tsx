"use client";

import { ArrowRight, CircleCheck, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useState } from "react";

import { Alert, Button, DataState, TextArea, TextField } from "@/components/ui";
import { api, ApiError, newKey } from "@/lib/api";
import { clearCart } from "@/lib/cart";
import { formatMoney } from "@/lib/format";
import { useTelegram } from "@/lib/telegram";
import type { StoreInfo } from "@/types/store";

import { EmptyCart } from "./cart-page";
import { linkButton, linkSecondary } from "./styles";
import { rememberOrder } from "./tracking";
import { useCartItems } from "./use-cart-items";

interface Created {
  number: string;
  total: string;
  payment_url: string | null;
}

function Choice({ name, value, checked, onChange, children }: { name: string; value: string; checked?: boolean; onChange?: () => void; children: ReactNode }) {
  return (
    <label className="flex min-h-13 cursor-pointer items-center gap-3 rounded-control border border-line bg-canvas/60 px-4 py-3 text-sm transition-all hover:border-edge has-checked:border-brand has-checked:bg-accent-soft has-checked:ring-1 has-checked:ring-brand">
      <input type="radio" name={name} value={value} required className="size-4.5 shrink-0 accent-brand" {...(onChange ? { checked, onChange } : { defaultChecked: checked })} />
      <span>{children}</span>
    </label>
  );
}

/** Bot mijozga faqat uning roziligi bilan yozadi. */
function AllowMessages() {
  const telegram = useTelegram();
  const [state, setState] = useState<"ask" | "allowed" | "failed">("ask");
  if (state === "allowed" || telegram?.initDataUnsafe.user?.allows_write_to_pm) return <p className="mt-2 text-sm text-muted">Holati o&apos;zgarsa, bot Telegram&apos;da xabar beradi.</p>;
  if (!telegram?.isVersionAtLeast("6.9")) return null;
  return (
    <>
      <Button variant="secondary" className="mt-4 rounded-full" onClick={() => telegram.requestWriteAccess((allowed) => {
        if (allowed) api("store/telegram/allow/", { method: "POST" }).then(() => setState("allowed"), () => setState("failed"));
      })}>
        Holati haqida xabar olish
      </Button>
      {state === "failed" && <div className="mt-3"><Alert>Saqlanmadi. Qayta urinib ko&apos;ring.</Alert></div>}
    </>
  );
}

export function Checkout({ info }: { info: Pick<StoreInfo, "branches" | "payment_options"> }) {
  const cart = useCartItems();
  const [key, setKey] = useState(newKey);
  const [method, setMethod] = useState<"courier" | "pickup">("courier");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Error | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [phone, setPhone] = useState("");
  const telegram = useTelegram();
  const person = telegram?.initDataUnsafe.user;
  const error = failure instanceof ApiError ? failure : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { pickup_branch, ...form } = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setFailure(null);
    try {
      const order = await api<Created>("store/orders/", {
        method: "POST",
        key,
        body: {
          ...form,
          pickup_branch: Number(pickup_branch) || null,
          items: cart.rows.map(({ variant, quantity }) => ({ variant, quantity })),
          expected_total: cart.total,
        },
      });
      rememberOrder({ number: order.number, phone: String(form.phone) });
      if (order.payment_url) window.location.assign(order.payment_url);
      setCreated(order);
      clearCart();
      window.scrollTo(0, 0);
    } catch (reason) {
      setFailure(reason as Error);
      if (reason instanceof ApiError && reason.status === 409) {
        cart.reload();
        setKey(newKey());
      }
    } finally {
      setSaving(false);
    }
  }

  if (created) {
    return (
      <div role="status" className="glass mx-auto max-w-xl rounded-panel p-8 text-center sm:p-11">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-success-soft text-success">
          <CircleCheck size={34} strokeWidth={1.75} aria-hidden />
        </span>
        <h1 className="mt-5 text-2xl font-extrabold sm:text-3xl">Buyurtmangiz qabul qilindi!</h1>
        <div className="mt-5 inline-flex flex-col items-center rounded-card border border-line bg-canvas px-6 py-4">
          <span className="text-xs font-bold tracking-wider text-muted uppercase">Buyurtma raqami</span>
          <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums">{created.number}</p>
          <p className="mt-1 text-sm font-bold text-accent tabular-nums">{formatMoney(created.total)}</p>
        </div>
        <p className="mt-5 text-sm leading-relaxed text-muted">
          Tasdiqlash uchun mutaxassisimiz tez orada qo&apos;ng&apos;iroq qiladi.{" "}
          {telegram ? 'Buyurtma holati "Buyurtmalarim" bo\'limida ko\'rinadi.' : "Buyurtma raqamini saqlab qo'ying: u va telefon raqamingiz orqali holatni kuzatasiz."}
        </p>
        {telegram && <AllowMessages />}
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/buyurtma/holat" className={linkButton}>{telegram ? "Buyurtmalarim" : "Buyurtma holati"}</Link>
          <Link href="/katalog" className={linkSecondary}>Katalogga qaytish</Link>
        </div>
      </div>
    );
  }
  if (cart.empty) return <EmptyCart removed={cart.removed} />;
  return (
    <DataState query={{ isPending: cart.loading && !cart.error, error: cart.rows.length ? null : cart.error, refetch: cart.reload }}>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight sm:text-4xl">Buyurtma berish</h1>
      <form method="post" onSubmit={submit} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="space-y-5">
          <section className="glass rounded-panel p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="grid size-7 place-items-center rounded-full bg-brand text-xs font-extrabold text-white">1</span>
              <h2 className="text-lg font-extrabold">Aloqa ma&apos;lumotlari</h2>
            </div>
            {telegram?.isVersionAtLeast("6.9") && (
              <Button variant="secondary" className="mb-4 w-full rounded-full sm:w-auto" onClick={() => telegram.requestContact((sent, event) => {
                const number = sent && event?.responseUnsafe?.contact?.phone_number;
                if (number) setPhone(number.startsWith("+") ? number : `+${number}`);
              })}>
                Telegram raqamimni qo&apos;yish
              </Button>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField key={telegram ? "telegram" : "sayt"} defaultValue={[person?.first_name, person?.last_name].filter(Boolean).join(" ")} label="Ismingiz" name="name" placeholder="Ism va familiya" autoComplete="name" required maxLength={150} error={error?.field("name")} />
              <TextField label="Telefon raqamingiz" name="phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" placeholder="+998 90 123 45 67" required maxLength={30} error={error?.field("phone")} />
            </div>
          </section>

          <section className="glass rounded-panel p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="grid size-7 place-items-center rounded-full bg-brand text-xs font-extrabold text-white">2</span>
              <h2 className="text-lg font-extrabold">Yetkazib berish usuli</h2>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Choice name="delivery_method" value="courier" checked={method === "courier"} onChange={() => setMethod("courier")}><b>Yetkazib berish</b></Choice>
              {info.branches.length > 0 && <Choice name="delivery_method" value="pickup" checked={method === "pickup"} onChange={() => setMethod("pickup")}><b>Do&apos;kondan olib ketaman</b></Choice>}
            </div>
            <div className="mt-4">
              {method === "courier" ? (
                <TextField label="Manzil" name="address" autoComplete="street-address" required maxLength={255} placeholder="Shahar, tuman, ko'cha, uy" hint="Yetkazish narxini operator tasdiqlaganda aytadi" error={error?.field("address")} />
              ) : (
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">Filialni tanlang</legend>
                  <div className="grid gap-2">
                    {info.branches.map((branch) => (
                      <Choice key={branch.id} name="pickup_branch" value={String(branch.id)} checked={info.branches.length === 1}>
                        <b className="block">{branch.name}</b>
                        <span className="text-xs text-muted">{[branch.address, branch.phone].filter(Boolean).join(" • ")}</span>
                      </Choice>
                    ))}
                  </div>
                  {error?.field("pickup_branch") && <p className="mt-2 text-sm text-danger">{error.field("pickup_branch")}</p>}
                </fieldset>
              )}
            </div>
            <div className="mt-4"><TextArea label="Izoh (ixtiyoriy)" name="comment" placeholder="Qavat, lift, qulay vaqt..." maxLength={1000} rows={2} /></div>
          </section>

          <section className="glass rounded-panel p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="grid size-7 place-items-center rounded-full bg-brand text-xs font-extrabold text-white">3</span>
              <h2 className="text-lg font-extrabold">To&apos;lov turi</h2>
            </div>
            <div className="grid gap-2">
              {info.payment_options.map((option, index) => (
                <Choice key={option.code} name="payment_provider" value={option.code} checked={index === 0}>
                  <b>{option.label}</b>
                </Choice>
              ))}
            </div>
          </section>
        </div>

        <aside className="glass rounded-panel p-6 lg:sticky lg:top-24">
          <h2 className="text-lg font-extrabold">Buyurtma tarkibi</h2>
          <ul className="mt-3 divide-y divide-line text-sm">
            {cart.rows.map((row) => (
              <li key={row.variant} className="flex justify-between gap-3 py-3">
                <span className="min-w-0">
                  <b className="block truncate font-semibold">{row.name}</b>
                  <span className="block text-xs text-muted">{[row.color, `${row.quantity} dona`].filter(Boolean).join(" • ")}</span>
                </span>
                <span className="font-bold whitespace-nowrap tabular-nums">{formatMoney(Number(row.price) * row.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-line pt-4">
            <span className="text-sm font-bold text-muted">Jami</span>
            <span className="text-xl font-extrabold tabular-nums">{formatMoney(cart.total)}</span>
          </div>
          {failure && <div className="mt-4"><Alert>{error?.detail ?? failure.message}</Alert></div>}
          <Button type="submit" size="lg" loading={saving} className="mt-5 w-full rounded-full">
            Buyurtma berish <ArrowRight size={17} aria-hidden />
          </Button>
          <p className="mt-3 flex items-center gap-2 text-xs text-muted">
            <ShieldCheck size={15} aria-hidden className="shrink-0 text-success" />
            Hozir pul yechilmaydi. Avval operator qo&apos;ng&apos;iroq qilib tasdiqlaydi.
          </p>
        </aside>
      </form>
    </DataState>
  );
}
