"use client";

import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  ChartColumn,
  FileSpreadsheet,
  HelpCircle,
  Package,
  Printer,
  ShoppingBag,
  ShoppingCart,
} from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/ui";

const guides = [
  {
    icon: Package,
    title: "1. Mahsulot qo'shish va rasmlar",
    href: "/erp/products/new",
    cta: "Yangi mahsulot",
    steps: [
      "Mahsulot nomi, kategoriya va do'konlar uchun Tavsiya sotuv narxini kiriting.",
      "Rasmlarni shu sahifaning o'zida tanlang (1-rasm asosiy bo'lib do'kon va Telegram da chiqadi).",
      "Ko'p mahsulotni birga kiritish uchun Mahsulotlar sahifasidagi «Excel import» tugmasidan namuna faylni yuklab foydalaning.",
    ],
  },
  {
    icon: ArrowDownToLine,
    title: "2. Kirim qilish (Kelish narxi / Tannarx)",
    href: "/erp/purchases",
    cta: "Kirim bo'limi",
    steps: [
      "«Yangi kirim» tugmasini bosib ombor va yetkazib beruvchini tanlang.",
      "Mahsulotlarni qidiruvdan, shtrix-kod skanerdan yoki «Excel dan yuklash» orqali qo'shing va kelish narxini yozing.",
      "«Tasdiqlash» ni bosing — qoldiq avtomatik ko'payadi va foyda FIFO tannarx bo'yicha hisoblanadi.",
    ],
  },
  {
    icon: ShoppingBag,
    title: "3. Tezkor sotuv (POS) va Chek chiqarish",
    href: "/erp/sales/new",
    cta: "Yangi sotuv",
    steps: [
      "Har bir xodim doim o'z do'kon/omboridan sotuv qiladi (ombor avtomatik tanlanadi).",
      "Sotuvda tavsiya narx chiqadi, lekin xodim xaridor bilan kelishilgan sotuv narxini qatorda o'zi o'zgartira oladi.",
      "Naqd / Karta / Bank tugmasini 1 marta bosib yakunlang va ochilgan sahifada «Chek chiqarish» (80mm yoki A4) ni bosing.",
    ],
  },
  {
    icon: ArrowLeftRight,
    title: "4. O'zingizda yo'q mahsulotni boshqa do'kondan so'rash",
    href: "/erp/transfers",
    cta: "Ko'chirishlar",
    steps: [
      "Sotuv oynasida o'zingizda 0 ta bo'lgan mahsulot ostida qaysi do'konlarda qancha borligi ko'rinadi.",
      "O'sha do'kon tugmasini bosib 1 bosishda «So'rov yuborish» qiling.",
      "Narigi do'kon Tasdiqlab → Jo'natadi, siz Qabul qilasiz va mahsulot omboringizga tushadi.",
    ],
  },
  {
    icon: ShoppingCart,
    title: "5. Onlayn va Telegram buyurtmalarni bajarish",
    href: "/erp/orders",
    cta: "Buyurtmalar",
    steps: [
      "Sayt yoki Telegram Mini App dan buyurtma tushganda Buyurtmalar bo'limida qizil belgi chiqadi.",
      "Bosqichma-bosqich bitta tugma bilan o'tkazing: Tasdiqlash (rezerv) → Tayyorlash → Yetkazishga berish → Topshirish → To'lovni qabul qilish.",
      "Yakunlanganda sotuv, kassa va ombor qoldig'i avtomatik yangilanadi.",
    ],
  },
  {
    icon: ChartColumn,
    title: "6. Hisobotlar, Foyda va Eksport",
    href: "/erp/reports",
    cta: "Hisobotlar",
    steps: [
      "Hisobotlar va Foyda (P&L) sahifalarida istalgan davr va filialni tanlang.",
      "Har bir hisobotni 1 bosishda Excel (.xlsx), PDF yoki CSV formatda yuklab oling.",
      "Barcha o'zgarishlar Amallar tarixida (Audit) saqlanadi.",
    ],
  },
];

export default function HelpPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="ERP Qo'llanma"
        subtitle="Yangi xodimlar va do'kon egalari uchun tizimdan tez va xatosiz foydalanish bo'yicha qisqa yo'riqnoma"
        action={
          <span className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-4 py-2 text-xs font-extrabold text-accent-deep">
            <HelpCircle size={15} aria-hidden /> 5 daqiqada o&apos;rganing
          </span>
        }
      />

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {guides.map(({ icon: Icon, title, href, cta, steps }) => (
          <section key={title} className="glass flex flex-col rounded-panel p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                <Icon size={20} aria-hidden />
              </span>
              <h2 className="text-base font-extrabold leading-snug">{title}</h2>
            </div>
            <ol className="mt-4 flex-1 space-y-2.5 text-sm text-muted">
              {steps.map((text, idx) => (
                <li key={idx} className="flex gap-2">
                  <span className="font-extrabold text-accent tabular-nums">{idx + 1}.</span>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
            <Link
              href={href}
              className="mt-5 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-line bg-canvas px-4 text-xs font-extrabold text-ink transition-colors hover:border-brand hover:bg-brand hover:text-white"
            >
              {cta} <ArrowRight size={14} aria-hidden />
            </Link>
          </section>
        ))}
      </div>

      {/* Tezkor eslatmalar */}
      <section className="glass grid gap-4 rounded-panel p-5 sm:grid-cols-2 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-soft text-teal-deep">
            <FileSpreadsheet size={19} aria-hidden />
          </span>
          <div className="text-sm">
            <b className="block font-extrabold">Excel Import / Eksport</b>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Mahsulotlar va Kirim bo&apos;limlarida tayyor namuna (.xlsx) bor. Xato bo&apos;lsa tizim aniq qator raqamini ko&apos;rsatadi va bazani buzmaydi.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-soft text-sky-deep">
            <Printer size={19} aria-hidden />
          </span>
          <div className="text-sm">
            <b className="block font-extrabold">80mm Chek va A4 Nakladnoy</b>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Har bir yakunlangan sotuv sahifasida «Chek chiqarish» tugmasi bor — termoprinterda ham, oddiy A4 printerda ham toza chop etiladi.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
