import { ArrowRight, ChevronDown, HelpCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Crumbs, TextPage } from "@/features/store/parts";
import { linkButton } from "@/features/store/styles";

export const metadata: Metadata = {
  title: "Ko'p so'raladigan savollar (FAQ)",
  description: "Everest Mebel: buyurtma berish, yetkazib berish, to'lov, kafolat va korporativ B2B xaridlar bo'yicha javoblar.",
  alternates: { canonical: "/faq" },
};

const faqs = [
  {
    q: "Buyurtma berish uchun ro'yxatdan o'tish shartmi?",
    a: "Yo'q, ro'yxatdan o'tish shart emas. Mahsulotni savatchaga qo'shib, ismingiz va telefon raqamingizni qoldirsangiz kifoya — operatorimiz tez orada bog'lanib buyurtmani tasdiqlaydi.",
  },
  {
    q: "To'lovni qanday amalga oshirish mumkin?",
    a: "Mahsulotni qabul qilib tekshirganingizdan so'ng naqd pul, plastik karta (terminal) yoki yuridik shaxslar uchun hisob-raqam orqali pul o'tkazish yo'li bilan to'lashingiz mumkin.",
  },
  {
    q: "Yetkazib berish va o'rnatish qancha vaqt oladi?",
    a: "Omborda mavjud mahsulotlar Toshkent shahri bo'ylab odatda 24–48 soat ichida yetkazib o'rnatiladi. Viloyatlarga yetkazib berish muddati va narxi operator tomonidan buyurtma tasdiqlanganda ma'lum qilinadi.",
  },
  {
    q: "Mebellarga kafolat beriladimi?",
    a: "Ha, barcha ofis stollari, kreslolar va shkaflarimizga rasmiy sifat kafolati taqdim etiladi. Kafolat shartlari va muddati mahsulot turiga qarab buyurtma hujjatida ko'rsatiladi.",
  },
  {
    q: "Korporativ mijozlar (B2B) va ulgurji buyurtmalar uchun shartnoma bormi?",
    a: "Albatta. Banklar, ofislar va tashkilotlar uchun to'liq hujjatlar to'plami (shartnoma, hisob-faktura), individual chegirmalar va ofisni to'liq jihozlash xizmatini taqdim etamiz.",
  },
  {
    q: "Buyurtma holatini qayerdan kuzatishim mumkin?",
    a: "Buyurtma bergach sizga maxsus raqam beriladi. Saytdagi 'Buyurtma holati' sahifasida yoki Telegram Mini App ichidagi 'Buyurtmalarim' bo'limida holatni real vaqtda ko'rishingiz mumkin.",
  },
];

export default function FaqPage() {
  return (
    <div className="space-y-4">
      <Crumbs items={[{ name: "FAQ", href: "/faq" }]} />
      <TextPage title="Ko'p so'raladigan savollar">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
            <HelpCircle size={20} aria-hidden />
          </span>
          <p className="text-sm text-muted">Mijozlarimiz eng ko&apos;p beradigan savollarga qisqa va aniq javoblar.</p>
        </div>

        <div className="space-y-3">
          {faqs.map(({ q, a }, index) => (
            <details key={q} open={index === 0} className="group rounded-card border border-line bg-canvas/60 px-5 py-4 transition-colors open:border-edge open:bg-surface">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-extrabold text-ink sm:text-base">
                <span>{q}</span>
                <ChevronDown size={18} aria-hidden className="shrink-0 text-muted transition-transform group-open:rotate-180 group-open:text-accent" />
              </summary>
              <p className="mt-3 border-t border-line/70 pt-3 text-sm leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-canvas/65 p-5">
          <div>
            <b className="block text-sm font-extrabold">Savolingizga javob topmadingizmi?</b>
            <span className="text-xs text-muted">Mutaxassislarimiz sizga bepul maslahat berishga tayyor.</span>
          </div>
          <Link href="/aloqa" className={linkButton}>
            Bog&apos;lanish <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      </TextPage>
    </div>
  );
}
