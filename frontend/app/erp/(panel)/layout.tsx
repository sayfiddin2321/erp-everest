"use client";

import {
  Activity,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Boxes,
  Building2,
  ChartColumn,
  ChevronDown,
  ClipboardCheck,
  Contact,
  FolderTree,
  Globe,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Radio,
  Receipt,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Store,
  TrendingUp,
  Truck,
  UserRound,
  Users,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";

import { Alert, Button } from "@/components/ui";
import { AppUpdateBanner } from "@/features/apps/update-banner";
import { useAuth, useCan } from "@/features/auth/auth-provider";
import { TwoFactorGate } from "@/features/auth/two-factor";
import { useOrderTodo } from "@/features/orders/use-orders";
import { useSaleTodo } from "@/features/sales/use-sales";
import { Logo } from "@/features/store/header";
import { ThemeToggle } from "@/features/theme/theme";
import { useTransferTodo } from "@/features/transfers/use-transfers";

interface NavItem {
  href: string;
  label: string;
  icon: typeof Menu;
  adminOnly?: boolean;
  /** Shulardan bittasi yetarli. */
  needs?: string[];
}

const groups: { title?: string; items: NavItem[] }[] = [
  { items: [{ href: "/erp/dashboard", label: "Boshqaruv paneli", icon: LayoutDashboard }, { href: "/erp/activity", label: "Kuzatuv", icon: Radio }] },
  {
    title: "Savdo",
    items: [
      { href: "/erp/orders", label: "Buyurtmalar", icon: ShoppingCart, needs: ["order.view", "order.manage"] },
      { href: "/erp/sales", label: "Sotuvlar", icon: ShoppingBag, needs: ["sale.create"] },
      { href: "/erp/customers", label: "Xaridorlar", icon: Contact, needs: ["sale.create"] },
    ],
  },
  {
    title: "Ombor",
    items: [
      { href: "/erp/products", label: "Mahsulotlar", icon: Package, needs: ["product.view"] },
      { href: "/erp/categories", label: "Kategoriyalar", icon: FolderTree, adminOnly: true },
      { href: "/erp/inventory", label: "Qoldiq", icon: Boxes, needs: ["stock.view"] },
      { href: "/erp/purchases", label: "Kirim", icon: ArrowDownToLine, needs: ["stock.receive"] },
      { href: "/erp/writeoffs", label: "Chiqim", icon: ArrowUpFromLine, needs: ["stock.writeoff"] },
      { href: "/erp/transfers", label: "Ko'chirish", icon: ArrowLeftRight, needs: ["transfer.request", "transfer.approve"] },
      { href: "/erp/counts", label: "Inventarizatsiya", icon: ClipboardCheck, needs: ["stock.count"] },
      { href: "/erp/movements", label: "Ombor harakatlari", icon: Repeat, needs: ["stock.view"] },
    ],
  },
  {
    title: "Moliya",
    items: [
      { href: "/erp/cash", label: "Kassa", icon: Wallet, needs: ["cash.manage"] },
      { href: "/erp/expenses", label: "Xarajatlar", icon: Receipt, needs: ["expense.create"] },
      { href: "/erp/suppliers", label: "Yetkazib beruvchilar", icon: Truck, needs: ["stock.receive", "supplier.pay"] },
      { href: "/erp/reports", label: "Hisobotlar", icon: ChartColumn, needs: ["report.view"] },
      { href: "/erp/profit", label: "Foyda", icon: TrendingUp, needs: ["report.view"] },
    ],
  },
  {
    title: "Boshqaruv",
    items: [
      { href: "/erp/branches", label: "Filiallar", icon: Building2 },
      { href: "/erp/store", label: "Do'kon sozlamalari", icon: Store, adminOnly: true },
      { href: "/erp/employees", label: "Xodimlar", icon: Users, adminOnly: true },
      { href: "/erp/audit", label: "Amallar tarixi", icon: History, adminOnly: true },
      { href: "/erp/system", label: "Tizim holati", icon: Activity, adminOnly: true },
      { href: "/erp/apps", label: "Ilovalar (APK / PC)", icon: Smartphone },
      { href: "/erp/help", label: "Qo'llanma", icon: HelpCircle },
      { href: "/erp/profile", label: "Profil", icon: UserRound },
    ],
  },
];

/** Telefonda bosh barmoq ostida: eng ko'p ochiladigan bo'limlar, ruxsati borlari. */
const quick = ["/erp/dashboard", "/erp/sales", "/erp/orders", "/erp/inventory", "/erp/activity"];

const sum = (counts?: Record<string, number>) => Object.values(counts ?? {}).reduce((total, count) => total + count, 0);

export default function PanelLayout({ children }: { children: ReactNode }) {
  const { user, status, retry, logout } = useAuth();
  const canSell = useCan("sale.create");
  const [menuOpen, setMenuOpen] = useState(false);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const waiting: Record<string, number> = {
    "/erp/transfers": sum(useTransferTodo().data),
    "/erp/orders": sum(useOrderTodo().data),
    "/erp/sales": sum(useSaleTodo().data),
  };
  const pathname = usePathname();
  const router = useRouter();
  const isAdmin = user?.role === "super_admin";
  const allowed = (item: NavItem) =>
    isAdmin || (!item.adminOnly && (!item.needs || item.needs.some((code) => user?.permissions.includes(code))));
  const current = groups.flatMap((group) => group.items).find((item) => pathname.startsWith(item.href));

  useEffect(() => {
    if (status === "ready" && !user) router.replace("/erp/login");
  }, [status, user, router]);

  if (status === "error") {
    return (
      <main className="mx-auto grid min-h-dvh max-w-sm place-content-center gap-4 p-4">
        <Alert>Server bilan aloqa yo&apos;q.</Alert>
        <Button onClick={retry}>Qayta urinish</Button>
      </main>
    );
  }
  if (!user) {
    return (
      <div role="status" className="grid min-h-dvh place-items-center bg-canvas text-muted">
        <span className="flex items-center gap-3 text-sm font-semibold">
          <span aria-hidden className="size-5 animate-spin rounded-full border-2 border-line border-t-brand" />
          EVEREST ERP yuklanmoqda...
        </span>
      </div>
    );
  }

  if (user.must_set_up_2fa) return <TwoFactorGate onLogout={logout} />;

  const shortcuts = groups.flatMap((group) => group.items).filter((item) => quick.includes(item.href) && allowed(item)).slice(0, 4);
  const badge = (count: number) => count > 0 && (
    <span className="ml-auto rounded-full bg-brand px-2 text-[0.7rem] leading-5 font-extrabold text-white shadow-xs tabular-nums">
      {count}<span className="sr-only"> ta ish kutmoqda</span>
    </span>
  );

  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/10 bg-shell px-4 py-3 text-white lg:hidden">
        <Link href="/erp/dashboard" className="flex items-center gap-2.5">
          <Logo />
          <span className="rounded-md bg-white/12 px-2 py-0.5 text-[0.65rem] font-extrabold tracking-widest uppercase">ERP</span>
        </Link>
        <div className="flex items-center gap-1.5">
          {canSell && (
            <Link
              href="/erp/sales/new"
              className="inline-flex min-h-9 items-center gap-1 rounded-full bg-brand px-3 text-xs font-extrabold text-white shadow-xs"
            >
              <Plus size={14} aria-hidden /> Sotuv
            </Link>
          )}
          <ThemeToggle className="hover:bg-white/10" />
          <button type="button" aria-label="Menyuni ochish" onClick={() => setMenuOpen(true)} className="grid size-10 place-items-center rounded-full hover:bg-white/10">
            <Menu size={20} />
          </button>
        </div>
      </header>

      {/* Enterprise Sidebar */}
      <aside className={`${menuOpen ? "fixed inset-0 z-40 block" : "hidden"} border-r border-white/8 bg-shell text-white lg:sticky lg:top-0 lg:z-auto lg:block lg:h-dvh`}>
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
            <Link href="/erp/dashboard" className="flex items-center gap-2.5">
              <Logo />
              <span className="rounded-md border border-white/15 bg-white/8 px-2 py-0.5 text-[0.625rem] font-extrabold tracking-widest text-white/90 uppercase">ERP</span>
            </Link>
            <button type="button" aria-label="Menyuni yopish" onClick={() => setMenuOpen(false)} className="grid size-10 place-items-center rounded-full hover:bg-white/10 lg:hidden"><X size={20} /></button>
          </div>

          <nav aria-label="Asosiy menyu" className="min-h-0 flex-1 overflow-y-auto px-3 py-3 [scrollbar-color:rgb(255_255_255/0.2)_transparent] [scrollbar-width:thin]">
            {groups.map(({ title, items }) => {
              const visible = items.filter(allowed);
              if (!visible.length) return null;
              const holdsCurrent = visible.some((item) => item.href === current?.href);
              const open = !title || (toggled[title] ?? (holdsCurrent || title === "Savdo" || title === "Ombor"));
              return (
                <div key={title ?? "main"} className="mb-1.5">
                  {title && (
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setToggled({ ...toggled, [title]: !open })}
                      className="mt-2 flex min-h-8 w-full items-center gap-2 rounded-control px-3 text-[0.6875rem] font-extrabold tracking-widest text-white/50 uppercase transition-colors hover:text-white/85"
                    >
                      {title}
                      {!open && badge(visible.reduce((total, item) => total + (waiting[item.href] ?? 0), 0))}
                      <ChevronDown size={14} aria-hidden className={`${open ? "rotate-180" : ""} transition-transform ${!open && visible.some((item) => waiting[item.href] > 0) ? "" : "ml-auto"}`} />
                    </button>
                  )}
                  {open && (
                    <div className="mt-0.5 space-y-0.5">
                      {visible.map(({ href, label, icon: Icon }) => {
                        const active = current?.href === href;
                        return (
                          <Link
                            key={href}
                            href={href}
                            onClick={() => setMenuOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className="flex min-h-11 items-center gap-3 rounded-control px-3 text-sm font-semibold text-white/75 transition-all hover:bg-white/8 hover:text-white aria-[current=page]:bg-brand aria-[current=page]:text-white aria-[current=page]:shadow-brand lg:min-h-10"
                          >
                            <Icon size={17} aria-hidden className={active ? "text-white" : "text-white/60"} />
                            <span className="truncate">{label}</span>
                            {badge(waiting[href] ?? 0)}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Profile & Footer Controls */}
          <div className="border-t border-white/10 p-3 max-lg:pb-tabbar">
            <Link href="/erp/profile" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-card bg-white/5 px-3 py-2.5 transition-colors hover:bg-white/10">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-sm font-extrabold text-white shadow-xs">
                {user.display_name.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0">
                <b className="block truncate text-sm font-bold text-white">{user.display_name}</b>
                <span className="block text-xs text-white/60">{isAdmin ? "Super Admin" : "Xodim"}</span>
              </span>
            </Link>
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs font-bold text-white/80">
              <Link href="/" className="flex min-h-9 items-center justify-center gap-1.5 rounded-control border border-white/10 bg-white/5 transition-colors hover:bg-white/12 hover:text-white">
                <Globe size={15} aria-hidden /> Do&apos;kon
              </Link>
              <button type="button" onClick={logout} className="flex min-h-9 items-center justify-center gap-1.5 rounded-control border border-white/10 bg-white/5 transition-colors hover:border-danger/40 hover:bg-danger/20 hover:text-white">
                <LogOut size={15} aria-hidden /> Chiqish
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Enterprise Workspace */}
      <div className="flex min-w-0 flex-col">
        {/* Desktop Top Utility Bar */}
        <header className="frosted sticky top-0 z-20 hidden items-center justify-between gap-4 border-b border-line px-8 py-3 lg:flex">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-bold text-muted">EVEREST ERP</span>
            {current && (
              <>
                <span className="text-muted/60">/</span>
                <span className="font-extrabold text-ink">{current.label}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            {canSell && (
              <Link
                href="/erp/sales/new"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-extrabold text-white shadow-xs transition-all hover:bg-brand-press hover:shadow-brand"
              >
                <Plus size={16} aria-hidden /> Yangi sotuv
              </Link>
            )}
            <Link
              href="/"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-ink transition-colors hover:border-edge hover:bg-subtle"
            >
              <Globe size={15} aria-hidden className="text-muted" /> Do&apos;kon
            </Link>
            <ThemeToggle className="size-10 border border-line bg-surface hover:border-edge hover:bg-subtle" />
          </div>
        </header>

        <main className="min-w-0 flex-1 p-4 max-lg:pb-24 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[96rem]">
            <AppUpdateBanner />
            {current && !allowed(current) ? <Alert>Bu bo&apos;lim uchun ruxsatingiz yo&apos;q.</Alert> : children}
          </div>
        </main>
      </div>

      {/* Mobile Bottom TabBar */}
      <nav aria-label="Tezkor menyu" className="tabbar fixed inset-x-0 bottom-0 z-50 border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="grid auto-cols-fr grid-flow-col">
          {shortcuts.map(({ href, label, icon: Icon }) => {
            const active = !menuOpen && current?.href === href;
            return (
              <li key={href}>
                <Link href={href} onClick={() => setMenuOpen(false)} aria-current={active ? "page" : undefined} className={tab}>
                  <span className={`relative grid h-7 w-11 place-items-center rounded-full transition-colors ${active ? "bg-accent-soft" : ""}`}>
                    <Icon size={19} aria-hidden />
                    {waiting[href] > 0 && <span className="absolute -top-0.5 right-0.5 size-2.5 rounded-full bg-brand"><span className="sr-only">{waiting[href]} ta ish kutmoqda</span></span>}
                  </span>
                  {href === "/erp/dashboard" ? "Panel" : label}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} className={`${tab} w-full ${menuOpen ? "text-accent" : ""}`}>
              <span className={`grid h-7 w-11 place-items-center rounded-full ${menuOpen ? "bg-accent-soft" : ""}`}>
                <Menu size={19} aria-hidden />
              </span>
              Menyu
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}

const tab = "flex h-16 flex-col items-center justify-center gap-1 text-[0.6875rem] font-semibold text-muted aria-[current=page]:text-accent";
