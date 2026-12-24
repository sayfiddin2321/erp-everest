"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Banknote, Receipt, ShoppingBag, TrendingUp } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { DataState, SelectField } from "@/components/ui";
import { StatTile } from "@/components/ui/stat-tile";
import { api, query as toQuery } from "@/lib/api";
import { formatMoney, formatNumber } from "@/lib/format";
import type { DashboardReport } from "@/types/api";

import { RankedBars, RevenueChart } from "./chart";
import { PeriodFilter, usePeriod } from "./period";
import { useReportIndex } from "./use-reports";

function Figure({ label, now, before, money, icon, tone }: { label: string; now: string | number; before: string | number; money?: boolean; icon: typeof Banknote; tone: "brand" | "teal" | "gold" | "sky" }) {
  const [current, previous] = [Number(now), Number(before)];
  const change = previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
  const text = change === null ? (current === previous ? "O'zgarmadi" : "Solishtirishga asos yo'q") : change === 0 ? "O'zgarmadi" : `${change > 0 ? "+" : "−"}${formatNumber(Math.abs(change))}%`;
  const Arrow = change && change < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <StatTile
      label={label}
      value={money ? formatMoney(Math.round(current)) : formatNumber(current)}
      icon={icon}
      tone={tone}
      note={
        <span className={`inline-flex items-center gap-1 font-semibold ${tone === "brand" ? "text-white/90" : change ? (change > 0 ? "text-success" : "text-danger") : "text-muted"}`}>
          {Boolean(change) && <Arrow size={15} aria-hidden />}
          {text}
        </span>
      }
    />
  );
}

function Panel({ title, report, children }: { title: string; report: string; children: ReactNode }) {
  return (
    <section className="glass rounded-panel p-5 sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="text-base font-extrabold sm:text-lg">{title}</h2>
        <Link href={`/erp/reports?report=${report}`} aria-label={`${title}, jadval`} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line bg-canvas px-3.5 text-xs font-bold text-ink transition-colors hover:border-edge hover:text-accent">
          Hisobot <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      {children}
    </section>
  );
}

export function Overview() {
  const period = usePeriod("days30");
  const [branch, setBranch] = useState("");
  const branches = useReportIndex().data?.branches ?? [];
  const params = toQuery({ date_from: period.from, date_to: period.to, branch });
  const query = useQuery({
    queryKey: ["reports", "dashboard", params],
    queryFn: () => api<DashboardReport>(`reports/dashboard/?${params}`),
    enabled: period.valid,
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  const sold = data?.sources.filter((row) => Number(row.revenue) !== 0) ?? [];
  return (
    <section aria-label="Savdo tahlili" className="space-y-5">
      <div className="glass rounded-panel p-4 sm:p-5">
        <div className="filters grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <PeriodFilter period={period} />
          {branches.length > 1 && (
            <SelectField label="Filial" value={branch} onChange={(event) => setBranch(event.target.value)}>
              <option value="">Barcha filiallar</option>
              {branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </SelectField>
          )}
        </div>
      </div>

      {period.valid && (
        <DataState query={query}>
          {data && (
            <div className={`space-y-5 transition-opacity ${query.isPlaceholderData ? "opacity-60" : ""}`}>
              <div className={`grid gap-4 sm:grid-cols-2 ${data.current.net_profit === undefined ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>
                <Figure label="Umumiy tushum" icon={Banknote} tone="brand" money now={data.current.revenue} before={data.previous.revenue} />
                {data.current.net_profit !== undefined && <Figure label="Sof foyda" icon={TrendingUp} tone="teal" money now={data.current.net_profit} before={data.previous.net_profit ?? 0} />}
                <Figure label="Sotuvlar soni" icon={ShoppingBag} tone="gold" now={data.current.count} before={data.previous.count} />
                <Figure label="O'rtacha chek" icon={Receipt} tone="sky" money now={data.current.average} before={data.previous.average} />
              </div>
              <p className="text-xs font-medium text-muted">O&apos;zgarish foizlari oldingi {data.days === 1 ? "kunga" : `${data.days} kunga`} nisbatan hisoblangan.</p>
              <Panel title={data.monthly ? "Oylar bo'yicha tushum dinamikasi" : "Kunlik tushum dinamikasi"} report="sales">
                <RevenueChart points={data.series} monthly={data.monthly} />
              </Panel>
              {sold.length > 0 && (
                <div className="grid items-start gap-5 xl:grid-cols-2">
                  {data.products.length > 0 && (
                    <Panel title="Eng ko'p sotilgan mahsulotlar" report="products">
                      <RankedBars rows={data.products} />
                    </Panel>
                  )}
                  <div className="space-y-5">
                    {data.branches.length > 1 && (
                      <Panel title="Filiallar statistikasi" report="branches">
                        <RankedBars rows={data.branches} color="bg-teal" />
                      </Panel>
                    )}
                    <Panel title="Savdo kanallari (Do'kon • Sayt • Telegram)" report="online">
                      <RankedBars rows={data.sources} color="bg-sky" />
                    </Panel>
                  </div>
                </div>
              )}
            </div>
          )}
        </DataState>
      )}
    </section>
  );
}
