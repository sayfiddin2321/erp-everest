"use client";

import {
  ArrowRight,
  Bell,
  Building2,
  Check,
  ChevronRight,
  ClipboardList,
  Heart,
  House,
  LayoutDashboard,
  LayoutGrid,
  Moon,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { Alert, Badge, Button, Checkbox, DataState, Modal, Pager, SelectField, Table, TextArea, TextField } from "@/components/ui";
import { confirmThen, ConfirmHost } from "@/components/ui/confirm";
import { Drawer, Dropdown, Radio, Skeleton, Switch, Tabs, toast, ToastHost } from "@/components/ui/controls";
import { StatTile } from "@/components/ui/stat-tile";
import { CategoryIcon } from "@/features/store/category-icon";
import { Logo } from "@/features/store/header";
import { Crumbs, ProductCard } from "@/features/store/parts";
import { type Theme, ThemeToggle } from "@/features/theme/theme";
import { formatMoney } from "@/lib/format";
import type { StoreProduct } from "@/types/store";

const palette: { token: string; label: string; light: string; dark: string }[] = [
  { token: "brand", label: "Everest Red", light: "#E51D2A", dark: "#E51D2A" },
  { token: "brand-press", label: "Dark Red", light: "#B51220", dark: "#B51220" },
  { token: "accent", label: "Urg'u", light: "#E51D2A", dark: "#F02735" },
  { token: "canvas", label: "Sahifa foni", light: "#F6F6F8", dark: "#121315" },
  { token: "surface", label: "Karta", light: "#FFFFFF", dark: "#1C1E22" },
  { token: "raised", label: "Ko'tarilgan", light: "#FFFFFF", dark: "#25282D" },
  { token: "subtle", label: "Yumshoq fon", light: "#EEEEF1", dark: "#262930" },
  { token: "line", label: "Chegara", light: "#E7E7EB", dark: "#33363D" },
  { token: "edge", label: "Kuchli chegara", light: "#D3D4DA", dark: "#464A53" },
  { token: "ink", label: "Asosiy matn", light: "#202124", dark: "#FFFFFF" },
  { token: "muted", label: "Ikkinchi matn", light: "#686C75", dark: "#A6A8AE" },
  { token: "shell", label: "To'q panel", light: "#18191D", dark: "#16171A" },
  { token: "success", label: "Muvaffaqiyat", light: "#0D6B52", dark: "#63D2AB" },
  { token: "danger", label: "Xato", light: "#B3261E", dark: "#FF938B" },
  { token: "teal", label: "Grafik 2", light: "#008A70", dark: "#1F9C82" },
  { token: "gold", label: "Grafik 3", light: "#C98410", dark: "#C98A1E" },
  { token: "sky", label: "Grafik 4", light: "#3A7DBD", dark: "#4D90D0" },
  { token: "accent-soft", label: "Urg'u foni", light: "#FDECEE", dark: "#3B1A1F" },
];

const rows = [
  { sku: "EV-DESK-01", name: "Rahbar stoli Executive Walnut", stock: 12, price: 3_990_000, tone: "success", state: "Mavjud" },
  { sku: "EV-CHR-04", name: "Ergonomik ofis kreslosi Pro", stock: 3, price: 1_990_000, tone: "gold", state: "Kam qoldi" },
  { sku: "EV-CAB-09", name: "Hujjat shkafi Loft Graphite", stock: 0, price: 2_450_000, tone: "danger", state: "Tugagan" },
] as const;

const refetch = () => toast("Ma'lumotlar qayta yuklandi");

function Block({ id, index, title, subtitle, children }: { id?: string; index: string; title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section id={id} className="border-t border-line pt-6">
      <div className="mb-4">
        <div className="flex items-baseline gap-2.5">
          <span className="text-xs font-extrabold tracking-widest text-accent tabular-nums">{index}</span>
          <h3 className="text-base font-extrabold tracking-tight sm:text-lg">{title}</h3>
        </div>
        {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function Samples({ theme, products }: { theme: Theme; products: StoreProduct[] }) {
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<"modal" | "drawer" | null>(null);
  const isDark = theme === "dark";

  return (
    <div data-theme={theme} className="min-w-0 space-y-8 rounded-panel border border-line bg-canvas p-5 text-ink shadow-card sm:p-7">
      {/* Theme Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-surface p-4 shadow-card">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
            {isDark ? <Moon size={19} aria-hidden /> : <Sun size={19} aria-hidden />}
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold">{isDark ? "Dark Theme" : "Light Theme"}</h2>
              <Badge tone={isDark ? "accent" : "neutral"}>{isDark ? "#121315" : "#F6F6F8"}</Badge>
            </div>
            <p className="text-xs text-muted">Sifat. Stil. Ishonch. — Shop • ERP • Mini App</p>
          </div>
        </div>
        <Logo />
      </div>

      {/* 01. Rang Tokenlari */}
      <Block index="01" title="Rang tokenlari" subtitle="Barcha platformalar uchun yagona semantik palitra">
        <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {palette.map(({ token, label, light, dark }) => (
            <li key={token} className="min-w-0 text-[0.6875rem]">
              <span className="block h-11 rounded-control border border-line shadow-2xs" style={{ background: `var(--color-${token})` }} />
              <b className="mt-1.5 block truncate font-bold">{token}</b>
              <span className="block truncate text-muted">{label}</span>
              <code className="block font-mono text-[0.625rem] text-muted">{isDark ? dark : light}</code>
            </li>
          ))}
        </ul>
      </Block>

      {/* 02. Tipografika va Radius / Glass */}
      <Block index="02" title="Tipografika va Yuzalar" subtitle="Manrope shrifti, tabular raqamlar va muvozanatli glassmorphism">
        <div className="grid gap-4 sm:grid-cols-[1.3fr_1fr]">
          <div className="glass space-y-2 rounded-card p-4">
            <p className="text-3xl leading-tight font-extrabold tracking-tight">Everest Mebel 48</p>
            <p className="text-xl font-extrabold">Bo&apos;lim sarlavhasi 28</p>
            <p className="text-base font-bold">Karta nomi 18 — Rahbar stoli</p>
            <p className="text-sm text-ink">Asosiy matn 16. Zamonaviy ofis mebellari va mustahkam sifat.</p>
            <p className="text-xs text-muted">Izoh 14. Har kuni 9:00 dan 20:00 gacha • Toshkent</p>
            <div className="flex items-baseline gap-2.5 pt-1 tabular-nums">
              <span className="text-lg font-extrabold">{formatMoney(3_990_000)}</span>
              <s className="text-xs text-muted">{formatMoney(4_990_000)}</s>
            </div>
          </div>
          <div className="space-y-3">
            <div className="glass rounded-card p-4">
              <p className="text-xs font-bold text-muted uppercase">Elevated Surface (glass)</p>
              <p className="mt-1 text-xs text-muted">Radius: 16px • Border: 1px solid line</p>
            </div>
            <div className="relative overflow-hidden rounded-card border border-line p-4">
              <span aria-hidden className="pointer-events-none absolute -top-6 -right-6 size-24 rounded-full bg-brand/30 blur-2xl" />
              <div className="frosted relative rounded-control border border-line/80 p-3">
                <p className="text-xs font-bold">Balanced Glassmorphism</p>
                <p className="mt-0.5 text-[0.7rem] text-muted">Header, TabBar va Hero panellar</p>
              </div>
            </div>
          </div>
        </div>
      </Block>

      {/* 03. Tugmalar va barcha holatlar */}
      <Block index="03" title="Tugmalar va holatlar" subtitle="Default, Hover, Active, Focus, Loading va Disabled holatlari">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button>Asosiy <ArrowRight size={16} aria-hidden /></Button>
            <Button className="rounded-full px-6">Katalogni ko&apos;rish <ArrowRight size={16} aria-hidden /></Button>
            <Button variant="secondary">Ikkinchi</Button>
            <Button variant="ghost">Yengil</Button>
            <Button variant="danger">O&apos;chirish</Button>
            <Button icon variant="secondary" aria-label="Qidirish"><Search size={18} /></Button>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm">Kichik (sm)</Button>
            <Button loading />
            <Button disabled>O&apos;chirilgan</Button>
            <Button variant="secondary" disabled>O&apos;chirilgan</Button>
            <Button variant="secondary" className="ring-2 ring-accent ring-offset-2 ring-offset-canvas">Focus holati</Button>
          </div>
        </div>
      </Block>

      {/* 04. Formalar va Qidiruv */}
      <Block index="04" title="Maydonlar, Qidiruv va Tanlovlar" subtitle="Default, Fokus, Xato va O'chirilgan holatlar">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <TextField label="Aqlli qidiruv (Smart Search)" leading={<Search size={17} />} placeholder="Ofis stoli, kreslo yoki SKU bo'yicha qidiring..." className="rounded-full" />
          </div>
          <TextField label="Mijoz ismi" placeholder="Aziza Karimova" />
          <TextField label="Telefon raqami" defaultValue="+998 90 111" error="Raqam to'liq kiritilmagan" />
          <SelectField label="Filial" hint="Mahsulot shu filialdan beriladi">
            <option>Chilonzor filiali</option>
            <option>Yunusobod filiali</option>
          </SelectField>
          <TextField label="Hujjat raqami" defaultValue="EV-2026-0128" disabled />
          <div className="sm:col-span-2">
            <TextArea label="Yetkazib berish izohi" placeholder="Qavat, lift bormi, qo'shimcha ma'lumot..." rows={2} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-card border border-line bg-surface px-4 py-3">
          <Checkbox label="Faqat mavjudlari" defaultChecked />
          <Radio label="Kuryer" name={`${theme}-delivery`} defaultChecked />
          <Radio label="Olib ketish" name={`${theme}-delivery`} />
          <Switch label="Onlayn sotuvda" defaultChecked />
          <Switch label="O'chirilgan" disabled />
        </div>
      </Block>

      {/* 05. Mahsulot va Kategoriya kartalari */}
      <Block index="05" title="Mahsulot va Kategoriya kartalari" subtitle="Online Store va Telegram Mini App uchun asosiy kartochkalar">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {products.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {["Rahbar stollari", "Ofis kreslolari", "Ofis shkaflari", "Konferens stollari"].map((name) => (
            <div key={name} className="glass group flex min-h-12 items-center gap-3 rounded-control px-3.5 text-sm font-semibold transition-colors hover:border-edge hover:bg-subtle">
              <CategoryIcon name={name} className="shrink-0 text-accent" />
              <span>{name}</span>
              <ChevronRight size={16} aria-hidden className="ml-auto text-muted transition-transform group-hover:translate-x-0.5" />
            </div>
          ))}
        </div>
      </Block>

      {/* 06. ERP Ko'rsatkichlar */}
      <Block index="06" title="ERP Ko'rsatkich kartalari (KPI)" subtitle="Umumiy savdo, kassa, buyurtmalar va ombor nazorati">
        <div className="grid gap-3 sm:grid-cols-2">
          <StatTile label="Bugungi savdo" value={formatMoney(24_350_000)} icon={TrendingUp} tone="brand" trend={{ value: "+18.4%", positive: true }} note="14 ta yakunlangan sotuv" />
          <StatTile label="Kassadagi qoldiq" value={formatMoney(8_120_000)} icon={Wallet} tone="teal" trend={{ value: "+6.2%", positive: true }} note="Naqd va terminal" />
          <StatTile label="Yangi buyurtmalar" value="7" icon={ShoppingCart} tone="gold" note="Tasdiqlash kutilmoqda" />
          <StatTile label="Kam qolgan mahsulot" value="3" icon={Package} tone="sky" trend={{ value: "Diqqat", positive: false }} note="Ombor minimal chegarasi" />
        </div>
      </Block>

      {/* 07. Jadval, Statuslar va Sahifalash */}
      <Block index="07" title="Jadval, Holat belgilari va Sahifalash" subtitle="Enterprise Data Table — gorizontal moslashuvchan">
        <Table head={["SKU", "Mahsulot", "Qoldiq", "Narx", "Holat"]}>
          {rows.map((row) => (
            <tr key={row.sku}>
              <td className="font-mono text-xs text-muted">{row.sku}</td>
              <td className="font-semibold">{row.name}</td>
              <td className="tabular-nums">{row.stock} dona</td>
              <td className="font-bold whitespace-nowrap tabular-nums">{formatMoney(row.price)}</td>
              <td><Badge tone={row.tone} dot>{row.state}</Badge></td>
            </tr>
          ))}
        </Table>
        <Pager data={{ count: 75, next: page < 3 ? "3" : null, previous: page > 1 ? "1" : null }} page={page} onPage={setPage} />
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge dot>Qoralama</Badge>
          <Badge tone="sky" dot>Yo&apos;lda</Badge>
          <Badge tone="gold" dot>Kutilmoqda</Badge>
          <Badge tone="success" dot>Yakunlandi</Badge>
          <Badge tone="danger" dot>Bekor qilingan</Badge>
          <Badge tone="accent" dot>Yangi</Badge>
        </div>
      </Block>

      {/* 08. Navigatsiya (Shop + ERP + Mini App) */}
      <Block index="08" title="Navigatsiya komponentlari" subtitle="Breadcrumbs, Tabs, ERP Sidebar va Telegram Mini App TabBar">
        <Crumbs items={[{ name: "Katalog", href: "/katalog" }, { name: "Rahbar stollari", href: "/katalog?search=rahbar" }]} />
        <Tabs
          label="Mahsulot haqida"
          items={[
            { name: "Tavsif", content: <p className="text-sm text-muted">Zamonaviy rahbar xonasi uchun yong&apos;oq va mat qora qoplamali keng stol.</p> },
            { name: "Texnik xususiyatlar", content: <p className="text-sm text-muted tabular-nums">O&apos;lchami: 2000 × 920 × 770 mm • Material: MDF / Shpon • Kafolat: 2 yil</p> },
            { name: "Yetkazib berish", content: <p className="text-sm text-muted">Toshkent shahrida 24 soat ichida bepul o&apos;rnatish bilan yetkaziladi.</p> },
          ]}
        />
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {/* ERP Sidebar sample */}
          <div className="rounded-card bg-shell p-3 text-white">
            <p className="mb-2 px-2 text-[0.6875rem] font-bold tracking-wider text-white/50 uppercase">ERP Navigatsiya</p>
            <div className="space-y-1 text-xs font-semibold">
              <div className="flex items-center gap-2.5 rounded-control bg-brand px-3 py-2 text-white"><LayoutDashboard size={15} /> Boshqaruv paneli</div>
              <div className="flex items-center gap-2.5 rounded-control px-3 py-2 text-white/80 hover:bg-white/10"><ShoppingBag size={15} /> Sotuvlar <span className="ml-auto rounded-full bg-brand px-1.5 text-[0.65rem] font-bold">4</span></div>
              <div className="flex items-center gap-2.5 rounded-control px-3 py-2 text-white/80 hover:bg-white/10"><Building2 size={15} /> Filiallar</div>
            </div>
          </div>
          {/* Mini App Bottom Bar sample */}
          <div className="flex flex-col justify-between rounded-card border border-line bg-surface p-3">
            <p className="px-1 text-[0.6875rem] font-bold tracking-wider text-muted uppercase">Mini App Bottom Navigation</p>
            <div className="mt-3 grid grid-cols-5 rounded-control border border-line bg-canvas/80 py-2 text-center text-[0.65rem] font-semibold text-muted">
              <span className="flex flex-col items-center gap-1 text-accent"><House size={17} /> Bosh</span>
              <span className="flex flex-col items-center gap-1"><LayoutGrid size={17} /> Katalog</span>
              <span className="relative flex flex-col items-center gap-1"><ShoppingCart size={17} /> Savat</span>
              <span className="flex flex-col items-center gap-1"><Heart size={17} /> Sevimli</span>
              <span className="flex flex-col items-center gap-1"><ClipboardList size={17} /> Buyurtma</span>
            </div>
          </div>
        </div>
      </Block>

      {/* 09. Modallar, Yon oynalar va Xabarlar */}
      <Block index="09" title="Oynalar, Tasdiqlash va Bildirishnomalar" subtitle="Modal, Drawer, Confirmation Dialog, Dropdown va Toast">
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" onClick={() => setOpen("modal")}>Modal oyna</Button>
          <Button variant="secondary" onClick={() => setOpen("drawer")}>Yon oyna (Drawer)</Button>
          <Button variant="secondary" onClick={() => confirmThen("Qoralama hujjat o'chirilsinmi? Bu amalni ortga qaytarib bo'lmaydi.", () => toast("Muvaffaqiyatli o'chirildi"))}>
            <Trash2 size={16} aria-hidden /> Tasdiqlash
          </Button>
          <Button variant="secondary" onClick={() => toast("Mahsulot savatchaga qo'shildi")}>
            <Bell size={16} aria-hidden /> Toast xabar
          </Button>
          <Dropdown
            label="Amallar"
            items={[
              { name: "Tahrirlash", onSelect: () => toast("Tahrirlash ochildi") },
              { name: "Nusxa olish", onSelect: () => toast("Nusxa yaratildi") },
              { name: "O'chirish", onSelect: () => toast("O'chirildi"), danger: true },
            ]}
          />
        </div>
      </Block>

      {/* 10. Yuklanish, Bo'sh, Xato va Ogohlantirishlar */}
      <Block index="10" title="Yuklanish, Bo'sh va Xato holatlari" subtitle="Barcha API holatlari uchun yagona tajriba">
        <div className="space-y-3.5">
          <div className="glass flex items-center gap-4 rounded-card p-4" role="status">
            <span className="sr-only">Yuklanmoqda</span>
            <Skeleton className="size-14 shrink-0 rounded-xl" />
            <span className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <DataState query={{ isPending: false, error: null, refetch }} empty="Hali buyurtmalar mavjud emas">{null}</DataState>
            <DataState query={{ isPending: false, error: new Error("Server bilan aloqa uzildi"), refetch }}>{null}</DataState>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Alert tone="danger">Omborda yetarli mahsulot qolmagan.</Alert>
            <Alert tone="warning">3 ta mahsulot minimal qoldiqdan past.</Alert>
            <Alert tone="success">Buyurtma #EV-1042 muvaffaqiyatli tasdiqlandi.</Alert>
            <Alert tone="info">Yangi narxlar sinxronizatsiya qilindi.</Alert>
          </div>
        </div>
      </Block>

      {open === "modal" && (
        <Modal title="Yangi mijoz qo'shish" onClose={() => setOpen(null)}>
          <div className="space-y-4">
            <TextField label="Mijoz F.I.Sh" placeholder="Jamshid Toshmatov" data-autofocus />
            <TextField label="Telefon" placeholder="+998 90 123 45 67" />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setOpen(null)}>Bekor qilish</Button>
              <Button onClick={() => { setOpen(null); toast("Mijoz saqlandi"); }}><Check size={16} /> Saqlash</Button>
            </div>
          </div>
        </Modal>
      )}
      {open === "drawer" && (
        <Drawer title="Katalog filtrlari" onClose={() => setOpen(null)}>
          <div className="space-y-4">
            <Checkbox label="Faqat chegirmadagilar" defaultChecked />
            <Checkbox label="Faqat omborda mavjudlari" />
            <SelectField label="Material">
              <option>Barcha materiallar</option>
              <option>Yong&apos;oq shpon</option>
              <option>Tabiiy charm</option>
            </SelectField>
            <Button className="w-full" onClick={() => { setOpen(null); toast("Filtrlar qo'llandi"); }}>Ko&apos;rsatish</Button>
          </div>
        </Drawer>
      )}
    </div>
  );
}

export function DesignSystem({ products }: { products: StoreProduct[] }) {
  const [view, setView] = useState<"both" | "light" | "dark">("both");

  return (
    <div className="mx-auto max-w-[112rem] px-3 py-6 sm:px-6 sm:py-10">
      {/* Top Design System Banner */}
      <header className="glass mb-8 rounded-panel p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-xs font-bold text-accent-deep">
              <Sparkles size={14} aria-hidden /> EVEREST MEBEL • Master Design System v2.0
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Yagona Dizayn Tizimi</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted sm:text-base">
              <b className="text-ink">Sifat. Stil. Ishonch.</b> — Online Magazin, Enterprise ERP va Telegram Mini App uchun yagona brend, rang tokenlari va qayta ishlatiluvchi UI komponentlar kutubxonasi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-full border border-line bg-canvas p-1 text-xs font-bold">
              {([["both", "Light + Dark"], ["light", "Light"], ["dark", "Dark"]] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setView(key)}
                  className={`min-h-9 rounded-full px-3.5 transition-colors ${view === key ? "bg-brand text-white shadow-xs" : "text-muted hover:text-ink"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <ThemeToggle className="border border-line bg-surface hover:bg-subtle" />
            <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-white shadow-brand transition-colors hover:bg-brand-press">
              Bosh sahifa <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      <div className={`grid items-start gap-6 ${view === "both" ? "xl:grid-cols-2" : "mx-auto max-w-4xl"}`}>
        {(view === "both" || view === "light") && <Samples theme="light" products={products} />}
        {(view === "both" || view === "dark") && <Samples theme="dark" products={products} />}
      </div>

      <ConfirmHost />
      <ToastHost />
    </div>
  );
}
