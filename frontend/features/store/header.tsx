"use client";

import { ClipboardList, Heart, House, LayoutGrid, Menu, Percent, Phone, ShoppingCart, Truck, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";

import { Drawer } from "@/components/ui/controls";
import { ThemeToggle } from "@/features/theme/theme";
import { useCart } from "@/lib/cart";
import { useFavorites } from "@/lib/favorites";
import { company } from "@/lib/format";
import { useTelegram, useTelegramStaff } from "@/lib/telegram";

import { phoneHref } from "./parts";
import { SearchForm } from "./search";

const links = [
  { href: "/", label: "Bosh sahifa", icon: House },
  { href: "/katalog", label: "Katalog", icon: LayoutGrid },
  { href: "/aksiyalar", label: "Aksiyalar", icon: Percent },
  { href: "/haqimizda", label: "Biz haqimizda" },
  { href: "/yetkazish", label: "Yetkazib berish", icon: Truck },
  { href: "/aloqa", label: "Aloqa" },
];

const isCurrent = (href: string, pathname: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

/** Everest Mebel brend belgisi: ham Light, ham Dark va to'q panellarda aniq o'qiladi. */
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 48 28" aria-hidden className="h-8 w-auto shrink-0 fill-brand">
        <path d="M0 27 15 8.5l5.2 5.7L28.5 1 48 27h-8.2L28.3 11.4l-4.9 7.1 5.4 5.9L26.6 27h-5l-6.8-10.6L8 27Z" />
      </svg>
      <span className="grid text-[1.1rem] leading-none font-extrabold tracking-tight uppercase">
        <span>{company}</span>
        <span className="mt-0.5 text-[0.6875rem] font-extrabold tracking-[0.22em] text-accent">Mebel</span>
      </span>
    </span>
  );
}

function IconLink({ href, label, count = 0, children }: { href: string; label: string; count?: number; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-label={count ? `${label}: ${count} ta` : label}
      className="relative hidden size-10.5 shrink-0 place-items-center rounded-full border border-transparent text-ink transition-all hover:border-line hover:bg-subtle sm:grid"
    >
      {children}
      {count > 0 && (
        <span aria-hidden className="absolute -top-0.5 -right-0.5 min-w-4.5 rounded-full bg-brand px-1 text-center text-[0.65rem] leading-4.5 font-bold text-white shadow-xs tabular-nums">
          {count}
        </span>
      )}
    </Link>
  );
}

