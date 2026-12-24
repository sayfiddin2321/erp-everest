import { ArrowRight, Award, Building2, ShieldCheck, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { TextPage } from "@/features/store/parts";
import { linkButton } from "@/features/store/styles";
import { company } from "@/lib/format";
import { getInfo } from "@/lib/store";

export const metadata: Metadata = { title: "Biz haqimizda", alternates: { canonical: "/haqimizda" } };

const values = [
  { icon: ShieldCheck, title: "Yuqori sifat", text: "Chidamli materiallar, ishonchli furnitura va uzoq muddatli xizmat" },
  { icon: Sparkles, title: "Zamonaviy dizayn", text: "Rahbar xonalari va ofislar uchun minimalistik va ergonomik yechimlar" },
  { icon: Building2, title: "Korporativ hamkorlik", text: "Katta ofis loyihalari, ulgurji buyurtmalar va tezkor yetkazib berish" },
  { icon: Award, title: "Ishonchli servis", text: "Professional maslahat, aniq o'lchov va o'rnatib berish xizmati" },
];

export default async function Page() {
  const { about } = await getInfo();
  return (
    <TextPage title="Biz haqimizda">
      <div>
        <span className="inline-flex rounded-full bg-accent-soft px-3 py-1 text-xs font-extrabold text-accent-deep">
          Sifat • Stil • Ishonch
        </span>
        <p className="mt-4 text-base leading-relaxed whitespace-pre-line text-ink">
          {about || `${company} Mebel — zamonaviy ofis mebellari, rahbar xonalari va qulay ish makonlari uchun premium yechimlar markazi.`}
        </p>
      </div>

      <ul className="grid gap-4 sm:grid-cols-2">
        {values.map(({ icon: Icon, title, text }) => (
          <li key={title} className="rounded-card border border-line bg-canvas/65 p-4">
            <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
              <Icon size={20} aria-hidden />
            </span>
            <h2 className="mt-3 text-base font-extrabold">{title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">{text}</p>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-3 border-t border-line pt-6">
        <Link href="/katalog" className={linkButton}>
          Katalogni ko&apos;rish <ArrowRight size={17} aria-hidden />
        </Link>
        <Link href="/aloqa" className="inline-flex min-h-12 items-center justify-center rounded-full border border-line bg-canvas px-6 text-sm font-bold text-ink transition-colors hover:border-edge hover:bg-subtle">
          Biz bilan bog&apos;lanish
        </Link>
      </div>
    </TextPage>
  );
}
