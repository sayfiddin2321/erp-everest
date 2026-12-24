import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { ToastHost } from "@/components/ui/controls";
import { Header, Logo, TabBar } from "@/features/store/header";
import { phoneHref } from "@/features/store/parts";
import { company } from "@/lib/format";
import { getInfo, siteUrl } from "@/lib/store";

export async function generateMetadata(): Promise<Metadata> {
  return { metadataBase: new URL(siteUrl()), openGraph: { siteName: `${company} Mebel`, locale: "uz_UZ", type: "website", images: ["/sahna/kunduz.webp"] } };
}

const shop = [
  ["/katalog", "Katalog"],
  ["/aksiyalar", "Aksiyalar va chegirmalar"],
  ["/sevimlilar", "Sevimlilar"],
  ["/savat", "Savatcha"],
  ["/buyurtma/holat", "Buyurtma holati"],
];
const about = [
  ["/haqimizda", "Biz haqimizda"],
  ["/yetkazish", "Yetkazib berish va qaytarish"],
  ["/faq", "Ko'p so'raladigan savollar"],
  ["/aloqa", "Aloqa va filiallar"],
  ["/tg", "Telegram Mini App"],
  ["/erp/login", "ERP tizimiga kirish"],
  ["/dizayn", "Dizayn tizimi"],
];

export default async function StoreLayout({ children }: { children: ReactNode }) {
  const info = await getInfo().catch(() => null);
  const column = (title: string, links: string[][]) => (
    <nav aria-label={title} className="flex flex-col items-start">
      <b className="mb-3 text-xs font-extrabold tracking-widest text-white/55 uppercase">{title}</b>
      {links.map(([href, label]) => (
        <Link key={href} href={href} className="py-1.5 text-sm text-white/80 transition-colors hover:text-white">
          {label}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <Header phone={info?.phone} hours={info?.work_hours} />
      <main className="mx-auto w-full max-w-[88rem] flex-1 px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      <footer className="mt-14 border-t border-white/10 bg-shell text-white/75 max-sm:pb-tabbar">
        <div className="mx-auto max-w-[88rem] px-4 py-12 sm:px-6 lg:py-16">
          <div className="grid grid-cols-2 gap-10 text-sm lg:grid-cols-[1.6fr_1fr_1fr_1.15fr]">
            <div className="text-white max-lg:col-span-2">
              <Logo />
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/70">
                <b className="text-white">Sifat. Stil. Ishonch.</b> — Zamonaviy rahbar xonalari, ofislar va korporativ makonlar uchun premium mebellar.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {info?.telegram && (
                  <a href={info.telegram} rel="noopener" className="inline-flex min-h-9 items-center rounded-full border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white transition-colors hover:border-brand hover:bg-brand">
                    Telegram
                  </a>
                )}
                {info?.instagram && (
                  <a href={info.instagram} rel="noopener" className="inline-flex min-h-9 items-center rounded-full border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white transition-colors hover:border-brand hover:bg-brand">
                    Instagram
                  </a>
                )}
              </div>
            </div>
            {column("Do'kon", shop)}
            {column("Kompaniya", about)}
            <address className="flex flex-col items-start not-italic max-lg:col-span-2">
              <b className="mb-3 text-xs font-extrabold tracking-widest text-white/55 uppercase">Bog&apos;lanish</b>
              {info?.phone && (
                <a href={phoneHref(info.phone)} className="py-1 text-xl font-extrabold text-white tabular-nums transition-colors hover:text-accent">
                  {info.phone}
                </a>
              )}
              {info?.work_hours && <span className="py-1 text-white/75">{info.work_hours}</span>}
              {info?.address && <span className="py-1 text-white/75">{info.address}</span>}
              <Link href="/aloqa" className="mt-3 inline-flex min-h-10 items-center rounded-full border border-white/15 bg-white/8 px-4 text-xs font-bold text-white transition-colors hover:border-brand hover:bg-brand">
                Maslahat olish
              </Link>
            </address>
          </div>
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-white/50">
            <p>© {new Date().getFullYear()} {company} Mebel. Barcha huquqlar himoyalangan.</p>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/maxfiylik" className="transition-colors hover:text-white">Maxfiylik siyosati</Link>
              <Link href="/shartlar" className="transition-colors hover:text-white">Foydalanish shartlari</Link>
              <span className="text-white/30">•</span>
              <span>Sifat. Stil. Ishonch.</span>
            </div>
          </div>
        </div>
      </footer>
      <TabBar />
      <ToastHost />
    </div>
  );
}
