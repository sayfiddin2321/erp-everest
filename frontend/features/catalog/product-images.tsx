"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Star, Trash2, Upload } from "lucide-react";
import { type DragEvent, useState } from "react";

import { Alert, Badge, Button } from "@/components/ui";
import { confirmThen } from "@/components/ui/confirm";
import { toast } from "@/components/ui/controls";
import { api, ApiError, upload } from "@/lib/api";
import type { Product } from "@/types/api";

export function ProductImages({ product }: { product: Product }) {
  const queryClient = useQueryClient();
  const [dragging, setDragging] = useState(false);
  const base = `products/${product.id}/images/`;
  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["product", String(product.id)] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
  const error = action.error instanceof ApiError ? (action.error.field("file") ?? action.error.message) : null;

  async function send(files: File[]) {
    for (const file of files) await upload(base, file); // ketma-ket: tartib saqlanadi
    toast(files.length > 1 ? `${files.length} ta rasm yuklandi` : "Rasm yuklandi");
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const files = [...event.dataTransfer.files];
    if (files.length && !action.isPending) action.mutate(() => send(files));
  }

  return (
    <section className="glass mt-6 rounded-panel p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold">Mahsulot rasmlari</h2>
          <p className="text-xs text-muted">JPG, PNG yoki WebP, har biri 10 MB gacha. Birinchi rasm asosiy bo&apos;ladi.</p>
        </div>
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-brand px-5 text-xs font-bold text-white shadow-xs transition-all hover:bg-brand-press focus-within:outline-2 focus-within:outline-accent">
          <Upload size={16} aria-hidden /> {action.isPending ? "Yuklanmoqda..." : "Rasm yuklash"}
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={action.isPending}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = "";
              if (files.length) action.mutate(() => send(files));
            }}
          />
        </label>
      </div>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-card border-2 border-dashed p-5 transition-colors ${dragging ? "border-brand bg-accent-soft/40" : "border-line bg-canvas/45"}`}
      >
        {!product.images.length ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 py-4 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
              <ImagePlus size={24} aria-hidden />
            </span>
            <span className="text-sm font-bold text-ink">Hali rasm yuklanmagan — shu yerga tashlang yoki tanlang</span>
            <span className="text-xs text-muted">Do&apos;kon kartasi, galereya va Telegram kanalida shu rasmlar ko&apos;rinadi</span>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={action.isPending}
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = "";
                if (files.length) action.mutate(() => send(files));
              }}
            />
          </label>
        ) : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
            {product.images.map((image, index) => (
              <li key={image.id} className="overflow-hidden rounded-card border border-line bg-surface p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.url} alt={`${product.name}, ${index + 1}-rasm`} className="aspect-4/3 w-full rounded-lg bg-subtle object-cover" />
                <div className="mt-2 flex min-h-9 items-center justify-between gap-1">
                  {index === 0 ? (
                    <Badge tone="accent" dot>Asosiy</Badge>
                  ) : (
                    <Button
                      variant="ghost"
                      icon
                      className="size-9 rounded-full"
                      aria-label="Asosiy qilish"
                      title="Asosiy rasm qilish"
                      disabled={action.isPending}
                      onClick={() => action.mutate(async () => { await api(`${base}${image.id}/primary/`, { method: "POST" }); toast("Asosiy rasm o'zgartirildi"); })}
                    >
                      <Star size={16} />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    icon
                    className="size-9 rounded-full text-muted hover:bg-danger-soft hover:text-danger"
                    aria-label="Rasmni o'chirish"
                    disabled={action.isPending}
                    onClick={() => confirmThen("Rasm o'chirilsinmi?", () => action.mutate(async () => { await api(`${base}${image.id}/`, { method: "DELETE" }); toast("Rasm o'chirildi"); }))}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