export function Header({ phone, hours }: { phone?: string; hours?: string }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const cart = useCart()?.length;
  const liked = useFavorites()?.length;
  const inTelegram = useTelegram() !== null;
  const staff = useTelegramStaff();

  return (
    <header className="frosted sticky top-0 z-30 border-b border-line/80">
      <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3 sm:px-6 lg:flex-nowrap xl:gap-x-5">
        <Link href="/" aria-label={`${company} Mebel, bosh sahifa`} className="flex min-h-11 shrink-0 items-center">
          <Logo />
        </Link>

        <nav aria-label="Asosiy menyu" className="hidden items-center gap-0.5 text-sm lg:flex">
          {links.map(({ href, label, icon: Icon }) => {
            const active = isCurrent(href, pathname);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-10 items-center gap-1.5 rounded-full px-2 font-semibold whitespace-nowrap transition-all hover:bg-subtle aria-[current=page]:bg-brand aria-[current=page]:text-white aria-[current=page]:shadow-xs xl:px-3.5 ${href === "/" ? "lg:max-xl:hidden" : ""}`}
              >
                {Icon && <Icon size={15} aria-hidden className={`lg:max-xl:hidden ${active ? "text-white" : "text-muted"}`} />}
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="order-last w-full lg:order-none lg:ml-auto lg:w-auto lg:max-w-64 lg:min-w-0 lg:flex-1">
          <SearchForm />
        </div>

        {phone && !inTelegram && (
          <a href={phoneHref(phone)} className="hidden shrink-0 items-center gap-2.5 rounded-full border border-line/80 bg-surface/60 px-3.5 py-1.5 text-sm leading-tight transition-colors hover:border-edge hover:bg-surface 2xl:flex">
            <span className="grid size-8 place-items-center rounded-full bg-accent-soft text-accent">
              <Phone size={15} aria-hidden />
            </span>
            <span>
              <b className="block font-bold whitespace-nowrap tabular-nums">{phone}</b>
              <span className="block text-[0.7rem] text-muted">{hours || "Biz bilan bog'laning"}</span>
            </span>
          </a>
        )}

        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          {staff && (
            <Link href="/erp/dashboard" className="mr-1 flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-xs font-extrabold tracking-wide uppercase transition-colors hover:border-edge hover:bg-subtle">
              ERP
            </Link>
          )}
          <ThemeToggle className="size-10.5 border border-transparent hover:border-line hover:bg-subtle" />
          <IconLink href="/sevimlilar" label="Sevimlilar" count={liked}>
            <Heart size={19} aria-hidden />
          </IconLink>
          <IconLink href="/savat" label="Savat" count={cart}>
            <ShoppingCart size={19} aria-hidden />
          </IconLink>
          <IconLink href="/buyurtma/holat" label="Buyurtma holati">
            <UserRound size={19} aria-hidden />
          </IconLink>
          <button
            type="button"
            aria-label="Menyuni ochish"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className="grid size-11 place-items-center rounded-full hover:bg-subtle lg:hidden"
          >
            <Menu size={22} />
          </button>
        </div>
      </div>

      {open && (
        <Drawer title="Menyu" onClose={() => setOpen(false)}>
          <nav aria-label="Menyu" className="-mx-2 grid gap-1">
            {[...links, { href: "/buyurtma/holat", label: inTelegram ? "Buyurtmalarim" : "Buyurtma holati" }].map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                aria-current={isCurrent(href, pathname) ? "page" : undefined}
                className="flex min-h-12 items-center rounded-control px-4 font-semibold transition-colors hover:bg-subtle aria-[current=page]:bg-brand aria-[current=page]:text-white"
              >
                {label}
              </Link>
            ))}
          </nav>
          {phone && (
            <a href={phoneHref(phone)} className="mt-6 flex items-center gap-3 border-t border-line pt-6 font-bold">
              <span className="grid size-10 place-items-center rounded-full bg-accent-soft text-accent">
                <Phone size={18} aria-hidden />
              </span>
              <span>
                <span className="block tabular-nums">{phone}</span>
                {hours && <span className="block text-xs font-normal text-muted">{hours}</span>}
              </span>
            </a>
          )}
        </Drawer>
      )}
    </header>
  );
}

const tabs = [
  { href: "/", label: "Bosh sahifa", icon: House },
  { href: "/katalog", label: "Katalog", icon: LayoutGrid },
  { href: "/savat", label: "Savat", icon: ShoppingCart },
  { href: "/sevimlilar", label: "Sevimli", icon: Heart },
  { href: "/buyurtma/holat", label: "Buyurtmam", icon: ClipboardList },
];

/** Telefon va Mini App'da asosiy bo'limlar bosh barmoq ostida turadi. */
export function TabBar() {
  const pathname = usePathname();
  const count = useCart()?.length ?? 0;
  return (
    <nav aria-label="Tezkor menyu" className="tabbar fixed inset-x-0 bottom-0 z-30 border-t border-line pb-[env(safe-area-inset-bottom)] sm:hidden">
      <ul className="grid grid-cols-5">
        {tabs.map(({ href, label, icon: Icon }) => {
          const active = isCurrent(href, pathname) || (href === "/katalog" && pathname.startsWith("/mahsulot"));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className="flex h-16 flex-col items-center justify-center gap-1 text-[0.6875rem] font-semibold text-muted transition-colors aria-[current=page]:text-accent"
              >
                <span className={`relative grid h-7 w-11 place-items-center rounded-full transition-colors ${active ? "bg-accent-soft" : ""}`}>
                  <Icon size={20} aria-hidden />
                  {href === "/savat" && count > 0 && (
                    <span className="absolute -top-1 -right-0.5 min-w-4.5 rounded-full bg-brand px-1 text-center text-[0.65rem] leading-4.5 font-bold text-white tabular-nums">
                      {count}
                    </span>
                  )}
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
