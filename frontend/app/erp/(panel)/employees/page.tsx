"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Search } from "lucide-react";
import { useDeferredValue, useState } from "react";

import { Alert, Badge, Button, DataState, PageHeader, TextField } from "@/components/ui";
import { confirmThen } from "@/components/ui/confirm";
import { useAuth } from "@/features/auth/auth-provider";
import { EmployeeForm } from "@/features/employees/employee-form";
import { SectionReport } from "@/features/reports/section-report";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { Page, User } from "@/types/api";

export default function EmployeesPage() {
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<{ user?: User } | null>(null);
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const reset = useMutation({
    mutationFn: (id: number) => api(`users/${id}/reset-2fa/`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
  const term = useDeferredValue(search.trim());
  const query = useQuery({
    queryKey: ["users", term],
    queryFn: () => api<Page<User>>(`users/?page_size=200&search=${encodeURIComponent(term)}`),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Xodimlar va rollar"
        subtitle="Filiallarga biriktirish, ruxsatlar, chegirma limiti va 2FA boshqaruvi"
        action={
          <Button className="rounded-full px-5" onClick={() => setDialog({})}>
            <Plus size={18} /> Xodim qo&apos;shish
          </Button>
        }
      />
      <SectionReport code="staff-work" />
      <div className="glass mb-5 max-w-md rounded-panel p-4">
        <TextField label="Qidirish" type="search" leading={<Search size={16} />} placeholder="Ism, login yoki telefon" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {reset.error && <div className="mb-4"><Alert>{reset.error.message}</Alert></div>}
      <DataState query={query} empty={query.data?.count === 0 && "Xodim topilmadi."}>
        <ul className="glass divide-y divide-line rounded-panel">
          {query.data?.results.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-subtle/50">
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full text-sm font-extrabold ${user.role === "super_admin" ? "bg-brand text-white" : "bg-accent-soft text-accent"}`}>
                  {user.display_name.slice(0, 1).toUpperCase()}
                </span>
                <div className="grid min-w-0 flex-1 gap-x-6 gap-y-1 text-sm md:grid-cols-[1.4fr_1.2fr_1fr]">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-bold">
                      {user.display_name}
                      {user.role === "super_admin" && <Badge tone="accent" dot>Super Admin</Badge>}
                      {user.has_2fa && <Badge tone="success" dot>2FA faol</Badge>}
                      {!user.is_active && <Badge tone="danger" dot>Bloklangan</Badge>}
                    </p>
                    <p className="truncate text-xs text-muted">{[user.username, user.phone].filter(Boolean).join(" • ")}</p>
                  </div>
                  <p className="font-medium">
                    {user.role === "super_admin"
                      ? "Barcha filiallar"
                      : [...new Set(user.assignments.map((a) => a.branch_name))].join(", ") || "Filial biriktirilmagan"}
                  </p>
                  <p className="text-xs text-muted tabular-nums">
                    {user.last_login ? `Kirgan: ${formatDateTime(user.last_login)}` : "Hali kirmagan"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {user.has_2fa && user.id !== me?.id && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={reset.isPending}
                    onClick={() => confirmThen(`${user.display_name} telefonini yo'qotdimi? Ikki bosqichli kirish bekor qilinadi va barcha seanslari yopiladi.`, () => reset.mutate(user.id))}
                  >
                    2FA bekor qilish
                  </Button>
                )}
                <Button variant="ghost" icon className="rounded-full" aria-label={`${user.display_name}: tahrirlash`} onClick={() => setDialog({ user })}>
                  <Pencil size={17} />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </DataState>
      {dialog && <EmployeeForm user={dialog.user} onClose={() => setDialog(null)} />}
    </>
  );
}
