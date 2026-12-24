"use client";

import { useQuery } from "@tanstack/react-query";
import { type KeyboardEvent, type ReactNode, useDeferredValue, useState } from "react";

import { TextField } from "@/components/ui";
import { Picture } from "@/features/store/parts";
import { api } from "@/lib/api";
import type { Page, VariantOption } from "@/types/api";

/** Qidirib tanlash. Shtrix-kod skaneri kodni yozib Enter bosadi, shu holat ham ishlaydi. */
export function VariantPicker<T extends VariantOption = VariantOption>({
  onPick,
  path = "variants/?",
  details,
}: {
  onPick: (variant: T) => void;
  /** Qidiruv manzili, "?" bilan. Sotuvda narx va qoldiqli ro'yxat beriladi. */
  path?: string;
  details?: (variant: T) => ReactNode;
}) {
  const find = (term: string) => api<Page<T>>(`${path}page_size=8&search=${encodeURIComponent(term)}`);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const term = useDeferredValue(text.trim());
  const query = useQuery({ queryKey: ["variants", path, term], queryFn: () => find(term), enabled: term.length > 1 });

  function pick(variant: T) {
    onPick(variant);
    setText("");
    setMessage("");
  }

  async function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const code = text.trim();
    if (!code) return;
    try {
      // Skaner tez yozadi: ro'yxat yangilanishini kutmasdan aynan shu kod so'raladi.
      const { results } = await find(code);
      const exact = results.find((v) => [v.barcode, v.sku].some((c) => c?.toLowerCase() === code.toLowerCase()));
      const choice = exact ?? (results.length === 1 ? results[0] : undefined);
      if (choice) pick(choice);
      else setMessage(results.length ? "Ro'yxatdan tanlang." : "Mahsulot topilmadi.");
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  return (
    <div className="relative">
      <TextField
        label="Mahsulot qo'shish"
        type="search"
        autoComplete="off"
        placeholder="Nom, SKU yoki shtrix-kod"
        value={text}
        hint={message || undefined}
        onChange={(event) => {
          setText(event.target.value);
          setMessage("");
        }}
        onKeyDown={onKeyDown}
      />
      {term.length > 1 && text && query.data && (
        <ul className="absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-control border border-line bg-surface shadow-xl">
          {query.data.results.map((variant) => (
            <li key={variant.id}>
              <button type="button" onClick={() => pick(variant)} className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-accent-soft">
                <Picture src={variant.image} alt="" className="h-12 w-16 shrink-0 rounded-lg" />
                <span className="min-w-0">
                <span className="font-semibold">{variant.display_name}</span>
                <span className="block text-muted">{[variant.sku, variant.barcode].filter(Boolean).join(", ")}</span>
                {details?.(variant)}
                </span>
              </button>
            </li>
          ))}
          {!query.data.results.length && <li className="px-4 py-3 text-sm text-muted">Mahsulot topilmadi.</li>}
        </ul>
      )}
    </div>
  );
}
