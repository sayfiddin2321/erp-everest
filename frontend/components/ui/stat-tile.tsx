import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

const tones = {
  brand: "bg-white/18 text-white",
  accent: "bg-accent-soft text-accent",
  teal: "bg-teal-soft text-teal-deep",
  gold: "bg-gold-soft text-gold-deep",
  sky: "bg-sky-soft text-sky-deep",
};

export type StatTone = keyof typeof tones;

/** Pul birligi kichikroq: katta summa ham bitta qatorga sig'adi. */
export function Amount({ value }: { value: string }) {
  const unit = " so'm";
  if (!value.endsWith(unit)) return value;
  return <>{value.slice(0, -unit.length)}<span className="text-[0.68em] font-semibold opacity-75">{unit}</span></>;
}

/** Bitta raqam. "brand" ohangi sahifadagi eng muhim ko'rsatkichga: bittadan ortiq ishlatilmaydi. */
export function StatTile({
  label,
  value,
  icon: Icon,
  tone = "accent",
  href,
  note,
  trend,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  tone?: StatTone;
  href?: string;
  note?: ReactNode;
  trend?: { value: string; positive?: boolean };
}) {
  const brand = tone === "brand";
  const content = (
    <>
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <p className={`text-xs font-semibold sm:text-sm ${brand ? "text-white/85" : "text-muted"}`}>{label}</p>
        <span className={`grid size-8 shrink-0 place-items-center rounded-xl sm:size-10 ${tones[tone]}`}><Icon size={18} aria-hidden /></span>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-2">
        <p className="font-display text-lg leading-tight font-extrabold whitespace-nowrap tabular-nums sm:text-[1.45rem]"><Amount value={value} /></p>
        {trend && (
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${brand ? "bg-white/18 text-white" : trend.positive !== false ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
            {trend.value}
          </span>
        )}
      </div>
      {note && <div className={`mt-1.5 text-xs font-medium ${brand ? "text-white/80" : "text-muted"}`}>{note}</div>}
    </>
  );
  const style = `block rounded-card p-4 sm:p-5 transition-all duration-200 ${brand ? "bg-linear-to-br from-brand to-brand-press text-white shadow-brand" : "glass hover:border-edge"}`;
  return href ? <Link href={href} className={`${style} hover:-translate-y-0.5 hover:shadow-lift`}>{content}</Link> : <div className={style}>{content}</div>;
}
