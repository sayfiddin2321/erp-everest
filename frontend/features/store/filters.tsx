"use client";

import { RotateCcw, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { Button, Checkbox, SelectField, TextField } from "@/components/ui";
import type { Facets } from "@/types/store";

const orderings = { "": "Avval yangilari", popular: "Avval mashhurlari", price: "Avval arzoni", "-price": "Avval qimmati", name: "Nomi bo'yicha" };

/** JavaScript bo'lmasa oddiy GET forma bo'lib ishlaydi. */
export function Filters({ path, facets, value }: { path: string; facets: Facets; value: Record<string, string> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const active = Object.entries(value).filter(([key, item]) => item && key !== "ordering" && key !== "search").length;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entries = [...new FormData(event.currentTarget)].map(([key, item]) => [key, String(item).trim()]).filter(([, item]) => item);
    startTransition(() => router.push(`${path}?${new URLSearchParams(entries)}`, { scroll: false }));
  }
  const choice = (label: string, name: string, options: string[]) =>
    (options.length > 1 || value[name]) && (
      <SelectField label={label} name={name} defaultValue={value[name]}>
        <option value="">Barchasi</option>
        {options.map((option) => <option key={option}>{option}</option>)}
      </SelectField>
    );
  const bound = (amount: string | null) => (amount ? String(Math.round(Number(amount))) : undefined);

  return (
    <div className="lg:sticky lg:top-24">
      <Button variant="secondary" className="w-full rounded-full lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>
        <SlidersHorizontal size={17} />
        <span>Filtr va saralash</span>
        {active > 0 && <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-extrabold text-white tabular-nums">{active}</span>}
      </Button>
      <form
        key={JSON.stringify(value)}
        action={path}
        onSubmit={submit}
        onChange={(event) => {
          const target = event.target as unknown as HTMLInputElement;
          if (target.type !== "number") event.currentTarget.requestSubmit();
        }}
        aria-busy={pending}
        className={`glass mt-3 space-y-4 rounded-panel p-5 transition-opacity lg:mt-0 lg:block ${open ? "" : "hidden"} ${pending ? "opacity-60" : ""}`}
      >
        <div className="flex items-center justify-between border-b border-line pb-3">
          <span className="flex items-center gap-2 text-sm font-extrabold">
            <SlidersHorizontal size={16} aria-hidden className="text-accent" /> Filtrlar
            {active > 0 && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-extrabold text-accent-deep tabular-nums">{active}</span>}
          </span>
          {active > 0 && (
            <Link
              href={value.search ? `${path}?${new URLSearchParams({ search: value.search })}` : path}
              className="inline-flex items-center gap-1 text-xs font-bold text-accent hover:text-accent-deep"
            >
              <RotateCcw size={13} aria-hidden /> Tozalash
            </Link>
          )}
        </div>

        {value.search && <input type="hidden" name="search" value={value.search} />}

        <SelectField label="Saralash" name="ordering" defaultValue={value.ordering}>
          {Object.entries(orderings).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </SelectField>

        <div className="space-y-1.5 rounded-card border border-line/80 bg-canvas/60 p-3">
          <Checkbox label="Faqat omborda bori" name="in_stock" value="true" defaultChecked={value.in_stock === "true"} />
          <Checkbox label="Faqat chegirmadagilar" name="on_sale" value="true" defaultChecked={value.on_sale === "true"} />
        </div>

        {choice("Rang", "color", facets.colors)}
        {choice("Material", "material", facets.materials)}
        {choice("Brend", "brand", facets.brands)}

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-1">
          <TextField label="Narx, so'mdan" name="price_min" type="number" min={0} inputMode="numeric" placeholder={bound(facets.price_min)} defaultValue={value.price_min} />
          <TextField label="So'mgacha" name="price_max" type="number" min={0} inputMode="numeric" placeholder={bound(facets.price_max)} defaultValue={value.price_max} />
        </div>

        <Button type="submit" variant="primary" className="w-full rounded-full">Qo&apos;llash</Button>
      </form>
    </div>
  );
}
