import { ArrowLeft, ArrowRight, SearchX, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { permanentRedirect } from "next/navigation";

import { query } from "@/lib/api";
import { getCategories, getFacets, getProducts, slugId } from "@/lib/store";

import { Filters } from "./filters";
import { Crumbs, Picture, ProductGrid } from "./parts";
import { linkButton, linkSecondary } from "./styles";

export type Search = Promise<Record<string, string | string[] | undefined>>;

const KEYS = ["search", "brand", "color", "material", "price_min", "price_max", "in_stock", "on_sale", "ordering"] as const;
const PAGE_SIZE = 24;

async function readFilters(search: Search) {
  const raw = await search;
  const one = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string) : "");
  const filters = Object.fromEntries(KEYS.map((key) => [key, one(key)])) as Record<(typeof KEYS)[number], string>;
  return { filters, page: Math.max(1, Math.trunc(Number(one("page"))) || 1) };
}

async function findCategory(slug?: string) {
  if (!slug) return undefined;
  const id = slugId(slug);
  return (await getCategories()).find((category) => category.id === id);
}

export async function catalogMetadata(search: Search, slug?: string): Promise<Metadata> {
  const { filters, page } = await readFilters(search);
  const category = await findCategory(slug);
  const path = category ? `/katalog/${category.slug}` : "/katalog";
  const title = filters.search ? `Qidiruv: ${filters.search}` : (category?.name ?? "Katalog");
  return {
    title: page > 1 ? `${title}, ${page}-sahifa` : title,
    description: category ? `${category.name}: narxlar, ranglar va o'lchamlar.` : "Ofis va uy mebellari katalogi: narxlar, ranglar va o'lchamlar.",
    alternates: { canonical: page > 1 ? `${path}?page=${page}` : path },
    robots: Object.values(filters).some(Boolean) ? { index: false, follow: true } : undefined,
  };
}

export async function Catalog({ search, slug }: { search: Search; slug?: string }) {
  const { filters, page } = await readFilters(search);
  const category = await findCategory(slug);
  if (slug && category && slug !== category.slug) permanentRedirect(`/katalog/${category.slug}`);
  const scope = { category: slug ? slugId(slug) : undefined, search: filters.search };
  const [categories, facets, products] = await Promise.all([
    getCategories(),
    getFacets(scope),
    getProducts({ ...filters, ...scope, page, page_size: PAGE_SIZE }),
  ]);
  const path = category ? `/katalog/${category.slug}` : "/katalog";
  const parent = categories.find((item) => item.id === category?.parent);
  const children = categories.filter((item) => item.parent === (category?.id ?? null));
  const siblings = children.length || !category ? children : categories.filter((item) => item.parent === category.parent);
  const pageLink = (next: number) => `${path}?${query({ ...filters, page: next > 1 ? next : undefined })}`;
  const totalPages = Math.max(1, Math.ceil(products.count / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div>
        <Crumbs items={[{ name: "Katalog", href: "/katalog" }, ...[parent, category].flatMap((item) => (item ? [{ name: item.name, href: `/katalog/${item.slug}` }] : []))]} />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
              {filters.search ? `“${filters.search}” bo'yicha qidiruv` : (category?.name ?? "Katalog")}
            </h1>
            <p className="mt-1.5 text-sm font-medium text-muted tabular-nums">
              {products.count} ta mahsulot topildi
            </p>
          </div>
          {filters.search && (
            <Link href="/katalog" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-bold text-ink transition-colors hover:border-edge hover:text-accent">
              <X size={14} aria-hidden /> Qidiruvni tozalash
            </Link>
          )}
        </div>
      </div>

      {!filters.search && siblings.length > 0 && (
        <nav aria-label="Bo'limlar" className="no-bar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {siblings.map((item) => (
            <Link
              key={item.id}
              href={`/katalog/${item.slug}`}
              aria-current={item.id === category?.id ? "page" : undefined}
              className="glass group inline-flex min-h-13 shrink-0 items-center gap-3 rounded-2xl py-1.5 pr-4 pl-1.5 text-sm font-bold transition-all hover:border-edge hover:shadow-lift aria-[current=page]:border-brand aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-deep"
            >
              <Picture src={item.image} alt="" className="size-10 rounded-xl bg-subtle" />
              <span>{item.name}</span>
              <span className="text-xs font-semibold text-muted tabular-nums">({item.products})</span>
            </Link>
          ))}
        </nav>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[16.5rem_minmax(0,1fr)]">
        <Filters path={path} facets={facets} value={filters} />
        <div>
          {products.results.length ? (
            <ProductGrid products={products.results} eager={4} columns="list" />
          ) : (
            <div className="glass grid justify-items-center rounded-panel p-10 text-center sm:p-14">
              <span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
                <SearchX size={26} aria-hidden />
              </span>
              <p className="mt-4 text-xl font-extrabold">Mos mahsulot topilmadi</p>
              <p className="mt-1.5 max-w-sm text-sm text-muted">Filtrlarni kamaytirib ko&apos;ring yoki boshqa kalit so&apos;z bilan qidiring.</p>
              <Link href="/katalog" className={`${linkButton} mt-6`}>Butun katalogni ko&apos;rish</Link>
            </div>
          )}
          {(products.previous || products.next) && (
            <nav aria-label="Sahifalar" className="mt-8 flex items-center justify-center gap-3 text-sm">
              {products.previous && (
                <Link href={pageLink(page - 1)} className={linkSecondary}>
                  <ArrowLeft size={16} aria-hidden /> Oldingi
                </Link>
              )}
              <span className="rounded-full border border-line bg-surface px-4 py-2 font-bold tabular-nums">
                {page} / {totalPages}
              </span>
              {products.next && (
                <Link href={pageLink(page + 1)} className={linkSecondary}>
                  Keyingi <ArrowRight size={16} aria-hidden />
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
