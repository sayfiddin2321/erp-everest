"use client";

import { ArrowRight, Heart } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Alert, Button } from "@/components/ui";
import { Skeleton } from "@/components/ui/controls";
import { api, query } from "@/lib/api";
import { useFavorites } from "@/lib/favorites";
import type { Page } from "@/types/api";
import type { StoreProduct } from "@/types/store";

import { ProductGrid } from "./parts";
import { linkButton } from "./styles";

export function FavoritesPage() {
  const ids = useFavorites();
  const [products, setProducts] = useState<StoreProduct[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = ids?.join();
  useEffect(() => {
    if (!key) return;
    let current = true;
    api<Page<StoreProduct>>(`store/products/?${query({ ids: key, page_size: 100 })}`)
      .then((page) => {
        if (!current) return;
        setProducts(page.results);
        setError(null);
      })
      .catch((reason: Error) => current && setError(reason));
    return () => {
      current = false;
    };
  }, [key, attempt]);

  if (ids?.length === 0) {
    return (
      <div className="glass grid justify-items-center rounded-panel p-12 text-center">
        <span className="grid size-15 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Heart size={28} aria-hidden />
        </span>
        <p className="mt-4 text-xl font-extrabold">Hali sevimlilar yo&apos;q</p>
        <p className="mt-1.5 max-w-sm text-sm text-muted">Yoqqan mebel kartasidagi yurakchani bossangiz, keyinroq taqqoslash uchun shu yerda saqlanadi.</p>
        <Link href="/katalog" className={`${linkButton} mt-6`}>
          Katalogni ko&apos;rish <ArrowRight size={17} aria-hidden />
        </Link>
      </div>
    );
  }
  if (error) {
    return (
      <div className="glass space-y-4 rounded-panel p-6">
        <Alert>{error.message}</Alert>
        <Button variant="secondary" onClick={() => setAttempt(attempt + 1)}>Qayta yuklash</Button>
      </div>
    );
  }
  if (!ids || !products) {
    return (
      <div role="status" className="grid grid-cols-2 gap-3.5 sm:gap-5 lg:grid-cols-4">
        <span className="sr-only">Yuklanmoqda</span>
        {[1, 2, 3, 4].map((n) => <Skeleton key={n} className="aspect-3/4 rounded-card" />)}
      </div>
    );
  }
  const shown = products.filter(({ id }) => ids.includes(id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return shown.length ? (
    <ProductGrid products={shown} />
  ) : (
    <p className="glass rounded-panel p-10 text-center text-sm text-muted">Tanlagan mahsulotlaringiz hozir sotuvda yo&apos;q.</p>
  );
}
