"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";

import { Alert, Button, Checkbox, DataState, Modal, SelectField, TextField } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { Assignment, Branch, Page, PermissionOption, Role, User } from "@/types/api";

interface Props {
  user?: User;
  onClose: () => void;
}

export function EmployeeForm({ user, onClose }: Props) {
  const options = useQuery({
    queryKey: ["employee-form-options"],
    queryFn: async () => {
      const [branches, permissions] = await Promise.all([
        api<Page<Branch>>("branches/?page_size=200"),
        api<PermissionOption[]>("permissions/"),
      ]);
      return { branches: branches.results, permissions };
    },
  });
  return (
    <Modal title={user ? "Xodimni tahrirlash" : "Yangi xodim"} onClose={onClose}>
      <DataState query={options}>
        {options.data && <Fields user={user} onClose={onClose} {...options.data} />}
      </DataState>
    </Modal>
  );
}

function toggle<T>(list: T[], item: T, on: boolean): T[] {
  return on ? [...list, item] : list.filter((other) => other !== item);
}

const ROLE_PRESETS: { id: string; label: string; hint: string; codes: string[] }[] = [
  {
    id: "seller",
    label: "Sotuvchi / Kassir",
    hint: "Sotuv, chek, qoldiq va boshqa do'kondan so'rash",
    codes: ["product.view", "stock.view", "stock.view_all", "transfer.request", "sale.create", "sale.discount", "order.view", "order.manage"],
  },
  {
    id: "manager",
    label: "Do'kon menejeri",
    hint: "Sotuv, kirim/chiqim, ko'chirishni tasdiqlash, kassa",
    codes: [
      "product.view", "stock.view", "stock.view_all", "stock.receive", "stock.writeoff", "stock.count",
      "transfer.request", "transfer.approve", "sale.create", "sale.discount", "sale.credit", "sale.refund",
      "expense.create", "cash.manage", "order.view", "order.manage", "report.view",
    ],
  },
  {
    id: "warehouse",
    label: "Omborchi",
    hint: "Kirim, chiqim, inventarizatsiya va ko'chirishlar",
    codes: ["product.view", "stock.view", "stock.view_all", "stock.receive", "stock.writeoff", "stock.count", "transfer.request", "transfer.approve"],
  },
  {
    id: "accountant",
    label: "Buxgalter",
    hint: "Tannarx, kassa, xarajat, hisobot va kuzatuv",
    codes: ["product.view", "cost.view", "stock.view", "stock.view_all", "cash.manage", "expense.create", "supplier.pay", "report.view", "activity.view_all"],
  },
];

