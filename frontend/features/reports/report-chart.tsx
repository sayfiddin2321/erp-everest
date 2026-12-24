import type { ReportTable } from "@/types/api";

import { RankedBars, RevenueChart } from "./chart";

/** Hisobotning o'z grafigi: sanali bo'lsa ustunlar, nomli bo'lsa saralangan ro'yxat. */
export function ReportChart({ data, limit = 10 }: { data: ReportTable; limit?: number }) {
  const [name, value] = data.chart;
  const label = data.columns.find((column) => column.key === name);
  const measure = data.columns.find((column) => column.key === value);
  if (!label || !measure || data.rows.length < 2) return null;
  if (label.kind === "date" || label.kind === "month") {
    const points = data.rows
      .map((row) => ({ date: String(row[name]), revenue: String(row[value] ?? 0), count: Number(row.count ?? 0) }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return <RevenueChart points={points} monthly={label.kind === "month"} />;
  }
  const rows = data.rows
    .map((row) => ({ name: String(row[name] || "Ko'rsatilmagan"), revenue: String(row[value] ?? 0) }))
    .filter((row) => Number(row.revenue) !== 0)
    .sort((a, b) => Number(b.revenue) - Number(a.revenue))
    .slice(0, limit);
  return rows.length > 1 ? <RankedBars rows={rows} money={measure.kind === "money"} color="bg-teal" /> : null;
}

/** "Jami" qatoridagi asosiy raqamlar. */
export function totals(data: ReportTable, limit: number) {
  const all = data.columns.filter((column) => ["money", "number"].includes(column.kind) && data.total[column.key] !== undefined && data.total[column.key] !== null);
  // Aylanma hisobotlarida davr oxiridagi qoldiq eng muhimi: u sig'masa ham tushib qolmaydi.
  const closing = all.slice(limit).find((column) => column.key === "closing");
  const shown = closing ? [...all.slice(0, limit - 1), closing] : all.slice(0, limit);
  return shown.map((column) => ({ key: column.key, label: column.label, money: column.kind === "money", value: Math.round(Number(data.total[column.key])) }));
}
