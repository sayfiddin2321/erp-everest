"use client";

import { type KeyboardEvent, type PointerEvent, useState } from "react";

import { formatMoney, formatNumber } from "@/lib/format";
import type { DashboardPoint } from "@/types/api";

const monthNames = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
const compact = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });

function short(value: number): string {
  const size = Math.abs(value);
  if (size >= 1e9) return `${compact.format(value / 1e9)} mlrd`;
  if (size >= 1e6) return `${compact.format(value / 1e6)} mln`;
  if (size >= 1e3) return `${compact.format(value / 1e3)} ming`;
  return compact.format(value);
}

function dateLabel(date: string, monthly: boolean): string {
  const [year, month, day] = date.split("-");
  const name = monthNames[Number(month) - 1];
  return monthly ? `${name} ${year}` : `${Number(day)}-${name}`;
}

/** Yaxlit qadam: 1, 2 yoki 5 ga karrali. */
function step(span: number): number {
  const rough = span / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 5].find((factor) => factor * power >= rough) ?? 10) * power;
}

/** Bitta ko'rsatkich, shuning uchun bitta rang va izohsiz. Kun yo'nalish tugmalari bilan ham tanlanadi. */
export function RevenueChart({ points, monthly }: { points: DashboardPoint[]; monthly: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const values = points.map((point) => Number(point.revenue));
  const high = Math.max(...values, 0);
  const low = Math.min(...values, 0);
  if (high === low) return <p className="py-10 text-center text-sm text-muted">Bu davrda savdo bo&apos;lmagan.</p>;
  const unit = step(high - low);
  const top = Math.ceil(high / unit) * unit;
  const bottom = Math.floor(low / unit) * unit;
  const ticks = Array.from({ length: Math.round((top - bottom) / unit) + 1 }, (_, index) => bottom + index * unit);
  const place = (value: number) => ((top - value) / (top - bottom)) * 100;
  const every = Math.ceil(points.length / 6);
  const chosen = active === null ? null : points[active];

  function move(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * points.length);
    setActive(Math.min(Math.max(index, 0), points.length - 1));
  }
  function press(event: KeyboardEvent) {
    const shift = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!shift) return;
    event.preventDefault();
    setActive((current) => Math.min(Math.max((current ?? (shift > 0 ? -1 : points.length)) + shift, 0), points.length - 1));
  }
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
      <div className="relative h-60 w-16 text-xs text-muted tabular-nums" aria-hidden>
        {ticks.map((tick) => <span key={tick} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${place(tick)}%` }}>{short(tick)}</span>)}
      </div>
      <div tabIndex={0} role="group" aria-label={`Tushum grafigi, ${points.length} ta ustun. Chapga va o'ngga tugmalari bilan ko'ring`} className="relative h-60 touch-pan-y" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setActive(null)} onKeyDown={press} onBlur={() => setActive(null)}>
        {ticks.map((tick) => <div key={tick} className={`absolute inset-x-0 border-t ${tick === 0 ? "border-edge" : "border-dashed border-line"}`} style={{ top: `${place(tick)}%` }} />)}
        <div className="absolute inset-0 flex">
          {values.map((value, index) => (
            <div key={points[index].date} className="relative flex-1">
              <div
                className={`absolute left-1/2 w-[calc(100%-3px)] max-w-6 -translate-x-1/2 bg-linear-to-t from-brand-press to-brand transition-opacity ${value < 0 ? "rounded-b-md" : "rounded-t-md"} ${active === null || active === index ? "opacity-100" : "opacity-35"}`}
                style={{ top: `${place(Math.max(value, 0))}%`, height: `${place(Math.min(value, 0)) - place(Math.max(value, 0))}%` }}
              />
            </div>
          ))}
        </div>
        {chosen && active !== null && (
          <div role="status" className="pointer-events-none absolute -top-2 z-10 rounded-control border border-white/10 bg-graphite px-3.5 py-2 text-xs whitespace-nowrap text-white shadow-lift dark:bg-raised" style={{ left: `${((active + 0.5) / points.length) * 100}%`, transform: `translateX(-${((active + 0.5) / points.length) * 100}%)` }}>
            <b className="block text-sm font-extrabold tabular-nums">{formatMoney(chosen.revenue)}</b>
            <span className="text-white/75">{dateLabel(chosen.date, monthly)}{chosen.count > 0 && ` • ${chosen.count} ta sotuv`}</span>
          </div>
        )}
      </div>
      <div className="relative col-start-2 mt-2.5 h-5 text-xs text-muted" aria-hidden>
        {points.map((point, index) => index % every === 0 && (
          <span key={point.date} className={`absolute whitespace-nowrap ${index % (every * 2) === 0 ? "" : "max-sm:hidden"} ${index === 0 ? "" : "-translate-x-1/2"}`} style={{ left: index === 0 ? 0 : `${((index + 0.5) / points.length) * 100}%` }}>{dateLabel(point.date, monthly)}</span>
        ))}
      </div>
    </div>
  );
}

/** Nomi, qiymati va uzunligi solishtiriladigan ro'yxat. */
export function RankedBars({ rows, color = "bg-brand", money = true }: { rows: { name: string; revenue: string }[]; color?: string; money?: boolean }) {
  const high = Math.max(...rows.map((row) => Number(row.revenue)), 0);
  return (
    <ul className="space-y-4 text-sm">
      {rows.map((row, index) => {
        const value = Number(row.revenue);
        return (
          <li key={`${row.name}-${index}`}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 truncate font-semibold">{row.name}</span>
              <span className={`font-extrabold whitespace-nowrap tabular-nums ${value < 0 ? "text-danger" : ""}`}>{money ? formatMoney(value) : formatNumber(value)}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-subtle">
              <div className={`h-full rounded-full ${color}`} style={{ width: high > 0 && value > 0 ? `max(${(value / high) * 100}%, 3px)` : 0 }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
