"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ImagePlus, Plus, Star, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { type DragEvent, type FormEvent, useEffect, useRef, useState } from "react";

import { Alert, Badge, Button, Checkbox, PageHeader, SelectField, TextArea, TextField } from "@/components/ui";
import { toast } from "@/components/ui/controls";
import { indent, useBrands, useCategories } from "@/features/catalog/use-references";
import { api, ApiError, upload } from "@/lib/api";
import type { Branch, Page, Product, Variant } from "@/types/api";

const FIELDS = ["sku", "barcode", "color", "material", "length_mm", "width_mm", "height_mm", "price", "online_price", "min_stock"] as const;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

type Row = Record<(typeof FIELDS)[number], string> & {
  key: string;
  id?: number;
  is_active: boolean;
  prices: Record<number, string>;
};

interface StagedImage {
  id: string;
  file: File;
  preview: string;
}

const plain = (value: string) => String(Number(value));

function toRow(variant?: Variant, template?: Row): Row {
  const text = (value: string | number | null | undefined) => (value == null ? "" : String(value));
  return {
    key: variant ? `v${variant.id}` : crypto.randomUUID(),
    id: variant?.id,
    sku: text(variant?.sku),
    barcode: text(variant?.barcode),
    color: text(variant?.color),
    material: variant ? text(variant.material) : (template?.material ?? ""),
    length_mm: variant ? text(variant.length_mm) : (template?.length_mm ?? ""),
    width_mm: variant ? text(variant.width_mm) : (template?.width_mm ?? ""),
    height_mm: variant ? text(variant.height_mm) : (template?.height_mm ?? ""),
    price: variant ? plain(variant.price) : (template?.price ?? ""),
    online_price: variant?.online_price ? plain(variant.online_price) : (template?.online_price ?? ""),
    min_stock: text(variant?.min_stock ?? 0),
    is_active: variant?.is_active ?? true,
    prices: variant
      ? Object.fromEntries((variant.branch_prices ?? []).map((p) => [p.branch, p.price ? plain(p.price) : ""]))
      : { ...(template?.prices ?? {}) },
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
  const [rows, setRows] = useState<Row[]>(() => (product ? product.variants.map((v) => toRow(v)) : [toRow()]));
  const [staged, setStaged] = useState<StagedImage[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploadStep, setUploadStep] = useState<string | null>(null);
  const stagedRef = useRef<StagedImage[]>([]);
  stagedRef.current = staged;

  useEffect(() => {
    return () => {
      for (const item of stagedRef.current) URL.revokeObjectURL(item.preview);
    };
  }, []);

  function addFiles(incoming: File[]) {
    setImageError(null);
    const valid: StagedImage[] = [];
    const rejected: string[] = [];
    for (const file of incoming) {
      if (!ALLOWED_TYPES.has(file.type)) {
        rejected.push(`${file.name} (faqat JPG, PNG yoki WebP)`);
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        rejected.push(`${file.name} (10 MB dan katta)`);
        continue;
      }
      valid.push({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) });
    }
    if (rejected.length) setImageError(`Yuklab bo'lmadi: ${rejected.join(", ")}`);
    if (valid.length) setStaged((current) => [...current, ...valid]);
  }

  function removeStaged(id: string) {
    setStaged((current) => {
      const target = current.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.preview);
      return current.filter((item) => item.id !== id);
    });
  }

  function makePrimary(id: string) {
    setStaged((current) => {
      const chosen = current.find((item) => item.id === id);
      if (!chosen) return current;
      return [chosen, ...current.filter((item) => item.id !== id)];
    });
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const files = [...event.dataTransfer.files];
    if (files.length) addFiles(files);
  }

  const save = useMutation({
    mutationFn: async (body: object) => {
      const saved = await api<Product>(product ? `products/${product.id}/` : "products/", {
        method: product ? "PATCH" : "POST",
        body,
      });
      let failedImages = 0;
      if (!product && staged.length > 0) {
        for (let i = 0; i < staged.length; i++) {
          setUploadStep(`Rasmlar yuklanmoqda (${i + 1}/${staged.length})...`);
          try {
            await upload(`products/${saved.id}/images/`, staged[i].file);
          } catch {
            failedImages++;
          }
        }
        setUploadStep(null);
      }
      return { saved, failedImages };
    },
    onSuccess: ({ saved, failedImages }) => {
      setRows(saved.variants.map((v) => toRow(v)));
      queryClient.setQueryData(["product", String(saved.id)], saved);
      for (const key of ["products", "stock", "product"]) queryClient.invalidateQueries({ queryKey: [key] });
      if (!product) {
        if (failedImages > 0) {
          toast(`Mahsulot saqlandi, lekin ${failedImages} ta rasm yuklanmadi — shu yerdan qayta yuklang`);
        } else if (staged.length > 0) {
          toast(`Mahsulot va ${staged.length} ta rasm saqlandi`);
        } else {
          toast("Mahsulot saqlandi");
        }
        router.replace(`/erp/products/${saved.id}`);
      } else {
        toast("O'zgarishlar saqlandi");
      }
    },
    onError: () => {
      setUploadStep(null);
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

  const hasExtraMeta = Boolean(product && (product.brand || product.model || product.description));

  return (
    <form method="post" onSubmit={submit}>
      <PageHeader
        title={product?.name ?? "Yangi mahsulot"}
        subtitle={product ? "Mahsulot ma'lumotlari, narx va variantlar" : "Nomi, kategoriya, narx va rasmni kiriting — qolgani ixtiyoriy"}
        action={
          <Button type="submit" className="rounded-full px-6" loading={save.isPending}>
            {uploadStep ?? "Saqlash"}
          </Button>
        }
      />
      <div className="space-y-5">
        {save.error && <Alert>{save.error.message}</Alert>}
        {save.isSuccess && <Alert tone="success">Mahsulot muvaffaqiyatli saqlandi.</Alert>}

        {/* 1. Asosiy ma'lumotlar */}
        <section className="glass space-y-4 rounded-panel p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Mahsulot nomi" name="name" required maxLength={200} placeholder="Masalan: Rahbar stoli Executive" defaultValue={product?.name} error={error?.field("name")} autoFocus={!product} />
            <SelectField label="Kategoriya" name="category" required defaultValue={product?.category ?? ""} error={error?.field("category")}>
              <option value="" disabled>Tanlang</option>
              {categories.data.map((category) => (
                <option key={category.id} value={category.id}>{indent(category)}</option>
              ))}
            </SelectField>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Checkbox label="Onlayn do'konda ko'rinadi" name="is_online" defaultChecked={product?.is_online ?? true} />
            <Checkbox label="Aktiv" name="is_active" defaultChecked={product?.is_active ?? true} />
          </div>

          <details open={hasExtraMeta} className="group rounded-card border border-line/80 bg-canvas/50 px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-extrabold tracking-wide text-muted uppercase">
              <span>Qo&apos;shimcha ma&apos;lumotlar (Brend, Model, Tavsif)</span>
              <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <SelectField label="Brend" name="brand" defaultValue={product?.brand ?? ""}>
                <option value="">Tanlanmagan</option>
                {brands.data.map((brand) => (
                  <option key={brand.id} value={brand.id}>{brand.name}</option>
                ))}
              </SelectField>
              <TextField label="Modeli" name="model" maxLength={120} placeholder="Masalan: EV-2026" defaultValue={product?.model} />
              <div className="sm:col-span-2">
                <TextArea label="Tavsifi" name="description" maxLength={5000} rows={2} placeholder="Afzalliklari, materiali, kafolati..." defaultValue={product?.description} />
              </div>
            </div>
          </details>
        </section>

        {/* 2. Narx va rang/variantlar */}
        {rows.map((row, index) => {
          const bind = (field: (typeof FIELDS)[number]) => ({
            value: row[field],
            onChange: (event: { target: { value: string } }) => update(row.key, { [field]: event.target.value }),
            error: rowError(index, field),
          });
          const hasAdvanced = Boolean(
            row.sku || row.barcode || row.length_mm || row.width_mm || row.height_mm ||
            Number(row.min_stock) > 0 || Object.values(row.prices).some(Boolean) ||
            rowError(index, "sku") || rowError(index, "barcode")
          );
          return (
            <section key={row.key} className="glass space-y-4 rounded-panel p-5 sm:p-6">
              <div className="flex min-h-9 items-center justify-between">
                <h2 className="text-base font-extrabold sm:text-lg">
                  {rows.length > 1 ? `Variant ${index + 1}` : "Narx va ko'rinish"}
                </h2>
                {!row.id && rows.length > 1 && (
                  <Button variant="ghost" icon className="size-9 rounded-full text-muted hover:bg-danger-soft hover:text-danger" aria-label={`Variant ${index + 1}: olib tashlash`} onClick={() => setRows(rows.filter((other) => other.key !== row.key))}>
                    <Trash2 size={16} />
                  </Button>
                )}
              </div>

              {/* Eng muhim 4 ta maydon */}
              <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <TextField
                  label="Tavsiya sotuv narxi, so'm"
                  type="number"
                  min={0}
                  step="any"
                  required
                  placeholder="3 500 000"
                  hint="Do'konlar uchun tavsiya narx (sotuvda xodim o'zgartira oladi)"
                  {...bind("price")}
                />
                <TextField label="Rangi" maxLength={60} placeholder="Yong'oq / Qora" {...bind("color")} />
                <TextField label="Materiali" maxLength={60} placeholder="MDF / Charm" {...bind("material")} />
                <TextField label="Onlayn chegirma narxi" type="number" min={1} step="any" placeholder={row.price || "Ixtiyoriy"} hint="Kamroq bo'lsa saytda chegirma chiqadi" {...bind("online_price")} />
              </div>

              <details open={hasAdvanced} className="group rounded-card border border-line/80 bg-canvas/50 px-4 py-3">
                <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-extrabold tracking-wide text-muted uppercase">
                  <span>Kengaytirilgan (SKU, Shtrix-kod, O&apos;lcham, Filial narxlari)</span>
                  <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-4 space-y-4">
                  <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    <TextField label="SKU" maxLength={50} hint="Bo'sh qolsa avtomatik beriladi" {...bind("sku")} />
                    <TextField label="Shtrix-kod" maxLength={50} {...bind("barcode")} />
                    <TextField label="Minimal qoldiq" type="number" min={0} {...bind("min_stock")} />
                    <TextField label="Uzunligi, mm" type="number" min={0} {...bind("length_mm")} />
                    <TextField label="Kengligi, mm" type="number" min={0} {...bind("width_mm")} />
                    <TextField label="Balandligi, mm" type="number" min={0} {...bind("height_mm")} />
                  </div>
                  <fieldset className="border-t border-line pt-4">
                    <legend className="sr-only">Filial narxlari</legend>
                    <p className="mb-3 text-xs text-muted">Filial narxi bo&apos;sh qolsa, umumiy narx ishlaydi.</p>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
                    <Checkbox label="Variant aktiv" checked={row.is_active} onChange={(event) => update(row.key, { is_active: event.target.checked })} />
                  )}
                </div>
              </details>
            </section>
          );
        })}

        {/* 3. Rasmlar (Yangi mahsulotda darhol yuklash) */}
        {!product && (
          <section className="glass rounded-panel p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold sm:text-lg">Mahsulot rasmlari</h2>
                <p className="text-xs text-muted">Birinchi rasm do&apos;kon va Telegram Mini App da asosiy rasm bo&apos;ladi.</p>
              </div>
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-4 text-xs font-bold text-ink transition-colors hover:border-edge hover:bg-subtle focus-within:outline-2 focus-within:outline-accent">
                <Upload size={15} aria-hidden className="text-accent" /> Rasm tanlash
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={save.isPending}
                  onChange={(event) => {
                    const files = [...(event.target.files ?? [])];
                    event.target.value = "";
                    if (files.length) addFiles(files);
                  }}
                />
              </label>
            </div>

            {imageError && <div className="mb-4"><Alert>{imageError}</Alert></div>}

            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`rounded-card border-2 border-dashed p-5 text-center transition-colors ${dragging ? "border-brand bg-accent-soft/40" : "border-line bg-canvas/50"}`}
            >
              {staged.length === 0 ? (
                <label className="flex cursor-pointer flex-col items-center gap-2 py-2">
                  <span className="grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent">
                    <ImagePlus size={22} aria-hidden />
                  </span>
                  <span className="text-sm font-bold text-ink">Rasmlarni shu yerga tashlang yoki tanlang</span>
                  <span className="text-xs text-muted">JPG, PNG yoki WebP • har biri 10 MB gacha</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={save.isPending}
                    onChange={(event) => {
                      const files = [...(event.target.files ?? [])];
                      event.target.value = "";
                      if (files.length) addFiles(files);
                    }}
                  />
                </label>
              ) : (
                <ul className="grid grid-cols-2 gap-3.5 text-left sm:grid-cols-3 xl:grid-cols-5">
                  {staged.map((item, index) => (
                    <li key={item.id} className="overflow-hidden rounded-card border border-line bg-surface p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.preview} alt={item.file.name} className="aspect-4/3 w-full rounded-lg bg-subtle object-cover" />
                      <div className="mt-2 flex min-h-9 items-center justify-between gap-1">
                        {index === 0 ? (
                          <Badge tone="accent" dot>Asosiy</Badge>
                        ) : (
                          <Button variant="ghost" icon className="size-9 rounded-full" aria-label="Asosiy qilish" title="Asosiy rasm qilish" disabled={save.isPending} onClick={() => makePrimary(item.id)}>
                            <Star size={16} />
                          </Button>
                        )}
                        <Button variant="ghost" icon className="size-9 rounded-full text-muted hover:bg-danger-soft hover:text-danger" aria-label="Rasmni olib tashlash" disabled={save.isPending} onClick={() => removeStaged(item.id)}>
                          <Trash2 size={16} />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="secondary" className="rounded-full px-5" onClick={() => setRows([...rows, toRow(undefined, rows[rows.length - 1])])}>
            <Plus size={18} /> Yana rang / variant qo&apos;shish
          </Button>
          <Button type="submit" size="lg" className="rounded-full px-7" loading={save.isPending}>
            {uploadStep ?? (product ? "O'zgarishlarni saqlash" : staged.length ? `Saqlash (${staged.length} rasm bilan)` : "Mahsulotni saqlash")}
          </Button>
        </div>
      </div>
    </form>
  );
}
