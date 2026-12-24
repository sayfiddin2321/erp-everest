"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Star, Trash2, Upload } from "lucide-react";

import { Alert, Badge, Button } from "@/components/ui";
import { confirmThen } from "@/components/ui/confirm";
import { api, ApiError, upload } from "@/lib/api";
import type { Product } from "@/types/api";

export function ProductImages({ product }: { product: Product }) {
  const queryClient = useQueryClient();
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
  }

  return (
    <section className="glass mt-6 rounded-card p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Rasmlar</h2>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-semibold focus-within:outline-2 focus-within:outline-accent">
          <Upload size={18} /> {action.isPending ? "Kuting..." : "Rasm yuklash"}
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
      {!product.images.length && <p className="text-sm text-muted">JPG, PNG yoki WebP, har biri 10 MB gacha. Birinchi rasm asosiy bo&apos;ladi.</p>}
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        {product.images.map((image, index) => (
          <li key={image.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.url} alt={`${product.name}, ${index + 1}-rasm`} className="aspect-square w-full rounded-control object-cover" />
            <div className="mt-1 flex min-h-11 items-center justify-between">
              {index === 0 ? (
                <Badge tone="accent">Asosiy</Badge>
              ) : (
                <Button variant="ghost" icon aria-label="Asosiy qilish" disabled={action.isPending} onClick={() => action.mutate(() => api(`${base}${image.id}/primary/`, { method: "POST" }))}>
                  <Star size={18} />
                </Button>
              )}
              <Button variant="ghost" icon aria-label="Rasmni o'chirish" disabled={action.isPending} onClick={() => confirmThen("Rasm o'chirilsinmi?", () => action.mutate(() => api(`${base}${image.id}/`, { method: "DELETE" })))}>
                <Trash2 size={18} />
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
