import {
  ArrowRight,
  Award,
  BriefcaseBusiness,
  Building2,
  ChevronRight,
  Headphones,
  LayoutGrid,
  MapPin,
  Percent,
  Phone,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Truck,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { CategoryIcon } from "@/features/store/category-icon";
import { discount, JsonLd, phoneHref, Picture, ProductGrid } from "@/features/store/parts";
import { linkButton, linkSecondary } from "@/features/store/styles";
import { company } from "@/lib/format";
import { getCategories, getInfo, getProducts, siteUrl } from "@/lib/store";

export const metadata: Metadata = {
  description: "Ofis stollari, kreslolar, shkaflar va uy mebellari. Onlayn buyurtma, yetkazib berish yoki do'kondan olib ketish.",
  alternates: { canonical: "/" },
};

const steps = [
  {
    num: "01",
    title: "Mebelni tanlaysiz",
    text: "Rangi, o'lchami, materiali va aniq narxi saytda ko'rsatilgan. Ro'yxatdan o'tish shart emas.",
  },
  {
    num: "02",
    title: "Biz qo'ng'iroq qilamiz",
    text: "Mutaxassisimiz buyurtmani tasdiqlaydi, yetkazib berish va o'rnatish vaqtini kelishadi.",
  },
  {
    num: "03",
    title: "Qabul qilib, to'laysiz",
    text: "Ofisingizga yoki uyingizga yetkazib o'rnatamiz, xohlasangiz do'konimizdan olib ketasiz.",
  },
];

const b2bHighlights = [
  { icon: Building2, title: "Ofislarni to'liq jihozlash", text: "Rahbar xonasi, open-space va majlis zallari uchun yagona uslub" },
  { icon: BriefcaseBusiness, title: "Korporativ B2B shartnoma", text: "Yuridik shaxslar uchun hisob-faktura, pul o'tkazish va ulgurji narxlar" },
  { icon: Award, title: "Rasmiy sifat kafolati", text: "Mustahkam furnitura, ekologik materiallar va servis xizmati" },
];

function Section({
  id,
  kicker,
  title,
  more,
  children,
}: {
  id: string;
  kicker?: string;
  title: string;
  more?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-7">
        <div>
          {kicker && <p className="mb-1 text-xs font-extrabold tracking-widest text-accent uppercase">{kicker}</p>}
          <h2 id={id} className="text-2xl font-extrabold tracking-tight sm:text-[1.85rem]">
            {title}
          </h2>
        </div>
        {more && (
          <Link
            href={more.href}
            className="group inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-bold transition-all hover:border-edge hover:bg-subtle hover:text-accent"
          >
            {more.label} <ArrowRight size={16} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export default async function HomePage() {
  const [popular, fresh, sale, categories, info] = await Promise.all([
    getProducts({ ordering: "popular", page_size: 5 }),
    getProducts({ page_size: 8 }),
    getProducts({ on_sale: "true", page_size: 3 }),
    getCategories(),
    getInfo(),
  ]);
  const sections = categories.filter((category) => category.parent === null);
  const best = Math.max(0, ...sale.results.map(discount));

  const benefits = [
    { icon: ShieldCheck, title: "100% Sifat kafolati", text: "Ishonchli va mustahkam tanlov" },
    { icon: Truck, title: "Tez yetkazib berish", text: "Butun O'zbekiston bo'ylab" },
    { icon: Wallet, title: "Qabul qilganda to'lov", text: "Avval ko'rasiz, keyin to'laysiz" },
    { icon: RotateCcw, title: "Qulay qaytarish", text: "7 kun ichida almashtirish" },
  ];

  return (
    <div className="space-y-16 lg:space-y-20">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FurnitureStore",
          name: `${company} Mebel`,
          url: siteUrl(),
          telephone: info.phone || undefined,
          address: info.address || undefined,
        }}
      />

      {/* HERO + FLOATING TRUST BAR */}
      <div className="-mt-6 lg:-mt-8">
        <section className="relative overflow-hidden bleed border-b border-line/60">
          {/* Background Architectural Interior (Light / Dark) */}
          <div className="relative h-64 overflow-hidden sm:h-80 lg:absolute lg:inset-0 lg:h-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/sahna/kunduz.webp"
              alt="Yorug' rahbar xonasi: yong'oq stol va qora charm kreslo"
              width={2400}
              height={1200}
              className="h-full w-full object-cover object-[78%_58%] lg:object-[72%_52%] dark:hidden"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/sahna/oqshom.webp"
              alt="Kechki rahbar xonasi: yong'oq stol va qora charm kreslo"
              width={2400}
              height={1200}
              className="hidden h-full w-full object-cover object-[78%_58%] lg:object-[72%_52%] dark:block"
            />
            {/* Directional editorial scrim: Light va Darkda sarlavha kontrastini mukammal qiladi */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-linear-to-r from-canvas via-canvas/88 via-45% to-transparent max-lg:hidden dark:from-[#121315] dark:via-[#121315]/88 dark:via-45% dark:to-transparent"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-linear-to-t from-canvas via-canvas/70 to-transparent max-lg:hidden"
            />
          </div>

          <div className="relative mx-auto grid max-w-[88rem] px-4 sm:px-6 lg:min-h-[37rem] lg:pt-8 lg:pb-28 xl:grid-cols-[17.5rem_minmax(0,1fr)] xl:gap-10 2xl:gap-14">
            {/* Left Floating Categories Glass Panel (Desktop XL+) */}
            <nav aria-label="Kategoriyalar" className="frosted self-start overflow-hidden rounded-panel border border-line/90 shadow-lift max-xl:hidden">
              <Link
                href="/katalog"
                className="flex min-h-13 items-center gap-3 bg-brand px-5 text-sm font-extrabold text-white transition-colors hover:bg-brand-press"
              >
                <LayoutGrid size={19} aria-hidden />
                <span>Barcha kategoriyalar</span>
                <ChevronRight size={16} aria-hidden className="ml-auto opacity-85" />
              </Link>
              <ul className="p-2">
                {sections.slice(0, 7).map((category) => (
                  <li key={category.id}>
                    <Link
                      href={`/katalog/${category.slug}`}
                      className="group flex min-h-11 items-center gap-3 rounded-control px-3 text-sm font-semibold text-ink transition-colors hover:bg-subtle/90"
                    >
                      <CategoryIcon name={category.name} className="shrink-0 text-muted transition-colors group-hover:text-accent" />
                      <span className="truncate">{category.name}</span>
                      <ChevronRight size={15} aria-hidden className="ml-auto shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
                    </Link>
                  </li>
                ))}
                {sections.length > 7 && (
                  <li className="mt-1 border-t border-line/70 pt-1">
                    <Link
                      href="/katalog"
                      className="group flex min-h-10 items-center gap-3 rounded-control px-3 text-sm font-bold text-accent transition-colors hover:bg-accent-soft/60"
                    >
                      <Sparkles size={16} aria-hidden />
                      <span>Boshqa mebellar</span>
                      <ChevronRight size={15} aria-hidden className="ml-auto transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                )}
              </ul>
            </nav>

            {/* Center Editorial Hero Content */}
            <div className="relative flex flex-col justify-center py-6 lg:py-8">
              {/* Top-right floating quality shield badge (Desktop) */}
              <div className="frosted absolute right-0 bottom-4 hidden items-center gap-3 rounded-2xl border border-line/80 px-4 py-3 shadow-card lg:flex">
                <span className="grid size-10 place-items-center rounded-xl bg-brand text-white shadow-xs">
                  <ShieldCheck size={20} aria-hidden />
                </span>
                <div className="leading-tight">
                  <b className="block text-base font-extrabold tabular-nums">100%</b>
                  <span className="text-xs font-semibold text-muted">Sifat kafolati</span>
                </div>
              </div>

              <div className="inline-flex w-fit items-center gap-2 rounded-full border border-line/90 bg-surface/85 px-3.5 py-1.5 text-xs font-bold tracking-wide text-ink shadow-2xs backdrop-blur-md">
                <span aria-hidden className="size-2 rounded-full bg-brand" />
                <span>Sifat</span>
                <span aria-hidden className="text-muted">•</span>
                <span>Stil</span>
                <span aria-hidden className="text-muted">•</span>
                <span>Ishonch</span>
              </div>

              <h1 className="mt-5 max-w-xl text-4xl leading-[1.08] font-extrabold tracking-tight sm:text-5xl xl:text-[3.25rem]">
                <span className="block">{company} Mebel —</span>
                Sizning <span className="text-accent">muvaffaqiyat</span> makoningiz uchun!
              </h1>

              <p className="mt-4 max-w-md text-base leading-relaxed text-muted sm:text-lg lg:text-ink/85">
                Zamonaviy ofis mebellari, ergonomik qulaylik va mustahkam sifat — barchasi bitta premium ekotizimda.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3 max-sm:[&>a]:flex-1 max-sm:[&>a]:px-4 max-sm:[&>a]:whitespace-nowrap">
                <Link href="/katalog" className={`${linkButton} pr-3.5`}>
                  <span>Katalogni ko&apos;rish</span>
                  <span aria-hidden className="grid size-7 place-items-center rounded-full bg-white/18">
                    <ArrowRight size={15} />
                  </span>
                </Link>
                <Link href="/aloqa" className={linkSecondary}>
                  <Headphones size={17} aria-hidden className="text-accent" />
                  <span>Biz bilan bog&apos;lanish</span>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Floating Trust Benefits + Promo Strip */}
        <div className="glass relative z-10 overflow-hidden rounded-panel max-lg:mt-6 lg:-mt-16">
          <div className="grid lg:grid-cols-[1fr_16.5rem]">
            <ul className="grid grid-cols-2 gap-x-4 gap-y-5 p-5 sm:p-6 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-line lg:px-0 lg:py-5">
              {benefits.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex items-start gap-3 sm:items-center lg:justify-center lg:px-5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                    <Icon size={22} strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0 text-sm">
                    <b className="block leading-snug font-bold">{title}</b>
                    <span className="block text-xs text-muted">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
            <Link
              href="/aksiyalar"
              className="group flex items-center justify-between gap-3 border-t border-line bg-linear-to-r from-brand to-brand-press px-5 py-4 text-white transition-all hover:brightness-105 lg:border-t-0 lg:border-l lg:border-white/10"
            >
              <span className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/15">
                  <Percent size={20} aria-hidden />
                </span>
                <span className="text-sm leading-tight">
                  <b className="block font-extrabold">Aksiya va chegirmalar</b>
                  <span className="text-xs text-white/80">{best > 0 ? `${best}% gacha eng yaxshi takliflar` : "Eng yaxshi takliflar"}</span>
                </span>
              </span>
              <ChevronRight size={19} aria-hidden className="shrink-0 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </div>
      </div>

      {/* MASHHUR MAHSULOTLAR */}
      {popular.results.length > 0 && (
        <Section id="popular" kicker="Mijozlar tanlovi" title="Mashhur mahsulotlar" more={{ href: "/katalog?ordering=popular", label: "Barchasini ko'rish" }}>
          <ProductGrid products={popular.results} eager={5} columns={5} />
        </Section>
      )}

      {/* KATEGORIYALAR */}
      {sections.length > 0 && (
        <Section id="sections" kicker="Yo'nalishlar" title="Kategoriyalar" more={{ href: "/katalog", label: "Butun katalog" }}>
          <ul className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {sections.slice(0, 8).map((category) => (
              <li key={category.id} className="max-sm:nth-[n+7]:hidden">
                <Link
                  href={`/katalog/${category.slug}`}
                  className="glass group flex h-full items-center gap-3 overflow-hidden rounded-card transition-all duration-300 hover:-translate-y-0.5 hover:border-edge hover:shadow-lift max-sm:flex-col max-sm:items-stretch sm:gap-4"
                >
                  <div className="relative overflow-hidden bg-subtle/60 sm:w-28 sm:shrink-0">
                    <Picture src={category.image} alt="" className="aspect-4/3 w-full transition-transform duration-500 group-hover:scale-105" />
                  </div>
                  <span className="min-w-0 flex-1 max-sm:px-3.5 max-sm:pb-3.5 sm:pr-3">
                    <b className="block truncate leading-snug font-bold transition-colors group-hover:text-accent">{category.name}</b>
                    <span className="mt-0.5 block text-xs font-medium text-muted tabular-nums">{category.products} ta mahsulot</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* AKSIYA VA CHEGIRMALAR */}
      {sale.results.length > 0 && (
        <section aria-labelledby="sale" className="grid gap-4 sm:gap-5 lg:grid-cols-4">
          <div className="relative flex flex-col justify-between gap-8 overflow-hidden rounded-panel bg-linear-to-br from-brand via-brand to-brand-press p-6 text-white shadow-brand sm:p-8">
            <span aria-hidden className="pointer-events-none absolute -right-12 -bottom-12 size-44 rounded-full bg-white/10 blur-2xl" />
            <div className="relative">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
                <Percent size={13} aria-hidden /> Maxsus taklif
              </span>
              <h2 id="sale" className="mt-4 text-2xl leading-tight font-extrabold text-balance sm:text-3xl">
                Aksiya va chegirmalar
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-white/85 sm:text-base">
                Onlayn buyurtmada <b className="text-white tabular-nums">{best}% gacha</b> foydali narxlarda xarid qiling.
              </p>
            </div>
            <Link
              href="/aksiyalar"
              className="relative inline-flex min-h-12 items-center justify-center gap-2 self-start rounded-full bg-white px-6 text-sm font-extrabold text-graphite shadow-sm transition-transform hover:scale-[1.02] hover:bg-white/95"
            >
              Hammasini ko&apos;rish <ArrowRight size={17} aria-hidden />
            </Link>
          </div>
          <div className="lg:col-span-3">
            <ProductGrid products={sale.results} columns={3} />
          </div>
        </section>
      )}

      {/* YANGI MAHSULOTLAR */}
      {fresh.results.length > 0 && (
        <Section id="fresh" kicker="Yangi kolleksiya" title="Yangi mahsulotlar" more={{ href: "/katalog", label: "Barchasini ko'rish" }}>
          <ProductGrid products={fresh.results} />
        </Section>
      )}

      {/* BUYURTMA JARAYONI */}
      <Section id="steps" kicker="Oddiy va qulay" title="Buyurtma qanday o'tadi">
        <ol className="grid gap-4 md:grid-cols-3 md:gap-6">
          {steps.map(({ num, title, text }) => (
            <li key={num} className="glass relative overflow-hidden rounded-panel p-6 transition-all hover:border-edge">
              <span className="inline-flex rounded-full bg-accent-soft px-3 py-1 text-xs font-extrabold text-accent-deep tabular-nums">
                {num}-qadam
              </span>
              <h3 className="mt-4 text-lg font-extrabold">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* HAMKORLAR VA KORPORATIV B2B */}
      <section aria-labelledby="partners" className="relative overflow-hidden rounded-panel border border-white/10 bg-shell p-6 text-white shadow-lift sm:p-10">
        <span aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-brand/20 blur-3xl" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.15fr_1.35fr]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/8 px-3.5 py-1 text-xs font-bold text-white/90">
              <BriefcaseBusiness size={14} aria-hidden className="text-accent" /> Korporativ mijozlar va hamkorlar
            </span>
            <h2 id="partners" className="mt-4 text-2xl leading-tight font-extrabold sm:text-3xl">
              Ofisingizni noldan zamonaviy uslubda jihozlaymiz
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-white/75 sm:text-base">
              Banklar, IT kompaniyalar, biznes markazlar va davlat tashkilotlari uchun individual yechimlar, ulgurji narxlar va tezkor yetkazib berish.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/aloqa" className={linkButton}>
                Korporativ taklif olish <ArrowRight size={17} aria-hidden />
              </Link>
              <Link href="/haqimizda" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/20 bg-white/8 px-6 text-sm font-bold text-white transition-colors hover:bg-white/15">
                Kompaniya haqida
              </Link>
            </div>
          </div>
          <ul className="grid gap-3.5 sm:grid-cols-3 lg:grid-cols-1">
            {b2bHighlights.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-3.5 rounded-card border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/20 text-accent">
                  <Icon size={20} aria-hidden />
                </span>
                <div>
                  <b className="block text-sm font-bold text-white">{title}</b>
                  <p className="mt-0.5 text-xs leading-relaxed text-white/70">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* DO'KONLARIMIZ (SHOURUMLAR) */}
      {info.branches.length > 0 && (
        <Section id="shops" kicker="Filiallarimiz" title="Do'konlarimiz" more={{ href: "/aloqa", label: "Barcha manzillar" }}>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {info.branches.map((branch) => (
              <li key={branch.id} className="glass flex items-start gap-4 rounded-card p-5 transition-all hover:border-edge hover:shadow-lift">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                  <MapPin size={21} strokeWidth={1.75} aria-hidden />
                </span>
                <span className="min-w-0">
                  <b className="block text-base font-extrabold">{branch.name}</b>
                  <span className="mt-1 block text-sm text-muted">{branch.address || info.work_hours}</span>
                  {branch.phone && (
                    <a href={phoneHref(branch.phone)} className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-ink tabular-nums hover:text-accent">
                      <Phone size={14} aria-hidden className="text-accent" /> {branch.phone}
                    </a>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
