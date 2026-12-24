import { formatDate, formatMoney } from "@/lib/format";

/** Yetti kunlik tushum. Bugun to'q rangda, ustunga borilsa sanasi va summasi chiqadi. */
export function WeekBars({ days, values }: { days: string[]; values: string[] }) {
  const numbers = values.map(Number);
  const high = Math.max(...numbers, 1);
  return (
    <ul aria-label="Oxirgi 7 kunlik tushum" className="flex h-14 items-end gap-1">
      {numbers.map((value, index) => (
        <li key={days[index]} title={`${formatDate(days[index])}: ${formatMoney(value)}`} className="group flex h-full flex-1 items-end">
          <span className="sr-only">{formatDate(days[index])}: {formatMoney(value)}</span>
          <span aria-hidden className={`w-full rounded-t ${index === numbers.length - 1 ? "bg-brand" : "bg-accent/30 group-hover:bg-accent/60"}`} style={{ height: `${Math.max((value / high) * 100, 4)}%` }} />
        </li>
      ))}
    </ul>
  );
}
