"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download, ImageOff, Plus, Search, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";

import { Badge, Button, DataState, PageHeader, Pager, SelectField, TextField } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { ProductImportModal } from "@/features/catalog/product-import";
import { indent, useBrands, useCategories } from "@/features/catalog/use-references";
import { SectionReport } from "@/features/reports/section-report";
import { api, download, query as toQuery } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { Page, Product } from "@/types/api";

function priceRange({ variants }: Product): string {
  const prices = variants.map((variant) => Number(variant.price));
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  return low === high ? formatMoney(low) : `${formatMoney(low)} dan`;
}

export default function ProductsPage() {
  const isAdmin = useAuth().user?.role === "super_admin";
  const router = useRouter();
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [filters, setFilters] = useState({ search: "", category: "", brand: "", is_active: "true", page: 1 });
  const params = toQuery(useDeferredValue(filters));
  const categories = useCategories();
  const brands = useBrands();
  const query = useQuery({
    queryKey: ["products", params],
    queryFn: () => api<Page<Product>>(`products/?${params}`),
    placeholderData: keepPreviousData,
  });
  const set = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change });

  async function handleExport() {
    setExporting(true);
    try {
      await download(`products/export/?${toQuery({ search: filters.search, category: filters.category, brand: filters.brand, is_active: filters.is_active })}`, "everest_mahsulotlar.xlsx");
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Mahsulotlar"
        subtitle="Katalog, tavsiya narxlar, variantlar va Excel import/eksport"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" className="rounded-full" loading={exporting} onClick={handleExport}>
              <Download size={16} aria-hidden /> Excel eksport
            </Button>
            {isAdmin && (
              <>
                <Button variant="secondary" className="rounded-full" onClick={() => setImporting(true)}>
                  <Upload size={16} aria-hidden /> Excel import
                </Button>
                <Button className="rounded-full px-5" onClick={() => router.push("/erp/products/new")}>
                  <Plus size={18} /> Mahsulot qo&apos;shish
                </Button>
              </>
            )}
          </div>
        }
      />
      <SectionReport code="products" />
      <div className="glass mb-5 rounded-panel p-4">
        <div className="filters grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <TextField label="Qidirish" type="search" leading={<Search size={16} />} placeholder="Nom, SKU, shtrix-kod, rang" value={filters.search} onChange={(e) => set({ search: e.target.value })} />
          <SelectField label="Kategoriya" value={filters.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="">Barchasi</option>
            {categories.data?.map((category) => (
              <option key={category.id} value={category.id}>{indent(category)}</option>
            ))}
          </SelectField>
          <SelectField label="Brend" value={filters.brand} onChange={(e) => set({ brand: e.target.value })}>
            <option value="">Barchasi</option>
            {brands.data?.map((brand) => (
              <option key={brand.id} value={brand.id}>{brand.name}</option>
            ))}
          </SelectField>
          <SelectField label="Holati" value={filters.is_active} onChange={(e) => set({ is_active: e.target.value })}>
            <option value="true">Aktiv</option>
            <option value="false">Arxiv</option>
            <option value="">Barchasi</option>
          </SelectField>
        </div>
      </div>
      <DataState query={query} empty={query.data?.count === 0 && "Mahsulot topilmadi."}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {query.data?.results.map((product) => (
            <Link key={product.id} href={`/erp/products/${product.id}`} className="glass group flex gap-4 rounded-card p-3.5 transition-all hover:-translate-y-0.5 hover:border-edge hover:shadow-lift">
              {product.images[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={product.images[0].url} alt="" loading="lazy" className="h-24 w-32 shrink-0 rounded-xl bg-subtle object-cover" />
              ) : (
                <span className="grid h-24 w-32 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold"><ImageOff size={22} /></span>
              )}
              <span className="min-w-0 flex-1 py-0.5 text-sm">
                <span className="block truncate text-base font-bold transition-colors group-hover:text-accent">{product.name}</span>
                <span className="mt-0.5 block truncate text-xs text-muted">{[product.category_name, product.brand_name].filter(Boolean).join(" • ")}</span>
                <span className="mt-2 block text-base font-extrabold tabular-nums">{priceRange(product)}</span>
                <span className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone={product.is_active ? "success" : "danger"} dot>{product.is_active ? "Faol" : "Arxiv"}</Badge>
                  {product.variants.length > 1 && <Badge>{product.variants.length} variant</Badge>}
                </span>
              </span>
            </Link>
          ))}
        </div>
        <Pager data={query.data} page={filters.page} onPage={(page) => set({ page })} />
      </DataState>
      {importing && <ProductImportModal onClose={() => setImporting(false)} />}
    </>
  );
}