function Fields({ user, onClose, branches, permissions }: Props & { branches: Branch[]; permissions: PermissionOption[] }) {
  const queryClient = useQueryClient();
  const [role, setRole] = useState<Role>(user?.role ?? "employee");
  const [granted, setGranted] = useState(
    () => user?.granted_permissions ?? permissions.filter((p) => p.is_default).map((p) => p.code),
  );
  const [places, setPlaces] = useState<Assignment[]>(user?.assignments ?? []);
  const save = useMutation({
    mutationFn: (body: object) =>
      api<User>(user ? `users/${user.id}/` : "users/", { method: user ? "PATCH" : "POST", body }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onClose();
    },
  });
  const error = save.error instanceof ApiError ? save.error : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    save.mutate({
      full_name: form.get("full_name"),
      username: form.get("username"),
      phone: form.get("phone"),
      role,
      is_active: form.has("is_active"),
      granted_permissions: granted,
      ...(form.has("discount_limit") && { discount_limit: form.get("discount_limit") || 0 }),
      assignments: places.map(({ branch, warehouse }) => ({ branch, warehouse })),
      ...(password && { password }),
    });
  }

  const placesOf = (branch: number) => places.filter((place) => place.branch === branch);

  return (
    <form method="post" onSubmit={submit} className="space-y-5">
      {save.error && <Alert>{save.error.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="F.I.Sh." name="full_name" required maxLength={150} defaultValue={user?.full_name} error={error?.field("full_name")} />
        <TextField label="Telefon" name="phone" type="tel" maxLength={20} defaultValue={user?.phone} error={error?.field("phone")} />
        <TextField label="Login" name="username" required maxLength={50} autoComplete="off" autoCapitalize="none" defaultValue={user?.username} error={error?.field("username")} />
        <TextField
          label={user ? "Yangi parol" : "Parol"}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required={!user}
          hint={user ? "O'zgartirmasangiz bo'sh qoldiring" : "Kamida 8 belgi"}
          error={error?.field("password")}
        />
        <SelectField label="Rol" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="employee">Xodim</option>
          <option value="super_admin">Super Admin</option>
        </SelectField>
      </div>

      {role === "super_admin" ? (
        <p className="rounded-control bg-accent-soft px-4 py-3 text-sm text-accent">
          Super Admin barcha filiallar, narxlar va sozlamalarga to&apos;liq kiradi.
        </p>
      ) : (
        <>
          <fieldset>
            <legend className="text-sm font-semibold">Ish joyi</legend>
            {branches.map((branch) => {
              const own = placesOf(branch.id);
              const others = places.filter((place) => place.branch !== branch.id);
              return (
                <div key={branch.id} className="grid items-center gap-x-4 py-1 sm:grid-cols-2">
                  <Checkbox
                    label={branch.name}
                    checked={own.length > 0}
                    onChange={(e) =>
                      setPlaces(e.target.checked ? [...others, { branch: branch.id, warehouse: null }] : others)
                    }
                  />
                  {own.length > 0 && branch.warehouses.length > 1 && (
                    <div className="pl-7 sm:pl-0">
                      {branch.warehouses.map((warehouse) => {
                        const all = own.some((place) => place.warehouse === null);
                        const selected = all
                          ? branch.warehouses.map((w) => w.id)
                          : own.flatMap((place) => place.warehouse ?? []);
                        return (
                          <Checkbox
                            key={warehouse.id}
                            label={warehouse.name}
                            checked={selected.includes(warehouse.id)}
                            onChange={(e) => {
                              const next = toggle(selected, warehouse.id, e.target.checked);
                              const ids = next.length === branch.warehouses.length ? [null] : next;
                              setPlaces([...others, ...ids.map((id) => ({ branch: branch.id, warehouse: id }))]);
                            }}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            {!branches.length && <p className="mt-1 text-sm text-muted">Avval filial qo&apos;shing.</p>}
            {error?.field("assignments") && <p className="text-sm text-danger">{error.field("assignments")}</p>}
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Tayyor lavozim (1 bosishda ruxsat berish)</legend>
            <div className="mb-4 grid gap-2 sm:grid-cols-2">
              {ROLE_PRESETS.map((preset) => {
                const available = new Set(permissions.map((p) => p.code));
                const presetCodes = preset.codes.filter((c) => available.has(c));
                const active = presetCodes.length === granted.length && presetCodes.every((c) => granted.includes(c));
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setGranted(presetCodes)}
                    className={`rounded-card border p-3 text-left transition-all ${
                      active
                        ? "border-brand bg-accent-soft/80 shadow-xs"
                        : "border-line bg-surface hover:border-edge hover:bg-subtle/60"
                    }`}
                  >
                    <b className="block text-sm font-extrabold">{preset.label}</b>
                    <span className="mt-0.5 block text-xs text-muted">{preset.hint}</span>
                  </button>
                );
              })}
            </div>
            <p className="mb-1.5 text-xs font-bold tracking-wide text-muted uppercase">Alohida ruxsatlarni sozlash</p>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {permissions.map(({ code, label }) => (
                <Checkbox key={code} label={label} checked={granted.includes(code)} onChange={(e) => setGranted(toggle(granted, code, e.target.checked))} />
              ))}
            </div>
            {granted.includes("sale.discount") && (
              <div className="mt-3 max-w-xs">
                <TextField label="Chegirma limiti, %" name="discount_limit" type="number" min={0} max={100} step="any" defaultValue={Number(user?.discount_limit ?? 0)} hint="Bundan ko'pini Super Admin tasdiqlaydi" error={error?.field("discount_limit")} />
              </div>
            )}
          </fieldset>
        </>
      )}

      <Checkbox label="Hisob faol (tizimga kira oladi)" name="is_active" defaultChecked={user?.is_active ?? true} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Bekor qilish
        </Button>
        <Button type="submit" loading={save.isPending}>
          Saqlash
        </Button>
      </div>
    </form>
  );
}
