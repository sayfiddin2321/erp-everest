"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ChartColumn, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useCan } from "@/features/auth/auth-provider";
import { api, query as toQuery } from "@/lib/api";
import { formatMoney, formatNumber, today } from "@/lib/format";
import type { ReportTable } from "@/types/api";

import { daysBefore } from "./period";
import { ReportChart, totals } from "./report-chart";
import { useReportIndex } from "./use-reports";

/** Bo'lim tepasidagi qisqa hisobot: oxirgi 30 kun jami, ochilsa grafigi. Hisobot ruxsati bo'lmasa ko'rinmaydi. */
export function SectionReport({ code }: { code: string }) {
  return useCan("report.view") ? <Strip code={code} /> : null;
}

function Strip({ code }: { code: string }) {
  const [open, setOpen] = useState(false);
  const report = useReportIndex().data?.reports.find((item) => item.code === code);
  const params = { date_from: daysBefore(today(), 29), date_to: today() };
  const { data } = useQuery({
    queryKey: ["reports", code, "section", params],
    queryFn: () => api<ReportTable>(`reports/${code}/?${toQuery(params)}`),
    enabled: Boolean(report),
    staleTime: 60_000,
  });
  if (!report || !data) return null;
  const figures = totals(data, 4);
  const hasChart = data.chart.length > 0 && data.rows.length > 1;
  return (
    <section aria-label={`Hisobot: ${report.title}`} className="glass mb-5 overflow-hidden rounded-panel">
      <div className="border-l-4 border-brand p-4 sm:p-5">
        {/* Top bar: period + actions cleanly aligned on mobile & desktop */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl bg-accent-soft text-accent">
              <ChartColumn size={16} aria-hidden />
            </span>
            <div className="leading-tight">
              <span className="block text-[0.6875rem] font-bold tracking-wider text-muted uppercase">Qisqa hisobot</span>
              <b className="text-xs font-extrabold sm:text-sm">{report.dated ? "Oxirgi 30 kun" : "Hozirgi holat"}</b>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold">
            {hasChart && (
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="inline-flex min-h-8 items-center gap-1 rounded-full border border-line bg-canvas px-3 text-ink transition-colors hover:border-edge hover:text-accent"
              >
                Grafik <ChevronDown size={14} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
              </button>
            )}
            <Link
              href={`/erp/reports?report=${code}`}
              className="inline-flex min-h-8 items-center gap-1 rounded-full bg-accent-soft px-3 text-accent-deep transition-opacity hover:opacity-85"
            >
              Hisobot <ArrowRight size={14} aria-hidden />
            </Link>
          </div>
        </div>

        {/* Metrics grid: 2 columns on mobile, auto row on desktop */}
        <dl className="mt-3.5 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:gap-x-8 sm:gap-y-3">
          {figures.map((figure) => (
            <div key={figure.key} className="min-w-0">
              <dt className="truncate text-xs text-muted">{figure.label}</dt>
              <dd className={`mt-0.5 text-sm font-extrabold whitespace-nowrap tabular-nums sm:text-base ${figure.value < 0 ? "text-danger" : ""}`}>
                {figure.money ? formatMoney(figure.value) : formatNumber(figure.value)}
              </dd>
            </div>
          ))}
          {figures.length === 0 && (
            <div>
              <dt className="text-xs text-muted">Yozuvlar</dt>
              <dd className="mt-0.5 text-sm font-extrabold tabular-nums sm:text-base">{formatNumber(data.count)}</dd>
            </div>
          )}
        </dl>
      </div>
      {open && hasChart && <div className="border-t border-line p-4 sm:p-5"><ReportChart data={data} limit={6} /></div>}
    </section>
  );
}
