import { Armchair, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { Availability, StoreProduct } from "@/types/store";

import { FavoriteButton } from "./favorite-button";

const states: Record<Availability, { label: string; tone: "success" | "gold" | "sky" }> = {
  in_stock: { label: "Mavjud", tone: "success" },
  low: { label: "Kam qoldi", tone: "gold" },
  on_order: { label: "Buyurtma asosida", tone: "sky" },
};

export const Stock = ({ value }: { value: Availability }) => <Badge tone={states[value].tone} dot>{states[value].label}</Badge>;

/** Rang nomidagi asosiy so'z. Uzunroq (aniqroq) nomlar birinchi tekshiriladi. */
const swatches: [string, string][] = [
  ["to'q eman", "#6b4a2f"], ["kulrang-ko'k", "#7b8f9c"], ["moviy-yashil", "#2f6b6b"], ["g'isht", "#b4532f"], ["och kulrang", "#c9cbce"],
  ["yong'oq", "#7d4f30"], ["eman", "#cfa371"], ["venge", "#3b2620"], ["olxa", "#8a4b32"], ["bordo", "#8c2338"], ["qizil", "#c02f36"],
  ["sariq", "#d9982f"], ["yashil", "#4f6f5c"], ["ko'k", "#3f6ea3"], ["moviy", "#5f9fc4"], ["jigar", "#6e4a35"], ["bej", "#dcc9a8"],
  ["pushti", "#dba0a8"], ["kulrang", "#8d9096"], ["qora", "#242326"], ["oq", "#f7f5f0"],
];

export function swatch(color: string): string | null {
  const name = color.toLowerCase().replace(/[ʻʼ‘’`]/g, "'");
  return swatches.find(([key]) => name.includes(key))?.[1] ?? null;
}

export function Swatch({ color, className = "size-3.5" }: { color: string; className?: string }) {
  const value = swatch(color);
  if (!value) return null;
  return <span aria-hidden className={`inline-block shrink-0 rounded-full border border-black/15 shadow-2xs dark:border-white/30 ${className}`} style={{ background: value }} />;
}

/** Rasm bo'lmasa ham kartochka shakli buzilmaydi. */
export function Picture({ src, alt, className = "", eager = false }: { src: string | null; alt: string; className?: string; eager?: boolean }) {
  if (!src) {
    return (
      <div className={`grid place-items-center bg-subtle text-muted/60 ${className}`}>
        <Armchair size={44} strokeWidth={1.25} aria-hidden />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} className={`object-cover ${className}`} />;
}

/** Chegirma foizi: butun songa yaqinlashtiriladi. */
export function discount({ price, old_price }: { price: string; old_price: string | null }): number {
  return old_price ? Math.round((1 - Number(price) / Number(old_price)) * 100) : 0;
}

export function ProductCard({ product, eager = false }: { product: StoreProduct; eager?: boolean }) {
  const percent = discount(product);
  return (
    <article className="glass group relative flex h-full flex-col overflow-hidden rounded-card transition-all duration-300 hover:-translate-y-0.5 hover:border-edge hover:shadow-lift">
      <div className="relative overflow-hidden bg-subtle/60">
        <Picture src={product.image} alt="" eager={eager} className="aspect-4/3 w-full transition-transform duration-500 ease-out group-hover:scale-[1.05]" />
      </div>

      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        {product.category_name && (
          <span className="mb-1 truncate text-[0.7rem] font-semibold tracking-wide text-muted uppercase">
            {product.category_name}
          </span>
        )}
        <h3 className="line-clamp-2 text-[0.9375rem] leading-snug font-bold text-pretty transition-colors group-hover:text-accent">
          <Link href={`/mahsulot/${product.slug}`} className="after:absolute after:inset-0">
            {product.name}
          </Link>
        </h3>

        {product.colors.length > 1 && (
          <span className="mt-2.5 flex items-center gap-1.5" title={product.colors.join(", ")}>
            <span className="sr-only">Ranglari: {product.colors.join(", ")}</span>
            {product.colors.slice(0, 5).map((color) => <Swatch key={color} color={color} />)}
            {product.colors.length > 5 && <span className="text-[0.6875rem] font-semibold text-muted">+{product.colors.length - 5}</span>}
          </span>
        )}

        <div className="mt-auto flex items-end justify-between gap-2 pt-3">
          <p className="min-w-0 tabular-nums">
            <b className="block text-[0.975rem] leading-tight font-extrabold whitespace-nowrap sm:text-[1.0625rem]">
              {formatMoney(product.price)}
              {product.has_more_prices && <span className="text-xs font-semibold text-muted"> dan</span>}
            </b>
            {product.old_price && (
              <s className="mt-0.5 block text-xs font-medium text-muted">
                <span className="sr-only">Oldingi narxi: </span>
                {formatMoney(product.old_price)}
              </s>
            )}
          </p>
          <span
            aria-hidden
            className="hidden size-8 shrink-0 place-items-center rounded-full border border-line bg-canvas text-muted transition-all duration-200 group-hover:border-brand group-hover:bg-brand group-hover:text-white sm:grid"
          >
            <ArrowUpRight size={15} />
          </span>
        </div>
      </div>

      <span className="pointer-events-none absolute top-2.5 right-12 left-2.5 flex flex-col items-start gap-1">
        {percent > 0 && (
          <span className="rounded-full bg-brand px-2 py-0.5 text-[0.6875rem] leading-tight font-extrabold text-white shadow-xs tabular-nums">
            −{percent}%
          </span>
        )}
        {product.availability !== "in_stock" && (
          <span className="max-w-full [&>*]:max-w-full [&>*]:truncate [&>*]:text-[0.65rem]">
            <Stock value={product.availability} />
          </span>
        )}
      </span>
      <FavoriteButton id={product.id} name={product.name} className="absolute top-2.5 right-2.5 z-10 backdrop-blur-md" />
    </article>
  );
}

/** Toq qolgan kartochka oxirgi qatorda yolg'iz turmasin: beshtalikda planshetga uchtasi chiqadi. */
const grids = {
  3: "sm:grid-cols-3 max-sm:[&>li:nth-child(3)]:hidden",
  4: "sm:grid-cols-3 lg:grid-cols-4",
  5: "sm:grid-cols-3 lg:grid-cols-5 max-lg:[&>li:nth-child(5)]:hidden sm:max-lg:[&>li:nth-child(4)]:hidden",
  list: "sm:grid-cols-3",
};

export function ProductGrid({ products, eager = 0, columns = 4 }: { products: StoreProduct[]; eager?: number; columns?: keyof typeof grids }) {
  return (
    <ul className={`grid grid-cols-2 gap-3.5 sm:gap-5 ${grids[columns]}`}>
      {products.map((product, index) => <li key={product.id}><ProductCard product={product} eager={index < eager} /></li>)}
    </ul>
  );
}

export function Crumbs({ items }: { items: { name: string; href: string }[] }) {
  return (
    <nav aria-label="Joylashuv" className="mb-4 text-sm text-muted">
      <ol className="flex flex-wrap gap-x-2">
        {[{ name: "Bosh sahifa", href: "/" }, ...items].map(({ name, href }) => (
          <li key={href} className="flex gap-2 not-first:before:content-['/']">
            <Link href={href} className="transition-colors hover:text-accent">{name}</Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Qidiruv tizimlari uchun ma'lumot. "<" almashtiriladi, mahsulot nomi skriptni yopa olmaydi. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export function TextPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <div className="overflow-hidden rounded-panel bg-shell text-white shadow-card lg:sticky lg:top-28">
        <h1 className="p-6 text-3xl font-extrabold text-balance sm:p-8 sm:text-4xl">{title}</h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/sahna/oqshom.webp" alt="" className="aspect-4/3 w-full object-cover object-[72%_50%]" />
      </div>
      <div className="glass space-y-8 rounded-panel p-6 leading-relaxed sm:p-9">{children}</div>
    </article>
  );
}

export const phoneHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, "")}`;
