"use client";

import { ArrowRight, Check, Minus, Phone, Plus, ShieldCheck, ShoppingCart, Truck, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui";
import { Tabs, toast } from "@/components/ui/controls";
import { addToCart, MAX_LINES, MAX_QUANTITY, useCart } from "@/lib/cart";
import { formatMoney } from "@/lib/format";
import type { StoreVariant } from "@/types/store";

import { FavoriteButton } from "./favorite-button";
import { discount, Picture, Stock, Swatch } from "./parts";
import { linkSecondary } from "./styles";

export const dimensions = ({ length_mm, width_mm, height_mm }: StoreVariant) =>
  [length_mm, width_mm, height_mm].filter(Boolean).join(" × ");

const variantLabel = (variant: StoreVariant) =>
  [variant.color, variant.material, dimensions(variant) && `${dimensions(variant)} mm`].filter(Boolean).join(", ") || variant.sku;

export function QuantityInput({ value, onChange, label }: { value: number; onChange: (value: number) => void; label: string }) {
  return (
    <div className="inline-flex items-center rounded-full border border-line bg-surface p-0.5 shadow-2xs">
      <Button variant="ghost" icon className="size-10 rounded-full" aria-label={`${label}: kamaytirish`} disabled={value <= 1} onClick={() => onChange(value - 1)}>
        <Minus size={16} />
      </Button>
      <span aria-live="polite" className="min-w-9 text-center text-sm font-extrabold tabular-nums">
        {value}<span className="sr-only"> dona</span>
      </span>
      <Button variant="ghost" icon className="size-10 rounded-full" aria-label={`${label}: ko'paytirish`} disabled={value >= MAX_QUANTITY} onClick={() => onChange(value + 1)}>
        <Plus size={16} />
      </Button>
    </div>
  );
}

const perks = [
  [ShieldCheck, "Rasmiy sifat kafolati"],
  [Wallet, "To'lov mahsulotni qabul qilganda"],
  [Phone, "Operator qo'ng'iroq qilib tasdiqlaydi"],
  [Truck, "Yetkazib berish yoki do'kondan olib ketish"],
] as const;

export function Buy({
  productId,
  variants,
  name,
  description,
}: {
  productId?: number;
  variants: StoreVariant[];
  name: string;
  description?: string;
}) {
  const [selected, setSelected] = useState(() => variants.find((variant) => variant.availability !== "on_order") ?? variants[0]);
  const [quantity, setCount] = useState(1);
  const [added, setAdded] = useState(false);
  const cart = useCart();
  const full = (cart?.length ?? 0) >= MAX_LINES && !cart?.some((line) => line.variant === selected.id);
  const size = dimensions(selected);
  const pct = discount(selected);
  const facts = [
    ["Artikul (SKU)", selected.sku],
    ["Rangi", selected.color],
    ["Materiali", selected.material],
    ["O'lchami (U × E × B)", size && `${size} mm`],
  ].filter(([, value]) => value);

  const tabItems = [
    ...(description
      ? [{ name: "Tavsif", content: <p className="max-w-prose text-sm leading-relaxed whitespace-pre-line text-muted">{description}</p> }]
      : []),
    {
      name: "Texnik xususiyatlar",
      content: (
        <dl className="divide-y divide-line text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2.5">
              <dt className="text-muted">{label}</dt>
              <dd className="text-right font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ),
    },
    {
      name: "Yetkazib berish",
      content: (
        <p className="text-sm leading-relaxed text-muted">
          Buyurtma qabul qilingach, operatorimiz siz bilan bog&apos;lanib yetkazib berish va o&apos;rnatish vaqtini kelishadi. Mahsulotni filiallarimizdan o&apos;zingiz ham olib ketishingiz mumkin.
        </p>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Price & Availability Panel */}
      <div className="glass rounded-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Stock value={selected.availability} />
          <span className="font-mono text-xs font-semibold text-muted">SKU: {selected.sku}</span>
        </div>

        <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
          <p className="text-3xl font-extrabold tracking-tight sm:text-4xl">{formatMoney(selected.price)}</p>
          {selected.old_price && (
            <s className="text-base font-semibold text-muted">
              <span className="sr-only">Oldingi narxi: </span>
              {formatMoney(selected.old_price)}
            </s>
          )}
          {pct > 0 && (
            <span className="rounded-full bg-brand px-2.5 py-1 text-xs leading-none font-extrabold text-white">
              −{pct}%
            </span>
          )}
        </div>

        {selected.availability === "on_order" && (
          <p className="mt-2 text-xs font-medium text-muted">
            Hozir omborda yo&apos;q. Buyurtma bersangiz, tayyorlanish muddatini operator telefonda aytadi.
          </p>
        )}

        {variants.length > 1 && (
          <fieldset className="mt-5 border-t border-line pt-5">
            <legend className="mb-2.5 text-xs font-extrabold tracking-wider text-muted uppercase">Variant va rang tanlash</legend>
            <div className="flex flex-wrap gap-2">
              {variants.map((variant) => (
                <label
                  key={variant.id}
                  className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-control border border-line bg-canvas/60 px-3.5 text-sm font-semibold transition-all hover:border-edge has-checked:border-brand has-checked:bg-accent-soft has-checked:text-accent-deep has-checked:ring-1 has-checked:ring-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
                >
                  <input
                    type="radio"
                    name="variant"
                    className="sr-only"
                    checked={variant.id === selected.id}
                    onChange={() => {
                      setSelected(variant);
                      setAdded(false);
                    }}
                  />
                  <Swatch color={variant.color} className="size-5" />
                  <span>{variantLabel(variant)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {/* Sticky Purchase Action Bar */}
        <div className="mt-6 flex flex-wrap items-center gap-2.5 max-sm:frosted max-sm:sticky max-sm:bottom-[calc(4rem+env(safe-area-inset-bottom))] max-sm:z-20 max-sm:-mx-5 max-sm:border-y max-sm:border-line max-sm:px-5 max-sm:py-3">
          <QuantityInput
            label={name}
            value={quantity}
            onChange={(value) => {
              setCount(value);
              setAdded(false);
            }}
          />
          <Button
            size="lg"
            className="flex-1 rounded-full px-7"
            disabled={full}
            onClick={() => {
              addToCart(selected.id, quantity);
              setAdded(true);
              toast("Savatga qo'shildi");
            }}
          >
            <ShoppingCart size={18} aria-hidden /> Savatga qo&apos;shish
          </Button>
          {productId && (
            <FavoriteButton id={productId} name={name} className="size-12 border border-line bg-surface shadow-none hover:border-edge" />
          )}
          {added && (
            <Link href="/savat" className={`${linkSecondary} w-full`}>
              Savatga o&apos;tish <ArrowRight size={16} aria-hidden />
            </Link>
          )}
        </div>

        {(added || full) && (
          <p role="status" className="mt-3 text-sm font-semibold">
            {added && <span className="inline-flex items-center gap-1.5 text-success"><Check size={16} /> Mahsulot savatchaga qo&apos;shildi</span>}
            {full && <span className="text-danger">Savat to&apos;lgan. Avval buyurtma bering.</span>}
          </p>
        )}

        <ul className="mt-5 grid gap-2.5 rounded-card border border-line/70 bg-canvas/65 p-4 text-xs font-semibold sm:grid-cols-2">
          {perks.map(([Icon, text]) => (
            <li key={text} className="flex items-center gap-2.5 text-ink">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
                <Icon size={15} aria-hidden />
              </span>
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Product Info Tabs */}
      <div className="glass rounded-panel p-5 sm:p-6">
        <Tabs label="Mahsulot ma'lumotlari" items={tabItems} />
      </div>
    </div>
  );
}

export function Gallery({ images, name }: { images: string[]; name: string }) {
  const [index, setIndex] = useState(0);
  return (
    <div className="lg:sticky lg:top-24">
      <div className="glass relative overflow-hidden rounded-panel bg-subtle/60">
        <Picture src={images[index] ?? null} alt={name} eager className="aspect-4/3 w-full" />
        {images.length > 1 && (
          <span className="frosted absolute right-3.5 bottom-3.5 rounded-full border border-line/80 px-3 py-1 text-xs font-extrabold tabular-nums">
            {index + 1} / {images.length}
          </span>
        )}
      </div>
      {images.length > 1 && (
        <div className="no-bar mt-3.5 flex gap-2.5 overflow-x-auto p-1">
          {images.map((image, position) => (
            <button
              key={image}
              type="button"
              aria-label={`${position + 1}-rasm`}
              aria-pressed={position === index}
              onClick={() => setIndex(position)}
              className="shrink-0 overflow-hidden rounded-2xl border-2 border-line bg-subtle/60 transition-all hover:border-edge aria-pressed:border-brand aria-pressed:ring-2 aria-pressed:ring-brand/25"
            >
              <Picture src={image} alt="" className="h-18 w-24" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
