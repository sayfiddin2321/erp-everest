import { CheckCircle2, RotateCcw, Truck, Wallet } from "lucide-react";
import type { Metadata } from "next";

import { TextPage } from "@/features/store/parts";
import { getInfo } from "@/lib/store";

export const metadata: Metadata = { title: "Yetkazib berish va qaytarish", alternates: { canonical: "/yetkazish" } };

const stages = [
  { icon: CheckCircle2, step: "01", title: "Buyurtma berish", text: "Sayt yoki Telegram Mini App orqali mahsulotni tanlaysiz" },
  { icon: Truck, step: "02", title: "Yetkazish va o'rnatish", text: "Kelishilgan vaqtda ofisingiz yoki uyingizga olib boramiz" },
  { icon: Wallet, step: "03", title: "Qabul va to'lov", text: "Mebelni tekshirib qabul qilganingizdan so'ng to'laysiz" },
];

export default async function Page() {
  const { delivery, returns } = await getInfo();
  return (
    <TextPage title="Yetkazib berish va qaytarish">
      <ol className="grid gap-3.5 sm:grid-cols-3">
        {stages.map(({ icon: Icon, step, title, text }) => (
          <li key={step} className="rounded-card border border-line bg-canvas/65 p-4">
            <div className="flex items-center justify-between">
              <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent"><Icon size={18} aria-hidden /></span>
              <span className="text-xs font-extrabold text-muted tabular-nums">{step}</span>
            </div>
            <h3 className="mt-3 text-sm font-extrabold">{title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">{text}</p>
          </li>
        ))}
      </ol>

      <section className="rounded-card border border-line bg-canvas/50 p-5">
        <h2 className="mb-2 flex items-center gap-2 text-lg font-extrabold">
          <Truck size={19} aria-hidden className="text-accent" /> Yetkazib berish shartlari
        </h2>
        <p className="text-sm leading-relaxed whitespace-pre-line text-muted">
          {delivery || "Buyurtma bergach, operator qo'ng'iroq qiladi va yetkazib berish narxi hamda muddatini aytadi. Mahsulotni do'kondan o'zingiz ham olib ketishingiz mumkin."}
        </p>
      </section>

      <section className="rounded-card border border-line bg-canvas/50 p-5">
        <h2 className="mb-2 flex items-center gap-2 text-lg font-extrabold">
          <RotateCcw size={19} aria-hidden className="text-accent" /> Qaytarish va almashtirish
        </h2>
        <p className="text-sm leading-relaxed whitespace-pre-line text-muted">
          {returns || "Mahsulotni qaytarish shartlarini operator tushuntirib beradi. Murojaat qilganda buyurtma raqamingizni tayyorlab qo'ying."}
        </p>
      </section>
    </TextPage>
  );
}
