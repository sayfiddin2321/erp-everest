"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  Boxes,
  Building2,
  CalendarClock,
  CircleAlert,
  HandCoins,
  type LucideIcon,
  PackageSearch,
  Plus,
  ShoppingCart,
  Users,
  Vault,
  Warehouse as WarehouseIcon,
} from "lucide-react";
import Link from "next/link";

import { DataState } from "@/components/ui";
import { StatTile, type StatTone } from "@/components/ui/stat-tile";
import { TodayStrip } from "@/features/activity/today-strip";
import { AuditList } from "@/features/audit-list";
import { useAuth, useCan } from "@/features/auth/auth-provider";
import { useOrderTodo } from "@/features/orders/use-orders";
import { Overview } from "@/features/reports/overview";
import { todoLabels, useTransferTodo } from "@/features/transfers/use-transfers";
import { api } from "@/lib/api";
import { formatDate, formatMoney, formatNumber, today } from "@/lib/format";
import type { AuditEntry, Branch, Page, StockSummary, TransferTodo, User, Warehouse } from "@/types/api";

function CountTile({ label, path, icon, tone }: { label: string; path: string; icon: LucideIcon; tone: StatTone }) {
  const query = useQuery({ queryKey: ["count", path], queryFn: () => api<Page<Branch | Warehouse | User>>(path) });
  return <StatTile label={label} icon={icon} tone={tone} value={query.data ? formatNumber(query.data.count) : query.error ? "Xato" : "..."} />;
}

function StockTiles() {
  const { data, error } = useQuery({ queryKey: ["stock", "summary"], queryFn: () => api<StockSummary>("inventory/summary/") });
  const show = (value?: string) => value ?? (error ? "Xato" : "...");
  return (
    <>
      <StatTile label="Ombordagi mahsulot, dona" icon={Boxes} tone="sky" value={show(data && formatNumber(data.units))} href="/erp/inventory" />
      <StatTile label="Umumiy qoldig'i kam" icon={PackageSearch} tone="gold" value={show(data && formatNumber(data.low))} href="/erp/inventory?state=low" />
      {data?.value !== undefined && <StatTile label="Qoldiq tannarxi" icon={Vault} tone="teal" value={formatMoney(Math.round(Number(data.value)))} />}
    </>
  );
}

function DebtTiles() {
  const debts = useQuery({ queryKey: ["sales", "debts"], queryFn: () => api<{ total: string; overdue: string }>("sales/debts/") });
  const show = (value?: string) => (value === undefined ? (debts.error ? "Xato" : "...") : formatMoney(value));
  return (
    <>
      <StatTile label="Xaridorlar qarzi" icon={HandCoins} tone="accent" value={show(debts.data?.total)} href="/erp/sales?debt=any" />
      <StatTile label="Muddati o'tgan qarz" icon={CalendarClock} tone="accent" value={show(debts.data?.overdue)} href="/erp/sales?debt=overdue" />
    </>
  );
}

