"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Alert, Button, Checkbox, PageHeader, SelectField, TextArea, TextField } from "@/components/ui";
import { indent, useBrands, useCategories } from "@/features/catalog/use-references";
import { api, ApiError } from "@/lib/api";
import type { Branch, Page, Product, Variant } from "@/types/api";

const FIELDS = ["sku", "barcode", "color", "material", "length_mm", "width_mm", "height_mm", "price", "online_price", "min_stock"] as const;
type Row = Record<(typeof FIELDS)[number], string> & {
  key: string;
  id?: number;
  is_active: boolean;
  prices: Record<number, string>;
};

// DRF "2500000.00" qaytaradi; formada ortiqcha nollar ko'rinmasin.
const plain = (value: string) => String(Number(value));

function toRow(variant?: Variant): Row {
  const text = (value: string | number | null | undefined) => (value == null ? "" : String(value));
  return {
    key: variant ? `v${variant.id}` : crypto.randomUUID(),
    id: variant?.id,
    sku: text(variant?.sku),
    barcode: text(variant?.barcode),
    color: text(variant?.color),
    material: text(variant?.material),
    length_mm: text(variant?.length_mm),
    width_mm: text(variant?.width_mm),
    height_mm: text(variant?.height_mm),
    price: variant ? plain(variant.price) : "",
    online_price: variant?.online_price ? plain(variant.online_price) : "",
    min_stock: text(variant?.min_stock ?? 0),
    is_active: variant?.is_active ?? true,
    prices: Object.fromEntries((variant?.branch_prices ?? []).map((p) => [p.branch, p.price ? plain(p.price) : ""])),
  };
}

function toBody({ key: _key, prices, length_mm, width_mm, height_mm, min_stock, online_price, ...row }: Row) {
  const size = (value: string) => (value ? Number(value) : null);
  return {
    ...row,
    length_mm: size(length_mm),
    width_mm: size(width_mm),
    height_mm: size(height_mm),
    min_stock: Number(min_stock || 0),
    online_price: online_price || null,
    branch_prices: Object.entries(prices).map(([branch, price]) => ({ branch: Number(branch), price: price || null })),
  };
}

