"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Banknote, Receipt, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, DataState, PageHeader, Table } from "@/components/ui";
import { StatTile } from "@/components/ui/stat-tile";
import { useCan } from "@/features/auth/auth-provider";
import { expenseCategories } from "@/features/finance/money";
import { ExportButtons } from "@/features/reports/export-buttons";
import { PeriodFilter, usePeriod } from "@/features/reports/period";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { Profit } from "@/types/api";

export default function ProfitPage() {
  const period = usePeriod("month");
  const allowed = useCan("cost.view");
  const query = useQuery({
    queryKey: ["profit", period.from, period.to],
    queryFn: () => api<Profit>(`finance/profit/?date_from=${period.from}&date_to=${period.to}`),
    enabled: allowed && period.valid,
    placeholderData: keepPreviousData,
  });
  if (!allowed) return <Alert>Foydani ko&apos;rish uchun &quot;Tannarx va foydani ko&apos;rish&quot; ruxsati ham kerak.</Alert>;
  const total = query.data?.total;
  const signed = (value: string) => <span className={Number(value) < 0 ? "text-danger" : ""}>{formatMoney(value)}</span>;
  return (
    <>
      <PageHeader
        title="Foyda va Zarar (P&L)"
        subtitle="Tushum, tannarx, xarajatlar va sof foyda hisoboti"
        action={<ExportButtons code="profit" params={{ date_from: period.from, date_to: period.to }} />}
      />
      <div className="glass mb-5 rounded-panel p-4">
        <div className="filters grid gap-3 sm:grid-cols-3"><PeriodFilter period={period} /></div>
      </div>
      <DataState query={query}>
        {total && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <StatTile label="Sof foyda" value={formatMoney(Math.round(Number(total.net_profit)))} icon={TrendingUp} tone="brand" note={`${total.sales} ta yakunlangan sotuv`} />
              <StatTile label="Umumiy tushum" value={formatMoney(Math.round(Number(total.revenue)))} icon={Banknote} tone="teal" note="Qaytarishlar ayirilgan" />
              <StatTile label="Yalpi foyda" value={formatMoney(Math.round(Number(total.gross_profit)))} icon={Receipt} tone="sky" note={`Tannarx: ${formatMoney(total.cost)}`} />
            </div>

            <section className="glass rounded-panel p-6">
              <h2 className="mb-4 text-base font-extrabold">Batafsil hisob-kitob</h2>
              <dl className="max-w-2xl space-y-2.5 text-sm tabular-nums">
                <Row label={`Tushum (${total.sales} ta sotuv, qaytarishlar ayirilgan)`}>{signed(total.revenue)}</Row>
                <Row label="Sotilgan mahsulot tannarxi" minus>{formatMoney(total.cost)}</Row>
                <Row label="Yalpi foyda" strong>{signed(total.gross_profit)}</Row>
                {Object.entries(total.expenses_by_category).map(([category, amount]) => <Row key={category} label={expenseCategories[category]} minus>{formatMoney(amount)}</Row>)}
                {!Object.keys(total.expenses_by_category).length && <Row label="Xarajatlar" minus>{formatMoney(0)}</Row>}
                {Number(total.stock_result) !== 0 && <Row label="Ombordagi zarar va ortiqcha">{signed(total.stock_result)}</Row>}
                {Number(total.cash_result) !== 0 && <Row label="Kassa farqi">{signed(total.cash_result)}</Row>}
                <Row label="Sof foyda" strong>{signed(total.net_profit)}</Row>
              </dl>
            </section>
            {(query.data?.branches.length ?? 0) > 1 && (
              <Table head={["Filial", "Sof foyda", "Tushum", "Tannarx", "Yalpi foyda", "Xarajat", "Ombor", "Kassa farqi"]}>
                {query.data?.branches.map((row) => (
                  <tr key={row.branch} className="[&_td]:whitespace-nowrap">
                    <td className="font-bold">{row.branch_name}</td>
                    <td className="font-extrabold tabular-nums">{signed(row.net_profit)}</td>
                    {[row.revenue, row.cost, row.gross_profit, row.expenses, row.stock_result, row.cash_result].map((value, index) => <td key={index} className="tabular-nums">{signed(value)}</td>)}
                  </tr>
                ))}
              </Table>
            )}
          </div>
        )}
      </DataState>
    </>
  );
}

function Row({ label, minus, strong, children }: { label: string; minus?: boolean; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "border-t border-line pt-3 text-base font-extrabold" : ""}`}>
      <dt className={strong ? "" : "text-muted"}>{label}</dt>
      <dd className="whitespace-nowrap">{minus && "− "}{children}</dd>
    </div>
  );
}