/** Kutayotgan ishlar: bo'lmasa blok ham ko'rinmaydi. */
function Waiting() {
  const orders = useOrderTodo().data?.new ?? 0;
  const transfers = Object.entries(useTransferTodo().data ?? {}).filter(([, count]) => count > 0) as [keyof TransferTodo, number][];
  if (!orders && !transfers.length) return null;
  const row = "flex min-h-12 items-center gap-3 rounded-control border border-line bg-surface px-4 text-sm font-semibold shadow-card transition-all hover:-translate-y-0.5 hover:border-edge hover:shadow-lift";
  const count = "ml-auto rounded-full bg-brand px-2.5 text-xs leading-6 font-extrabold text-white tabular-nums";
  return (
    <section aria-labelledby="waiting" className="rounded-panel border border-gold/40 bg-gold-soft/75 p-5">
      <h2 id="waiting" className="mb-3 flex items-center gap-2 text-base font-extrabold text-ink">
        <CircleAlert size={19} className="text-gold" aria-hidden /> Sizni kutayotgan ishlar
      </h2>
      <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {orders > 0 && (
          <li>
            <Link href="/erp/orders?status=new" className={row}>
              <ShoppingCart size={18} className="text-accent" aria-hidden /> Yangi onlayn buyurtmalar <span className={count}>{orders}</span>
            </Link>
          </li>
        )}
        {transfers.map(([kind, value]) => (
          <li key={kind}>
            <Link href={`/erp/transfers?todo=${kind}`} className={row}>
              <ArrowLeftRight size={18} className="text-accent" aria-hidden /> {todoLabels[kind]} <span className={count}>{value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Welcome({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  const actions = [
    { href: "/erp/sales/new", label: "Yangi sotuv", icon: Plus, show: useCan("sale.create"), main: true },
    { href: "/erp/purchases", label: "Kirim", icon: ArrowDownToLine, show: useCan("stock.receive") },
    { href: "/erp/transfers", label: "Ko'chirish", icon: ArrowLeftRight, show: useCan("transfer.request") },
  ].filter((action) => action.show);
  return (
    <header className="relative overflow-hidden rounded-panel border border-white/10 bg-shell text-white shadow-lift">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/sahna/oqshom.webp" alt="" className="absolute inset-y-0 right-0 h-full w-3/5 object-cover object-[80%_45%] opacity-80 [mask-image:linear-gradient(to_right,transparent,black_48%)] max-sm:hidden" />
      <span aria-hidden className="pointer-events-none absolute -top-20 -left-20 size-60 rounded-full bg-brand/20 blur-3xl" />
      <div className="relative p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2.5 text-xs font-bold">
          <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-white/90 tabular-nums">{formatDate(today())}</span>
          <span className="rounded-full border border-brand/40 bg-brand/20 px-3 py-1 text-white">{isAdmin ? "Super Admin" : "Xodim paneli"}</span>
        </div>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Assalomu alaykum, {name}</h1>
        <p className="mt-1 max-w-md text-sm text-white/75">Kompaniya savdolari, filiallar va ombor holatining jonli ko&apos;rsatkichlari.</p>
        {actions.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2.5">
            {actions.map(({ href, label, icon: Icon, main }) => (
              <Link
                key={href}
                href={href}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-bold transition-all ${main ? "bg-brand text-white shadow-brand hover:bg-brand-press" : "border border-white/15 bg-white/10 text-white backdrop-blur-md hover:bg-white/20"}`}
              >
                <Icon size={17} aria-hidden /> {label}
              </Link>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}

function RecentActions() {
  const query = useQuery({ queryKey: ["audit", "recent"], queryFn: () => api<Page<AuditEntry>>("audit/?page_size=8") });
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-extrabold">Oxirgi operatsiyalar</h2>
        <Link href="/erp/audit" className="inline-flex min-h-10 items-center gap-1 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-ink transition-colors hover:border-edge hover:text-accent">
          Hammasi <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      <DataState query={query} empty={query.data?.count === 0 && "Hali amal bajarilmagan."}>
        <AuditList entries={query.data?.results ?? []} />
      </DataState>
    </section>
  );
}

function QuickCards({ isAdmin }: { isAdmin: boolean }) {
  const canSell = useCan("sale.create");
  const canStock = useCan("stock.view");
  const canTransfer = useCan("transfer.request") || useCan("transfer.approve");
  const canPurchase = useCan("stock.receive");
  const canOrders = useCan("order.view") || useCan("order.manage");

  const items: { href: string; title: string; hint: string; icon: LucideIcon; accent?: boolean; show: boolean }[] = [
    { href: "/erp/sales/new", title: "Yangi sotuv (POS)", hint: "Tez sotish va chek chiqarish", icon: Plus, accent: true, show: canSell },
    { href: "/erp/inventory", title: "Barcha do'konlar qoldig'i", hint: "Qoldiqni ko'rish va 1 bosishda so'rash", icon: Boxes, show: canStock },
    { href: "/erp/transfers", title: "Do'konlararo ko'chirish", hint: "So'rovlar, jo'natish va qabul qilish", icon: ArrowLeftRight, show: canTransfer },
    { href: "/erp/purchases", title: "Omborga kirim", hint: "Yangi partiya va Excel import", icon: ArrowDownToLine, show: canPurchase },
    { href: "/erp/orders", title: "Onlayn buyurtmalar", hint: "Sayt va Telegramdan kelgan buyurtmalar", icon: ShoppingCart, show: canOrders && !canPurchase },
    { href: "/erp/products/new", title: "Mahsulot qo'shish", hint: "Rasm va tavsiya narx bilan 10 soniyada", icon: PackageSearch, show: isAdmin },
  ].filter((item) => item.show).slice(0, 4);

  if (!items.length) return null;

  return (
    <section aria-label="Kunlik tezkor amallar">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {items.map(({ href, title, hint, icon: Icon, accent }) => (
          <Link
            key={href}
            href={href}
            className={`group flex items-start gap-3.5 rounded-panel border p-4 transition-all hover:-translate-y-0.5 hover:shadow-lift ${
              accent
                ? "border-brand/30 bg-brand text-white shadow-brand"
                : "glass border-line hover:border-edge"
            }`}
          >
            <span
              className={`grid size-11 shrink-0 place-items-center rounded-xl ${
                accent ? "bg-white/18 text-white" : "bg-accent-soft text-accent"
              }`}
            >
              <Icon size={20} aria-hidden />
            </span>
            <span className="min-w-0">
              <b className="block text-sm font-extrabold leading-snug">{title}</b>
              <span className={`mt-0.5 block text-xs leading-snug ${accent ? "text-white/85" : "text-muted"}`}>{hint}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "super_admin";
  const canStock = useCan("stock.view");
  const sells = useCan("sale.create");
  const seesReports = useCan("report.view");
  return (
    <div className="space-y-7">
      <Welcome name={user?.display_name ?? ""} isAdmin={isAdmin} />
      <QuickCards isAdmin={isAdmin} />
      <Waiting />
      <TodayStrip />
      {seesReports && <Overview />}
      <section aria-labelledby="state">
        <h2 id="state" className="mb-3 text-lg font-extrabold">Hozirgi holat</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {sells && <DebtTiles />}
          {canStock && <StockTiles />}
          <CountTile label="Faol filiallar" path="branches/?is_active=true&page_size=1" icon={Building2} tone="sky" />
          <CountTile label="Faol omborlar" path="warehouses/?is_active=true&page_size=1" icon={WarehouseIcon} tone="gold" />
          {isAdmin && <CountTile label="Faol xodimlar" path="users/?is_active=true&role=employee&page_size=1" icon={Users} tone="teal" />}
        </div>
      </section>
      {isAdmin && <RecentActions />}
    </div>
  );
}
