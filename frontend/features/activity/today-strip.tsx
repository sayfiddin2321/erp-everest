"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { formatMoney } from "@/lib/format";

import { useActivity } from "./use-activity";

/** Bosh paneldagi qisqa ko'rinish: bugun do'konlarda nima bo'lyapti. */
export function TodayStrip() {
  const { data } = useActivity();
  if (!data?.branches.length) return null;
  const high = Math.max(...data.branches.map((branch) => Number(branch.revenue)), 1);
  return (
    <section aria-labelledby="today" className="glass rounded-panel p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="size-2.5 rounded-full bg-success" />
          <h2 id="today" className="text-lg font-extrabold">Bugun filiallarda</h2>
        </div>
        <Link href="/erp/activity" className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line bg-canvas px-3.5 text-xs font-bold text-ink transition-colors hover:border-edge hover:text-accent">
          Kuzatuvni ochish <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data.branches.map((branch) => (
          <li key={branch.id} className="rounded-card border border-line/80 bg-canvas/55 p-4">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <b className="font-bold">{branch.name}</b>
              <span className="font-extrabold whitespace-nowrap tabular-nums">{formatMoney(branch.revenue)}</span>
            </div>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-subtle">
              <div className="h-full rounded-full bg-linear-to-r from-teal to-success transition-all" style={{ width: `${Math.max((Number(branch.revenue) / high) * 100, 0)}%` }} />
            </div>
            <p className="mt-2 text-xs font-medium text-muted">
              {branch.sales} ta sotuv • <span className="text-ink">{branch.online}/{branch.staff}</span> xodim onlayn
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
