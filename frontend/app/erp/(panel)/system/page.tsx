"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ShieldAlert } from "lucide-react";

import { Badge, DataState, PageHeader } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { api } from "@/lib/api";

interface Check {
  code: string;
  label: string;
  ok: boolean;
  detail: string;
}

export default function SystemPage() {
  const { user } = useAuth();
  const query = useQuery({ queryKey: ["system"], queryFn: () => api<Check[]>("system/"), enabled: user?.role === "super_admin", refetchInterval: 60_000 });
  const checks = query.data ?? [];
  const allOk = checks.length > 0 && checks.every((item) => item.ok);
  const issues = checks.filter((item) => !item.ok).length;

  return (
    <>
      <PageHeader title="Tizim holati" subtitle="Ma'lumotlar bazasi, Redis, fon vazifalari, disk va zaxira nusxa monitoringi" />
      <DataState query={query}>
        <div className="max-w-3xl space-y-5">
          {checks.length > 0 && (
            <div className={`flex items-center gap-4 rounded-panel border p-5 ${allOk ? "border-success/25 bg-success-soft text-success" : "border-danger/25 bg-danger-soft text-danger"}`}>
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface/80">
                {allOk ? <CheckCircle2 size={24} aria-hidden /> : <ShieldAlert size={24} aria-hidden />}
              </span>
              <div>
                <b className="block text-base font-extrabold">{allOk ? "Barcha xizmatlar barqaror ishlamoqda" : `${issues} ta bo'limda e'tibor talab qilinadi`}</b>
                <span className="text-xs opacity-85">Holat har 60 soniyada avtomatik yangilanadi. Muammo chiqsa, Telegram orqali xabar beriladi.</span>
              </div>
            </div>
          )}
          <ul className="glass divide-y divide-line rounded-panel">
            {checks.map((check) => (
              <li key={check.code} className="flex items-center justify-between gap-4 px-5 py-4 text-sm">
                <div>
                  <p className="font-bold">{check.label}</p>
                  <p className="mt-0.5 text-xs text-muted">{check.detail}</p>
                </div>
                <Badge tone={check.ok ? "success" : "danger"} dot>{check.ok ? "Joyida" : "Muammo"}</Badge>
              </li>
            ))}
          </ul>
        </div>
      </DataState>
    </>
  );
}
