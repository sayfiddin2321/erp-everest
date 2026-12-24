"use client";

import { useState } from "react";

import { SelectField, TextField } from "@/components/ui";
import { today } from "@/lib/format";

export interface Period {
  from: string;
  to: string;
}

/** `day` dan `count` kun oldingi sana, "YYYY-MM-DD". */
export function daysBefore(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - count);
  return date.toISOString().slice(0, 10);
}

const monthStart = (day: string) => `${day.slice(0, 8)}01`;

const presets: Record<string, { label: string; of: (day: string) => [string, string] }> = {
  today: { label: "Bugun", of: (day) => [day, day] },
  yesterday: { label: "Kecha", of: (day) => [daysBefore(day, 1), daysBefore(day, 1)] },
  week: { label: "Oxirgi 7 kun", of: (day) => [daysBefore(day, 6), day] },
  days30: { label: "Oxirgi 30 kun", of: (day) => [daysBefore(day, 29), day] },
  month: { label: "Joriy oy", of: (day) => [monthStart(day), day] },
  last_month: {
    label: "O'tgan oy",
    of: (day) => {
      const end = daysBefore(monthStart(day), 1);
      return [monthStart(end), end];
    },
  },
  year: { label: "Joriy yil", of: (day) => [`${day.slice(0, 4)}-01-01`, day] },
};

export function usePeriod(initial: keyof typeof presets) {
  const [preset, setPreset] = useState<string>(initial);
  const [custom, setCustom] = useState<Period>({ from: "", to: "" });
  const [from, to] = preset === "custom" ? [custom.from, custom.to] : presets[preset].of(today());
  const choose = (next: string) => {
    if (next === "custom") setCustom({ from, to }); // maxsus davr hozirgisidan boshlanadi
    setPreset(next);
  };
  return { from, to, preset, choose, setCustom, valid: Boolean(from && to && from <= to) };
}

export function PeriodFilter({ period }: { period: ReturnType<typeof usePeriod> }) {
  const { from, to, preset, choose, setCustom } = period;
  return (
    <>
      <SelectField label="Davr" value={preset} onChange={(event) => choose(event.target.value)}>
        {Object.entries(presets).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
        <option value="custom">Maxsus davr</option>
      </SelectField>
      {preset === "custom" && (
        <>
          <TextField label="Sanadan" type="date" max={today()} value={from} onChange={(event) => setCustom({ from: event.target.value, to })} />
          <TextField label="Sanagacha" type="date" min={from} max={today()} value={to} onChange={(event) => setCustom({ from, to: event.target.value })} error={from && to && from > to ? "Boshlanish sanasidan oldin" : undefined} />
        </>
      )}
    </>
  );
}
