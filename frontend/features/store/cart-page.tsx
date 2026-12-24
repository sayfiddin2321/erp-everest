"use client";

import { ArrowRight, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import Link from "next/link";

import { Alert, Button, DataState } from "@/components/ui";
import { setQuantity } from "@/lib/cart";
import { formatMoney } from "@/lib/format";

import { QuantityInput } from "./buy";
import { Picture, Stock } from "./parts";
import { linkButton, linkSecondary } from "./styles";
import { useCartItems } from "./use-cart-items";

export function EmptyCart({ removed }: { removed?: boolean }) {
  return (
    <div className="glass overflow-hidden rounded-panel pb-12 text-center">
      <div className="relative mb-8 h-48 w-full overflow-hidden sm:h-64">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/sahna/kunduz.webp" alt="" className="h-full w-full object-cover object-[72%_75%] dark:hidden" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/sahna/oqshom.webp" alt="" className="hidden h-full w-full object-cover object-[72%_75%] dark:block" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-linear-to-t from-surface via-surface/35 to-transparent" />
      </div>
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
        <ShoppingBag size={26} aria-hidden />
      </span>
      <p className="mt-4 font-display text-2xl font-extrabold">Savatchangiz bo&apos;sh</p>
      <p className="mt-1.5 text-sm text-muted">
        {removed ? "Savatdagi mahsulot endi sotuvda mavjud emas." : "Katalogdan ofisingiz uchun mos mebellarni tanlang."}
      </p>
      <Link href="/katalog" className={`${linkButton} mt-6`}>
        Katalogga o&apos;tish <ArrowRight size={17} aria-hidden />
      </Link>
    </div>
  );
}

export function CartPage() {
  const cart = useCartItems();
  if (cart.empty) return <EmptyCart removed={cart.removed} />;
  const itemsCount = cart.rows.reduce((acc, row) => acc + row.quantity, 0);

  return (
    <DataState query={{ isPending: cart.loading && !cart.error, error: cart.rows.length ? null : cart.error, refetch: cart.reload }}>
      {cart.removed && (
        <div className="mb-4">
          <Alert tone="warning">Endi sotilmaydigan mahsulot savatdan olib tashlandi.</Alert>
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <ul className="glass divide-y divide-line rounded-panel">
          {cart.rows.map((row) => (
            <li key={row.variant} className="flex gap-4 p-4 sm:gap-5 sm:p-6">
              <Link href={`/mahsulot/${row.slug}`} className="shrink-0 overflow-hidden rounded-2xl bg-subtle/60">
                <Picture src={row.image} alt="" className="size-24 sm:h-28 sm:w-36" />
              </Link>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/mahsulot/${row.slug}`} className="block truncate text-base font-extrabold transition-colors hover:text-accent">
                      {row.name}
                    </Link>
                    <p className="mt-0.5 text-xs font-medium text-muted">{[row.color, row.material].filter(Boolean).join(" • ")}</p>
                  </div>
                  <Button
                    variant="ghost"
                    icon
                    className="size-9 rounded-full text-muted hover:bg-danger-soft hover:text-danger"
                    aria-label={`${row.name}: savatdan olish`}
                    onClick={() => setQuantity(row.variant, 0)}
                  >
                    <Trash2 size={17} />
                  </Button>
                </div>
                <div className="mt-2"><Stock value={row.availability} /></div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <QuantityInput label={row.name} value={row.quantity} onChange={(value) => setQuantity(row.variant, value)} />
                  <p className="text-base font-extrabold tabular-nums sm:text-lg">{formatMoney(Number(row.price) * row.quantity)}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <aside className="glass space-y-5 rounded-panel p-6 lg:sticky lg:top-24">
          <h2 className="text-lg font-extrabold">Buyurtma xulosasi</h2>
          <dl className="space-y-2.5 border-y border-line py-4 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Mahsulotlar ({itemsCount} dona)</dt>
              <dd className="font-bold tabular-nums">{formatMoney(cart.total)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Yetkazib berish</dt>
              <dd className="font-semibold text-muted">Operator tasdiqlaydi</dd>
            </div>
          </dl>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-bold text-muted">Jami to&apos;lov</span>
            <span className="text-2xl font-extrabold tabular-nums">{formatMoney(cart.total)}</span>
          </div>
          <div className="space-y-2.5">
            <Link href="/buyurtma" className={`${linkButton} w-full`}>
              Rasmiylashtirish <ArrowRight size={17} aria-hidden />
            </Link>
            <Link href="/katalog" className={`${linkSecondary} w-full`}>
              Xaridni davom ettirish
            </Link>
          </div>
          <p className="flex items-center gap-2 text-xs text-muted">
            <ShieldCheck size={16} aria-hidden className="shrink-0 text-success" />
            Oldindan to&apos;lov shart emas — qabul qilganda to&apos;laysiz.
          </p>
        </aside>
      </div>
    </DataState>
  );
}
