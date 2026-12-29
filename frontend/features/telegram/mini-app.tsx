"use client";

import {
  ArrowRight,
  ClipboardList,
  Heart,
  House,
  LayoutGrid,
  Percent,
  Phone,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { Alert, Button } from "@/components/ui";
import { Logo } from "@/features/store/header";
import { ThemeToggle } from "@/features/theme/theme";
import { ApiError, enterTelegram } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { useFavorites } from "@/lib/favorites";
import { loadTelegram, rememberStaff } from "@/lib/telegram";

/** Qayerga o'tish: kanaldagi mahsulot, xabardagi havola yoki rejimning bosh sahifasi. */
function target(staff: boolean, start: string | undefined, to: string | null): string {
  const product = /^p(\d{1,15})$/.exec(start ?? "");
  if (product) return `/mahsulot/${product[1]}`;
  if (to && /^\/(katalog|aksiyalar|savat|sevimlilar|aloqa|buyurtma\/holat)$/.test(to)) return to;
  if (staff) return to && /^\/erp\/[\w/?=&-]*$/.test(to) ? to : "/erp/dashboard";
  return "/";
}

export function MiniApp() {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [outside, setOutside] = useState(false);
  const cartCount = useCart()?.length ?? 0;
  const favCount = useFavorites()?.length ?? 0;

  const enter = useCallback(async () => {
    try {
      const to = new URLSearchParams(location.search).get("to");
      const app = await loadTelegram();
      if (!app) return setOutside(true);
      app.ready();
      app.expand();
      const staff = await enterTelegram(app.initData).then(
        (me) => me !== null,
        (error) => {
          if (error instanceof ApiError && error.code === "otp_required") return true;
          throw error;
        },
      );
      rememberStaff(staff);
      router.replace(target(staff, app.initDataUnsafe.start_param, to));
    } catch (error) {
      setProblem(error instanceof ApiError || error instanceof Error ? error.message : "Xatolik yuz berdi.");
    }
  }, [router]);

  useEffect(() => {
    void enter();
  }, [enter]);

  const quickActions = [
    { href: "/aksiyalar", label: "Aksiyalar", icon: Percent, accent: true },
    { href: "/savat", label: "Savatcha", icon: ShoppingCart, count: cartCount },
    { href: "/buyurtma/holat", label: "Buyurtmalar", icon: ClipboardList },
    { href: "/katalog", label: "Katalog", icon: LayoutGrid },
    { href: "/sevimlilar", label: "Sevimlilar", icon: Heart, count: favCount },
    { href: "/aloqa", label: "Aloqa", icon: Phone },
  ];

  const navTabs = [
    { href: "/", label: "Bosh", icon: House, active: true },
    { href: "/katalog", label: "Katalog", icon: LayoutGrid },
    { href: "/savat", label: "Savat", icon: ShoppingCart, count: cartCount },
    { href: "/buyurtma/holat", label: "Buyurtma", icon: ClipboardList },
    { href: "/aloqa", label: "Aloqa", icon: UserRound },
  ];

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas sm:p-6">
      {/* Mobile-First Telegram Mini App Shell (Light & Dark adaptive) */}
      <div className="relative flex min-h-dvh w-full max-w-[26.5rem] flex-col overflow-hidden bg-canvas text-ink sm:min-h-[48rem] sm:rounded-[2rem] sm:border sm:border-line sm:shadow-lift">
        {/* Mini App Header */}
        <header className="frosted sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line/80 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="scale-90 origin-left"><Logo /></span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[0.65rem] font-extrabold tracking-wide text-accent-deep uppercase">Mini App</span>
            <ThemeToggle className="size-9 border border-line bg-surface hover:bg-subtle" />
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 p-4 pb-24">
          {/* Hero Interior Card */}
          <div className="relative overflow-hidden rounded-panel border border-line shadow-card">
            <div className="relative h-52 w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/sahna/kunduz.webp" alt="Everest Mebel" className="h-full w-full object-cover object-[76%_58%] dark:hidden" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/sahna/oqshom.webp" alt="Everest Mebel" className="hidden h-full w-full object-cover object-[76%_58%] dark:block" />
              <div aria-hidden className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/70 via-black/20 to-transparent" />
              <div className="absolute inset-x-4 bottom-3.5 flex items-end justify-between text-white">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[0.65rem] font-bold backdrop-blur-md">
                    <Sparkles size={11} aria-hidden /> Sifat • Stil • Ishonch
                  </span>
                  <p className="mt-1.5 text-lg leading-tight font-extrabold">Premium ofis mebellari</p>
                </div>
                <span className="grid size-9 place-items-center rounded-xl bg-brand text-white shadow-xs">
                  <ShieldCheck size={18} aria-hidden />
                </span>
              </div>
            </div>
          </div>

          {problem ? (
            <div className="glass space-y-4 rounded-panel p-5 text-center">
              <Alert>{problem}</Alert>
              <Button className="w-full rounded-full" onClick={() => { setProblem(null); void enter(); }}>Qayta urinish</Button>
              <Link href="/" className="inline-flex min-h-11 items-center justify-center text-sm font-bold text-accent">Do&apos;konni ochish</Link>
            </div>
          ) : !outside ? (
            <div className="glass flex flex-col items-center gap-3 rounded-panel p-8 text-center">
              <span aria-hidden className="size-7 animate-spin rounded-full border-2 border-line border-t-brand" />
              <p role="status" className="text-sm font-semibold text-muted">Telegram hisobi tekshirilmoqda...</p>
            </div>
          ) : (
            <>
              {/* Welcome Block */}
              <div className="space-y-2 px-1">
                <h1 className="text-2xl leading-tight font-extrabold tracking-tight">
                  Salom! <span aria-hidden>👋</span>
                </h1>
                <p className="text-sm leading-relaxed text-muted">
                  <b className="text-ink">Everest Mebel</b> Telegram Mini ilovasiga xush kelibsiz! Ofis va uy uchun zamonaviy mebellarni tez va oson tanlang.
                </p>
              </div>

              {/* Primary CTA */}
              <Link
                href="/katalog"
                className="flex min-h-13 w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-extrabold text-white shadow-brand transition-all hover:bg-brand-press active:scale-[0.985]"
              >
                Katalogni ko&apos;rish <ArrowRight size={17} aria-hidden />
              </Link>

              {/* 3x2 Quick Action Tiles (Matching Reference Mockup) */}
              <div className="grid grid-cols-3 gap-2.5">
                {quickActions.map(({ href, label, icon: Icon, count, accent }) => (
                  <Link
                    key={label}
                    href={href}
                    className="glass group relative flex flex-col items-center justify-center gap-2 rounded-card p-3.5 text-center transition-all hover:-translate-y-0.5 hover:border-edge hover:shadow-lift"
                  >
                    <span className={`grid size-10 place-items-center rounded-xl transition-colors ${accent ? "bg-brand text-white" : "bg-accent-soft text-accent group-hover:bg-brand group-hover:text-white"}`}>
                      <Icon size={19} aria-hidden />
                    </span>
                    <span className="text-xs font-bold text-ink">{label}</span>
                    {count !== undefined && count > 0 && (
                      <span className="absolute top-2 right-2 min-w-4.5 rounded-full bg-brand px-1 text-center text-[0.625rem] leading-4.5 font-extrabold text-white tabular-nums">
                        {count}
                      </span>
                    )}
                  </Link>
                ))}
              </div>

              {/* Staff / Full Site Shortcuts */}
              <div className="glass flex items-center justify-between gap-3 rounded-card p-3.5 text-xs">
                <div>
                  <b className="block font-bold text-ink">Xodimlar uchun</b>
                  <span className="text-muted">EVEREST ERP boshqaruv paneli</span>
                </div>
                <Link href="/erp/login" className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-line bg-canvas px-3.5 font-bold text-ink transition-colors hover:border-brand hover:text-accent">
                  ERP kirish <ArrowRight size={13} aria-hidden />
                </Link>
              </div>
            </>
          )}
        </div>

        {/* Bottom 5-Tab Navigation */}
        <nav aria-label="Mini App menyusi" className="tabbar fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[26.5rem] border-t border-line pb-[env(safe-area-inset-bottom)] sm:sticky">
          <ul className="grid grid-cols-5">
            {navTabs.map(({ href, label, icon: Icon, active, count }) => (
              <li key={label}>
                <Link
                  href={href}
                  className={`flex h-16 flex-col items-center justify-center gap-1 text-[0.65rem] font-bold transition-colors ${active ? "text-accent" : "text-muted hover:text-ink"}`}
                >
                  <span className={`relative grid h-7 w-10 place-items-center rounded-full ${active ? "bg-accent-soft" : ""}`}>
                    <Icon size={19} aria-hidden />
                    {count !== undefined && count > 0 && (
                      <span className="absolute -top-1 -right-0.5 min-w-4 rounded-full bg-brand px-1 text-center text-[0.6rem] leading-4 font-extrabold text-white tabular-nums">
                        {count}
                      </span>
                    )}
                  </span>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </main>
  );
}
