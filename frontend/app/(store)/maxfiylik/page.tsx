import type { Metadata } from "next";

import { Crumbs, TextPage } from "@/features/store/parts";
import { company } from "@/lib/format";

export const metadata: Metadata = {
  title: "Maxfiylik siyosati",
  description: `${company} Mebel mijozlari ma'lumotlarini himoya qilish va qayta ishlash siyosati.`,
  alternates: { canonical: "/maxfiylik" },
};

export default function PrivacyPage() {
  return (
    <div className="space-y-4">
      <Crumbs items={[{ name: "Maxfiylik siyosati", href: "/maxfiylik" }]} />
      <TextPage title="Maxfiylik siyosati">
        <section className="space-y-2">
          <h2 className="text-lg font-extrabold">1. Qaysi ma&apos;lumotlar yig&apos;iladi</h2>
          <p className="text-sm leading-relaxed text-muted">
            {company} Mebel onlayn do&apos;koni va Telegram Mini ilovasida buyurtma rasmiylashtirishda faqat yetkazib berish va aloqa uchun zarur ma&apos;lumotlar (ism, telefon raqami, yetkazib berish manzili va buyurtma izohi) qabul qilinadi.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-lg font-extrabold">2. Ma&apos;lumotlardan foydalanish maqsadi</h2>
          <p className="text-sm leading-relaxed text-muted">
            Kiritilgan ma&apos;lumotlar faqat buyurtmani tasdiqlash, yetkazib berishni tashkil etish, kafolat xizmati ko&apos;rsatish va buyurtma holati haqida xabardor qilish uchun ishlatiladi.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-lg font-extrabold">3. Ma&apos;lumotlarni himoya qilish</h2>
          <p className="text-sm leading-relaxed text-muted">
            Mijozlarning shaxsiy ma&apos;lumotlari uchinchi shaxslarga berilmaydi va himoyalangan serverlarda saqlanadi. Brauzerdagi savatcha va sevimlilar faqat sizning qurilmangizda turadi.
          </p>
        </section>
      </TextPage>
    </div>
  );
}
