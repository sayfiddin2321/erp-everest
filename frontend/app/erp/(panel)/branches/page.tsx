"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, Pencil, Plus, Warehouse as WarehouseIcon } from "lucide-react";
import { useState } from "react";

import { Badge, Button, DataState, PageHeader } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { BranchForm, WarehouseForm } from "@/features/branches/forms";
import { SectionReport } from "@/features/reports/section-report";
import { api } from "@/lib/api";
import type { Branch, Page, Warehouse } from "@/types/api";

type Dialog = { type: "branch"; branch?: Branch } | { type: "warehouse"; branch: Branch; warehouse?: Warehouse };

export default function BranchesPage() {
  const isAdmin = useAuth().user?.role === "super_admin";
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const query = useQuery({
    queryKey: ["branches"],
    queryFn: () => api<Page<Branch>>("branches/?page_size=200"),
  });
  const close = () => setDialog(null);

  return (
    <>
      <PageHeader
        title="Filiallar va omborlar"
        subtitle="Do'konlar, markaziy omborlar va mas'ul rahbarlar boshqaruvi"
        action={
          isAdmin && (
            <Button className="rounded-full px-5" onClick={() => setDialog({ type: "branch" })}>
              <Plus size={18} /> Filial qo&apos;shish
            </Button>
          )
        }
      />
      <SectionReport code="branches" />
      <DataState
        query={query}
        empty={query.data?.count === 0 && (isAdmin ? "Hali filial yo'q. Birinchisini qo'shing." : "Sizga filial biriktirilmagan.")}
      >
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {query.data?.results.map((branch) => (
            <article key={branch.id} className="glass rounded-panel p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                    <Building2 size={21} aria-hidden />
                  </span>
                  <div>
                    <h2 className="text-lg font-extrabold">{branch.name}</h2>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Badge tone={branch.kind === "central" ? "sky" : "accent"} dot>{branch.kind === "central" ? "Markaziy" : "Do'kon"}</Badge>
                      {!branch.is_active && <Badge tone="danger" dot>Nofaol</Badge>}
                    </div>
                  </div>
                </div>
                {isAdmin && (
                  <Button variant="ghost" icon className="rounded-full" aria-label={`${branch.name}: tahrirlash`} onClick={() => setDialog({ type: "branch", branch })}>
                    <Pencil size={17} />
                  </Button>
                )}
              </div>
              <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 rounded-card border border-line/80 bg-canvas/60 p-4 text-sm">
                <dt className="text-muted">Manzil</dt>
                <dd className="font-semibold">{branch.address || "Kiritilmagan"}</dd>
                <dt className="text-muted">Telefon</dt>
                <dd className="font-semibold tabular-nums">{branch.phone || "Kiritilmagan"}</dd>
                <dt className="text-muted">Mas&apos;ul</dt>
                <dd className="font-semibold">{branch.manager_name ?? "Tanlanmagan"}</dd>
              </dl>
              <div className="mt-5 border-t border-line pt-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-xs font-extrabold tracking-wider text-muted uppercase">
                    <WarehouseIcon size={14} aria-hidden /> Omborlar ({branch.warehouses.length})
                  </h3>
                  {isAdmin && (
                    <Button variant="secondary" size="sm" className="rounded-full" onClick={() => setDialog({ type: "warehouse", branch })}>
                      <Plus size={14} /> Ombor qo&apos;shish
                    </Button>
                  )}
                </div>
                <ul className="divide-y divide-line/70">
                  {branch.warehouses.map((warehouse) => (
                    <li key={warehouse.id} className="flex min-h-11 items-center justify-between gap-2 text-sm">
                      <span className="flex flex-wrap items-center gap-2 font-semibold">
                        {warehouse.name}
                        {!warehouse.is_active && <Badge tone="danger" dot>Nofaol</Badge>}
                      </span>
                      {isAdmin && (
                        <Button variant="ghost" icon className="size-9 rounded-full" aria-label={`${warehouse.name}: tahrirlash`} onClick={() => setDialog({ type: "warehouse", branch, warehouse })}>
                          <Pencil size={15} />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </DataState>
      {dialog?.type === "branch" && <BranchForm branch={dialog.branch} onClose={close} />}
      {dialog?.type === "warehouse" && <WarehouseForm branch={dialog.branch} warehouse={dialog.warehouse} onClose={close} />}
    </>
  );
}
