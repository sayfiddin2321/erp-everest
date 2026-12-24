import type { Metadata } from "next";

import { Crumbs, TextPage } from "@/features/store/parts";
import { company } from "@/lib/format";

export const metadata: Metadata = {
  title: "Foydalanish shartlari",
  description: `${company} Mebel onlayn do'konidan foydalanish va xarid qilish shartlari.`,
  alternates: { canonical: "/shartlar" },
};

export default function TermsPage() {
  return (
    <div className="space-y-4">
      <Crumbs items={[{ name: "Foydalanish shartlari", href: "/shartlar" }]} />
      <TextPage title="Foydalanish shartlari">
        <section className="space-y-2">
          <h2 className="text-lg font-extrabold">1. Umumiy qoidalar</h2>
          <p className="text-sm leading-relaxed text-muted">
            Ushbu sahifa {company} Mebel onlayn magazini va Telegram Mini ilovasi orqali mebel mahsulotlarini buyurtma qilish, to&apos;lash, yetkazib berish va qaytarish tartibini belgilaydi.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-lg font-extrabold">2. Narxlar va mavjudlik</h2>
          <p className="text-sm leading-relaxed text-muted">
            Barcha narxlar O&apos;zbekiston so&apos;mida ko&apos;rsatiladi. Ombordagi qoldiq va chegirmalar real vaqtda ERP tizimi bilan sinxronizatsiya qilinadi. Buyurtma operator tasdiqlaganidan so&apos;ng kuchga kiradi.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-lg font-extrabold">3. Yetkazib berish va qaytarish</h2>
          <p className="text-sm leading-relaxed text-muted">
            Mahsulotni qabul qilishda tashqi ko&apos;rinishi va butligini tekshirib olishingiz mumkin. Ishlab chiqarish nuqsoni aniqlangan taqdirda qonunchilik va kompaniya kafolat shartlari asosida almashtiriladi yoki qaytariladi.
          </p>
        </section>
      </TextPage>
    </div>
  );
}
