import { ArrowRight, Percent, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Crumbs, discount, ProductGrid } from "@/features/store/parts";
import { linkButton } from "@/features/store/styles";
import { getProducts } from "@/lib/store";

export const metadata: Metadata = { title: "Aksiyalar", description: "Chegirmadagi ofis va uy mebellari.", alternates: { canonical: "/aksiyalar" } };

export default async function Page() {
  const products = await getProducts({ on_sale: "true", page_size: 100 });
  const best = Math.max(0, ...products.results.map(discount));

  return (
    <div className="space-y-8">
      <div>
        <Crumbs items={[{ name: "Aksiyalar", href: "/aksiyalar" }]} />
        {/* Editorial Promotions Hero Banner */}
        <section className="relative overflow-hidden rounded-panel bg-linear-to-br from-brand via-brand to-brand-press p-7 text-white shadow-brand sm:p-10">
          <span aria-hidden className="pointer-events-none absolute -top-20 -right-16 size-64 rounded-full bg-white/12 blur-3xl" />
          <div className="relative flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-extrabold backdrop-blur-md">
                <Sparkles size={13} aria-hidden /> Maxsus onlayn chegirmalar
              </span>
              <h1 className="mt-4 text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">
                {best > 0 ? `${best}% gacha chegirmalar` : "Aksiya va maxsus takliflar"}
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-white/85 sm:text-base">
                Ofis stollari, ergonomik kreslolar va rahbar to&apos;plamlarini onlayn buyurtmada yanada foydali narxlarda xarid qiling.
              </p>
            </div>
            {products.results.length > 0 && (
              <div className="flex items-center gap-3 rounded-2xl border border-white/20 bg-white/12 px-5 py-3.5 backdrop-blur-md">
                <span className="grid size-10 place-items-center rounded-xl bg-white text-brand">
                  <Percent size={20} aria-hidden />
                </span>
                <div className="leading-tight">
                  <b className="block text-xl font-extrabold tabular-nums">{products.results.length} ta</b>
                  <span className="text-xs text-white/80">Chegirmadagi mahsulot</span>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {products.results.length ? (
        <ProductGrid products={products.results} eager={4} />
      ) : (
        <div className="glass grid justify-items-center rounded-panel p-12 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
            <Percent size={26} aria-hidden />
          </span>
          <p className="mt-4 text-xl font-extrabold">Hozir chegirmadagi mahsulot yo&apos;q</p>
          <p className="mt-1.5 text-sm text-muted">Yangi aksiyalar tez orada qo&apos;shiladi. Butun katalogimizni ko&apos;rib chiqing.</p>
          <Link href="/katalog" className={`${linkButton} mt-6`}>
            Katalogni ko&apos;rish <ArrowRight size={17} aria-hidden />
          </Link>
        </div>
      )}
    </div>
  );
}
