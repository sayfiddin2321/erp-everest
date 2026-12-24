import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { permanentRedirect } from "next/navigation";

import { Buy, Gallery } from "@/features/store/buy";
import { Crumbs, JsonLd, ProductGrid } from "@/features/store/parts";
import { formatMoney } from "@/lib/format";
import { getProduct, getProducts, siteUrl, slugId } from "@/lib/store";
import type { StoreProductDetail } from "@/types/store";

interface Props {
  params: Promise<{ slug: string }>;
}

const summary = (product: StoreProductDetail) =>
  product.description.replace(/\s+/g, " ").slice(0, 160) || `${product.name}, ${product.category_name.toLowerCase()}. Narxi ${formatMoney(product.price)}${product.has_more_prices ? " dan" : ""}.`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await getProduct((await params).slug);
  const path = `/mahsulot/${product.slug}`;
  const description = summary(product);
  return {
    title: product.name,
    description,
    alternates: { canonical: path },
    openGraph: { title: product.name, description, url: path, images: product.images.slice(0, 1) },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (slug !== product.slug) permanentRedirect(`/mahsulot/${product.slug}`);
  const site = siteUrl();
  const near = (await getProducts({ category: slugId(product.category), page_size: 5 })).results;
  const others = near.length > 1 ? near : (await getProducts({ page_size: 5 })).results;
  const similar = others.filter((item) => item.id !== product.id).slice(0, 4);
  const facts = [product.brand_name && `Brend: ${product.brand_name}`, product.model && `Model: ${product.model}`].filter(Boolean);

  return (
    <div className="space-y-14">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Product",
          name: product.name,
          description: summary(product),
          category: product.category_name,
          image: product.images.map((image) => new URL(image, site).href),
          brand: product.brand_name ? { "@type": "Brand", name: product.brand_name } : undefined,
          offers: product.variants.map((variant) => ({
            "@type": "Offer",
            sku: variant.sku,
            price: variant.price,
            priceCurrency: "UZS",
            availability: `https://schema.org/${variant.availability === "on_order" ? "BackOrder" : "InStock"}`,
            url: `${site}/mahsulot/${product.slug}`,
          })),
        }}
      />

      <div>
        <Crumbs items={[{ name: "Katalog", href: "/katalog" }, { name: product.category_name, href: `/katalog/${product.category}` }]} />
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] xl:gap-10">
          <Gallery images={product.images} name={product.name} />
          <div className="space-y-5">
            <div>
              <Link
                href={`/katalog/${product.category}`}
                className="inline-flex rounded-full bg-accent-soft px-3 py-1 text-xs font-extrabold text-accent-deep transition-opacity hover:opacity-85"
              >
                {product.category_name}
              </Link>
              <h1 className="mt-3 text-3xl leading-tight font-extrabold tracking-tight text-balance sm:text-4xl">
                {product.name}
              </h1>
              {facts.length > 0 && <p className="mt-1.5 text-sm font-medium text-muted">{facts.join(" • ")}</p>}
            </div>

            <Buy productId={product.id} variants={product.variants} name={product.name} description={product.description} />
          </div>
        </div>
      </div>

      {similar.length > 0 && (
        <section aria-labelledby="similar">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="mb-1 text-xs font-extrabold tracking-widest text-accent uppercase">Tavsiya etamiz</p>
              <h2 id="similar" className="text-2xl font-extrabold tracking-tight sm:text-[1.85rem]">
                {near.length > 1 ? "O'xshash mebellar" : "Boshqa mebellar"}
              </h2>
            </div>
            <Link
              href={`/katalog/${product.category}`}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-bold transition-colors hover:border-edge hover:text-accent"
            >
              Hammasi <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
          <ProductGrid products={similar} />
        </section>
      )}
    </div>
  );
}
