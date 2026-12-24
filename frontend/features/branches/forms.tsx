"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FormEvent, ReactNode } from "react";

import { Alert, Button, Checkbox, Modal, SelectField, TextField } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { Branch, Page, User, Warehouse } from "@/types/api";

function useSave(path: string, id: number | undefined, onClose: () => void) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (body: object) =>
      api(id ? `${path}/${id}/` : `${path}/`, { method: id ? "PATCH" : "POST", body }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onClose();
    },
  });
  return { ...mutation, apiError: mutation.error instanceof ApiError ? mutation.error : null };
}

function FormShell({
  save,
  onClose,
  toBody,
  children,
}: {
  save: ReturnType<typeof useSave>;
  onClose: () => void;
  toBody: (form: FormData) => object;
  children: ReactNode;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(toBody(new FormData(event.currentTarget)));
  }
  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      {save.error && <Alert>{save.error.message}</Alert>}
      {children}
      <div className="flex justify-end gap-2 pt-2">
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

export function BranchForm({ branch, onClose }: { branch?: Branch; onClose: () => void }) {
  const save = useSave("branches", branch?.id, onClose);
  const users = useQuery({
    queryKey: ["users", "active"],
    queryFn: () => api<Page<User>>("users/?is_active=true&page_size=200"),
  });
  return (
    <Modal title={branch ? "Filialni tahrirlash" : "Yangi filial"} onClose={onClose}>
      <FormShell
        save={save}
        onClose={onClose}
        toBody={(form) => ({
          name: form.get("name"),
          code: form.get("code"),
          kind: form.get("kind"),
          phone: form.get("phone"),
          address: form.get("address"),
          // Ro'yxat yuklanmagan bo'lsa mas'ul xodimga tegmaymiz.
          ...(users.data && { manager: Number(form.get("manager")) || null }),
          is_active: form.has("is_active"),
        })}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Nomi" name="name" required maxLength={120} defaultValue={branch?.name} error={save.apiError?.field("name")} />
          <TextField label="Kodi" name="code" required maxLength={20} pattern="[A-Za-z0-9_\-]+" hint="Lotin harf, raqam va chiziqcha" defaultValue={branch?.code} error={save.apiError?.field("code")} />
          <SelectField label="Turi" name="kind" defaultValue={branch?.kind ?? "store"}>
            <option value="store">Do&apos;kon</option>
            <option value="central">Markaziy</option>
          </SelectField>
          <TextField label="Telefon" name="phone" type="tel" maxLength={20} defaultValue={branch?.phone} error={save.apiError?.field("phone")} />
        </div>
        <TextField label="Manzil" name="address" maxLength={255} defaultValue={branch?.address} />
        <SelectField key={users.data ? "ready" : "loading"} label="Mas'ul xodim" name="manager" disabled={!users.data} defaultValue={branch?.manager ?? ""}>
          <option value="">Tanlanmagan</option>
          {branch?.manager && !users.data?.results.some((u) => u.id === branch.manager) && (
            <option value={branch.manager}>{branch.manager_name}</option>
          )}
          {users.data?.results.map((user) => (
            <option key={user.id} value={user.id}>
              {user.display_name}
            </option>
          ))}
        </SelectField>
        <Checkbox label="Filial faol" name="is_active" defaultChecked={branch?.is_active ?? true} />
      </FormShell>
    </Modal>
  );
}

export function WarehouseForm({ branch, warehouse, onClose }: { branch: Branch; warehouse?: Warehouse; onClose: () => void }) {
  const save = useSave("warehouses", warehouse?.id, onClose);
  return (
    <Modal title={warehouse ? "Omborni tahrirlash" : `${branch.name}: yangi ombor`} onClose={onClose}>
      <FormShell
        save={save}
        onClose={onClose}
        toBody={(form) => ({
          branch: branch.id,
          name: form.get("name"),
          address: form.get("address"),
          is_active: warehouse?.is_default || form.has("is_active"),
        })}
      >
        <TextField label="Nomi" name="name" required maxLength={120} defaultValue={warehouse?.name} error={save.apiError?.field("name")} />
        <TextField label="Manzil" name="address" maxLength={255} defaultValue={warehouse?.address} />
        {!warehouse?.is_default && (
          <Checkbox label="Ombor faol" name="is_active" defaultChecked={warehouse?.is_active ?? true} />
        )}
      </FormShell>
    </Modal>
  );
}