export function ProductEditor({ product }: { product?: Product }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const categories = useCategories();
  const brands = useBrands();
  const branches = useQuery({
    queryKey: ["branches", "active"],
    queryFn: () => api<Page<Branch>>("branches/?is_active=true&page_size=200"),
  });
  const [rows, setRows] = useState<Row[]>(() => (product ? product.variants.map(toRow) : [toRow()]));
  const save = useMutation({
    mutationFn: (body: object) =>
      api<Product>(product ? `products/${product.id}/` : "products/", { method: product ? "PATCH" : "POST", body }),
    onSuccess: (saved) => {
      setRows(saved.variants.map(toRow)); // yangi variantlar id oladi, qayta saqlansa takrorlanmaydi
      queryClient.setQueryData(["product", String(saved.id)], saved);
      for (const key of ["products", "stock", "product"]) queryClient.invalidateQueries({ queryKey: [key] });
      if (!product) router.replace(`/erp/products/${saved.id}`);
    },
  });
  const error = save.error instanceof ApiError ? save.error : null;
  const rowErrors = error?.fields.variants;
  const rowError = (index: number, field: string): string | undefined => {
    const value = Array.isArray(rowErrors) ? (rowErrors[index] as Record<string, unknown> | undefined)?.[field] : undefined;
    return value === undefined ? undefined : new ApiError(0, "", "", { value }).field("value");
  };
  const update = (key: string, change: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save.mutate({
      name: form.get("name"),
      category: Number(form.get("category")),
      brand: Number(form.get("brand")) || null,
      model: form.get("model"),
      description: form.get("description"),
      is_active: form.has("is_active"),
      is_online: form.has("is_online"),
      variants: rows.map(toBody),
    });
  }

  if (!categories.data || !brands.data || !branches.data) {
    const failed = categories.error ?? brands.error ?? branches.error;
    return failed ? <Alert>{failed.message}</Alert> : <p role="status" className="text-muted">Yuklanmoqda...</p>;
  }

  return (
    <form method="post" onSubmit={submit}>
      <PageHeader title={product?.name ?? "Yangi mahsulot"} action={<Button type="submit" loading={save.isPending}>Saqlash</Button>} />
      <div className="space-y-6">
        {save.error && <Alert>{save.error.message}</Alert>}
        {save.isSuccess && <p role="status" className="rounded-control bg-success-soft px-4 py-3 text-sm text-success">Saqlandi.</p>}
        <section className="glass grid gap-4 rounded-card p-6 sm:grid-cols-2">
          <TextField label="Nomi" name="name" required maxLength={200} defaultValue={product?.name} error={error?.field("name")} />
          <TextField label="Modeli" name="model" maxLength={120} defaultValue={product?.model} />
          <SelectField label="Kategoriya" name="category" required defaultValue={product?.category ?? ""} error={error?.field("category")}>
            <option value="" disabled>Tanlang</option>
            {categories.data.map((category) => (
              <option key={category.id} value={category.id}>{indent(category)}</option>
            ))}
          </SelectField>
          <SelectField label="Brend" name="brand" defaultValue={product?.brand ?? ""}>
            <option value="">Tanlanmagan</option>
            {brands.data.map((brand) => (
              <option key={brand.id} value={brand.id}>{brand.name}</option>
            ))}
          </SelectField>
          <div className="sm:col-span-2">
            <TextArea label="Tavsifi" name="description" maxLength={5000} defaultValue={product?.description} />
          </div>
          <Checkbox label="Aktiv (arxivlansa yangi hujjatlarda chiqmaydi)" name="is_active" defaultChecked={product?.is_active ?? true} />
          <Checkbox label="Onlayn do'konda ko'rinadi" name="is_online" defaultChecked={product?.is_online ?? true} />
        </section>

        {rows.map((row, index) => {
          const bind = (field: (typeof FIELDS)[number]) => ({
            value: row[field],
            onChange: (event: { target: { value: string } }) => update(row.key, { [field]: event.target.value }),
            error: rowError(index, field),
          });
          return (
            <section key={row.key} className="glass rounded-card p-6">
              <div className="mb-4 flex min-h-11 items-center justify-between">
                <h2 className="text-lg font-bold">
                  {rows.length > 1 ? `Variant ${index + 1}` : "Narx va xususiyatlar"}
                </h2>
                {!row.id && rows.length > 1 && (
                  <Button variant="ghost" icon aria-label={`Variant ${index + 1}: olib tashlash`} onClick={() => setRows(rows.filter((other) => other.key !== row.key))}>
                    <Trash2 size={18} />
                  </Button>
                )}
              </div>
              <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <TextField label="SKU" maxLength={50} hint="Bo'sh qolsa avtomatik beriladi" {...bind("sku")} />
                <TextField label="Shtrix-kod" maxLength={50} {...bind("barcode")} />
                <TextField label="Rangi" maxLength={60} {...bind("color")} />
                <TextField label="Materiali" maxLength={60} {...bind("material")} />
                <TextField label="Uzunligi, mm" type="number" min={0} {...bind("length_mm")} />
                <TextField label="Kengligi, mm" type="number" min={0} {...bind("width_mm")} />
                <TextField label="Balandligi, mm" type="number" min={0} {...bind("height_mm")} />
                <TextField label="Minimal qoldiq" type="number" min={0} {...bind("min_stock")} />
                <TextField label="Umumiy narx, so'm" type="number" min={0} step="any" required {...bind("price")} />
                <TextField label="Onlayn narx, so'm" type="number" min={1} step="any" placeholder={row.price} hint="Bo'sh qolsa, umumiy narx" {...bind("online_price")} />
              </div>
              <fieldset className="mt-5 border-t border-line pt-4">
                <legend className="sr-only">Filial narxlari</legend>
                <p className="mb-3 text-sm text-muted">Filial narxi bo&apos;sh qolsa, umumiy narx ishlaydi.</p>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {branches.data.results.map((branch) => (
                    <TextField
                      key={branch.id}
                      label={`${branch.name}, so'm`}
                      type="number"
                      min={0}
                      step="any"
                      placeholder={row.price}
                      value={row.prices[branch.id] ?? ""}
                      onChange={(event) => update(row.key, { prices: { ...row.prices, [branch.id]: event.target.value } })}
                    />
                  ))}
                </div>
              </fieldset>
              {rows.length > 1 && (
                <div className="mt-3">
                  <Checkbox label="Variant aktiv" checked={row.is_active} onChange={(event) => update(row.key, { is_active: event.target.checked })} />
                </div>
              )}
            </section>
          );
        })}
        <Button variant="secondary" onClick={() => setRows([...rows, toRow()])}>
          <Plus size={18} /> Variant qo&apos;shish
        </Button>
      </div>
    </form>
  );
}
