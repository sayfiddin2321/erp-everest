"use client";

import { ArrowRight, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";

import { api, query } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { Page } from "@/types/api";
import type { StoreProduct } from "@/types/store";

import { Picture } from "./parts";

/** Yozish bilan mahsulotlar chiqadi. JavaScript bo'lmasa oddiy qidiruv formasi bo'lib qoladi. */
export function SearchForm() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ term: string; page: Page<StoreProduct> } | null>(null);
  const term = text.trim();

  useEffect(() => {
    if (term.length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      api<Page<StoreProduct>>(`store/products/?${query({ search: term, page_size: 5 })}`)
        .then((page) => current && setFound({ term, page }))
        .catch(() => {});
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term]);

  const all = `/katalog?${new URLSearchParams({ search: term })}`;
  const close = () => setOpen(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    close();
    router.push(term ? all : "/katalog");
  }
  const page = term.length > 1 && found?.term === term ? found.page : null;
  return (
    <form
      action="/katalog"
      role="search"
      onSubmit={submit}
      onFocus={() => setOpen(true)}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && close()}
      onKeyDown={(event) => event.key === "Escape" && close()}
      className="relative"
    >
      <Search size={17} aria-hidden className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" />
      <input
        name="search"
        type="search"
        autoComplete="off"
        maxLength={100}
        aria-label="Mahsulot qidirish"
        placeholder="Qidiruv..."
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
        }}
        className="control rounded-full border-line bg-subtle/70 pl-10.5 text-sm hover:bg-surface focus:bg-surface"
      />
      {open && page && (
        <div className="absolute top-full right-0 left-0 z-40 mt-2 overflow-hidden rounded-card border border-line bg-raised shadow-lift lg:left-auto lg:w-[26rem]">
          {page.results.length ? (
            <>
              <ul className="p-2">
                {page.results.map((product) => (
                  <li key={product.id}>
                    <Link href={`/mahsulot/${product.slug}`} onClick={close} className="group flex items-center gap-3 rounded-control p-2 transition-colors hover:bg-subtle">
                      <Picture src={product.image} alt="" className="h-12 w-16 shrink-0 rounded-lg" />
                      <span className="min-w-0 flex-1 text-sm">
                        <b className="block truncate font-semibold group-hover:text-accent">{product.name}</b>
                        <span className="text-xs font-bold text-muted tabular-nums">{formatMoney(product.price)}</span>
                      </span>
                      <ArrowRight size={15} aria-hidden className="shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100" />
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href={all} onClick={close} className="flex min-h-11 items-center justify-center gap-1.5 border-t border-line bg-canvas/50 text-sm font-bold text-accent transition-colors hover:bg-subtle">
                Barcha natijalarni ko&apos;rish ({page.count}) <ArrowRight size={15} aria-hidden />
              </Link>
            </>
          ) : (
            <p role="status" className="p-5 text-center text-sm text-muted">Mahsulot topilmadi. Boshqa so&apos;z bilan urinib ko&apos;ring.</p>
          )}
        </div>
      )}
    </form>
  );
}
