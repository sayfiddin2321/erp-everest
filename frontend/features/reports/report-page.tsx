"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Boxes, ShoppingBag, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { DataState, PageHeader, SelectField, Table } from "@/components/ui";
import { api, query as toQuery } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import type { ReportColumn, ReportTable } from "@/types/api";

import { ExportButtons } from "./export-buttons";
import { PeriodFilter, usePeriod } from "./period";
import { ReportChart, totals } from "./report-chart";
import { useReportIndex } from "./use-reports";

const sections = [
  { code: "sales", label: "Savdo", icon: ShoppingBag, tone: "bg-accent-soft text-accent" },
  { code: "people", label: "Do'kon va xodimlar", icon: Users, tone: "bg-teal-soft text-teal-deep" },
  { code: "stock", label: "Ombor", icon: Boxes, tone: "bg-sky-soft text-sky" },
  { code: "money", label: "Moliya", icon: Wallet, tone: "bg-gold-soft text-gold" },
] as const;

type Value = string | number | null;
const numeric = (column: ReportColumn) => ["number", "money", "percent"].includes(column.kind);

function show(value: Value, kind: ReportColumn["kind"]): string {
  if (value === null || value === "") return "";
  if (kind === "money" || kind === "number") return formatNumber(Number(value));
  if (kind === "percent") return `${formatNumber(Number(value))}%`;
  if (kind === "date") return formatDate(String(value));
  if (kind === "month") return formatDate(String(value)).slice(3);
  if (kind === "datetime") return formatDateTime(String(value));
  return String(value);
}

function Cell({ value, column }: { value: Value; column: ReportColumn }) {
  const negative = numeric(column) && Number(value) < 0;
  return <td className={`${numeric(column) ? "text-right tabular-nums" : ""} ${column.kind === "text" ? "min-w-28" : "whitespace-nowrap"} ${negative ? "text-danger" : ""}`}>{show(value, column.kind)}</td>;
}

export function ReportPage() {
  const index = useReportIndex();
  const router = useRouter();
  const search = useSearchParams();
  const period = usePeriod("month");
  const [branch, setBranch] = useState("");
  const reports = index.data?.reports ?? [];
  const report = reports.find((item) => item.code === search.get("report")) ?? reports[0];
  const params = { date_from: period.from, date_to: period.to, branch };
  const query = useQuery({
    queryKey: ["reports", report?.code, params],
    queryFn: () => api<ReportTable>(`reports/${report.code}/?${toQuery(params)}`),
    enabled: Boolean(report) && period.valid,
    placeholderData: (previous, last) => (last?.queryKey[1] === report?.code ? keepPreviousData(previous) : undefined),
  });
  const data = query.data;
  return (
    <DataState query={index}>
      <PageHeader
        title="Hisobotlar"
        subtitle="Excel va PDF eksport imkoniyatiga ega tahliliy hisobotlar"
        action={report && <ExportButtons code={report.code} params={params} />}
      />
      <nav aria-label="Hisobot turlari" className="mb-6 hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
        {sections.map(({ code, label, icon: Icon, tone }) => {
          const items = reports.filter((item) => item.group === code);
          return items.length > 0 && (
            <div key={code} className="glass rounded-panel p-4">
              <p className="mb-2.5 flex items-center gap-2.5 font-display text-sm font-extrabold">
                <span className={`grid size-8 place-items-center rounded-xl ${tone}`}><Icon size={16} aria-hidden /></span>
                {label}
              </p>
              <ul className="space-y-0.5">
                {items.map((item) => (
                  <li key={item.code}>
                    <Link
                      href={`/erp/reports?report=${item.code}`}
                      replace
                      scroll={false}
                      aria-current={item.code === report?.code ? "page" : undefined}
                      className="flex min-h-9 items-center rounded-control px-3 text-sm font-semibold transition-colors hover:bg-subtle aria-[current=page]:bg-brand aria-[current=page]:text-white aria-[current=page]:shadow-xs"
                    >
                      {item.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
      <h2 className="mb-3 text-xl font-extrabold max-md:hidden">{report?.title}</h2>
      <div className="glass mb-5 rounded-panel p-4">
        <div className="filters grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="md:hidden">
            <SelectField label="Hisobot" value={report?.code ?? ""} onChange={(event) => router.replace(`/erp/reports?report=${event.target.value}`, { scroll: false })}>
              {reports.map((item) => <option key={item.code} value={item.code}>{item.title}</option>)}
            </SelectField>
          </div>
          {report?.dated && <PeriodFilter period={period} />}
          {(index.data?.branches.length ?? 0) > 1 && report?.code !== "supplier-debts" && (
            <SelectField label="Filial" value={branch} onChange={(event) => setBranch(event.target.value)}>
              <option value="">Barcha filiallar</option>
              {index.data?.branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </SelectField>
          )}
        </div>
      </div>
      {!report?.dated && <p className="mb-4 text-xs font-medium text-muted">Bu hisobot hozirgi holatni ko&apos;rsatadi.</p>}
      {period.valid && (
        <DataState query={query} empty={data?.count === 0 && "Bu davrda ma'lumot yo'q."}>
          {data && (
            <div className={query.isPlaceholderData ? "opacity-60" : ""}>
              {totals(data, 4).length > 0 && (
                <dl className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {totals(data, 4).map((figure) => (
                    <div key={figure.key} className="glass rounded-card px-5 py-4">
                      <dt className="text-xs font-bold tracking-wide text-muted uppercase">{figure.label}</dt>
                      <dd className={`mt-1.5 font-display text-xl font-extrabold tabular-nums ${figure.value < 0 ? "text-danger" : ""}`}>
                        {figure.money ? formatMoney(figure.value) : formatNumber(figure.value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {data.chart.length > 0 && data.rows.length > 1 && (
                <section aria-label="Grafik" className="glass mb-5 rounded-panel p-5 sm:p-6">
                  <ReportChart data={data} />
                </section>
              )}
              <Table head={data.columns.map((column) => <span key={column.key} className={numeric(column) ? "block text-right" : ""}>{column.label}{column.kind === "money" && ", so'm"}</span>)}>
                {data.rows.map((row, index) => (
                  <tr key={index}>{data.columns.map((column) => <Cell key={column.key} value={row[column.key]} column={column} />)}</tr>
                ))}
                {Object.keys(data.total).length > 0 && (
                  <tr className="border-t-2 border-edge bg-canvas/50 font-extrabold">
                    {data.columns.map((column, index) => (index === 0 ? <td key={column.key}>Jami</td> : <Cell key={column.key} value={data.total[column.key] ?? null} column={column} />))}
                  </tr>
                )}
              </Table>
              {data.count > data.rows.length && <p className="mt-3 text-xs text-muted">{formatNumber(data.count)} qatordan birinchi {data.rows.length} tasi ko&apos;rsatilgan. &quot;Jami&quot; hammasini hisoblaydi, to&apos;liq ro&apos;yxat eksport faylida.</p>}
              {data.note && <p className="mt-3 text-xs text-muted">{data.note}</p>}
            </div>
          )}
        </DataState>
      )}
    </DataState>
  );
}
