"use client";

import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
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
  extraAction,
  placeholder = "Nom, SKU yoki shtrix-kod (Enter — tez qo'shish)",
}: {
  onPick: (variant: T) => void;
  /** Qidiruv manzili, "?" bilan. Sotuvda narx va qoldiqli ro'yxat beriladi. */
  path?: string;
  details?: (variant: T) => ReactNode;
  /** Masalan, omborda yo'q mahsulot uchun boshqa do'kondan so'rov yuborish tugmasi. */
  extraAction?: (variant: T, close: () => void) => ReactNode;
  placeholder?: string;
}) {
  const find = (term: string) => api<Page<T>>(`${path}page_size=8&search=${encodeURIComponent(term)}`);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const term = useDeferredValue(text.trim());
  const query = useQuery({ queryKey: ["variants", path, term], queryFn: () => find(term), enabled: term.length >= 1 });

  const close = () => {
    setText("");
    setMessage("");
  };

  function pick(variant: T) {
    onPick(variant);
    close();
  }

  async function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const code = text.trim();
    if (!code) return;
    try {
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
        leading={<Search size={16} />}
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        hint={message || undefined}
        onChange={(event) => {
          setText(event.target.value);
          setMessage("");
        }}
        onKeyDown={onKeyDown}
      />
      {term.length >= 1 && text && query.data && (
        <ul className="absolute z-30 mt-1.5 max-h-96 w-full divide-y divide-line/60 overflow-y-auto rounded-card border border-line bg-raised shadow-lift">
          {query.data.results.map((variant) => {
            const action = extraAction?.(variant, close);
            return (
              <li key={variant.id} className="transition-colors hover:bg-subtle/70">
                <button type="button" onClick={() => pick(variant)} className="flex min-h-12 w-full items-center gap-3 px-3.5 py-2.5 text-left text-sm">
                  <Picture src={variant.image} alt="" className="h-12 w-16 shrink-0 rounded-lg bg-subtle" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{variant.display_name}</span>
                    <span className="block text-xs text-muted">{[variant.sku, variant.barcode].filter(Boolean).join(" • ")}</span>
                    {details?.(variant)}
                  </span>
                </button>
                {action && <div className="px-3.5 pb-3">{action}</div>}
              </li>
            );
          })}
          {!query.data.results.length && <li className="px-4 py-4 text-center text-sm text-muted">Mahsulot topilmadi.</li>}
        </ul>
      )}
    </div>
  );
}
