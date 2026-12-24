"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Alert, Button, DataState, Modal, PageHeader, SelectField, TextField } from "@/components/ui";
import { confirmThen } from "@/components/ui/confirm";
import { type CategoryNode, indent, useBrands, useCategories } from "@/features/catalog/use-references";
import { api, ApiError } from "@/lib/api";
import type { Brand } from "@/types/api";

type Kind = "categories" | "brands";
type Item = Brand & Partial<CategoryNode>;

function ReferenceForm({ kind, item, categories, onClose }: { kind: Kind; item?: Item; categories: CategoryNode[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (body: object) => api(item ? `${kind}/${item.id}/` : `${kind}/`, { method: item ? "PATCH" : "POST", body }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onClose();
    },
  });
  const error = save.error instanceof ApiError ? save.error : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save.mutate({
      name: form.get("name"),
      ...(kind === "categories" && { parent: Number(form.get("parent")) || null, position: Number(form.get("position") || 0) }),
    });
  }
  return (
    <Modal title={item ? "Tahrirlash" : kind === "categories" ? "Yangi kategoriya" : "Yangi brend"} onClose={onClose}>
      <form method="post" onSubmit={submit} className="space-y-4">
        {save.error && <Alert>{save.error.message}</Alert>}
        <TextField label="Nomi" name="name" required maxLength={120} defaultValue={item?.name} error={error?.field("name")} />
        {kind === "categories" && (
          <>
            <SelectField label="Yuqori kategoriya" name="parent" defaultValue={item?.parent ?? ""} error={error?.field("parent")}>
              <option value="">Yo&apos;q (asosiy bo&apos;lim)</option>
              {categories.filter((c) => c.id !== item?.id).map((c) => (
                <option key={c.id} value={c.id}>{indent(c)}</option>
              ))}
            </SelectField>
            <TextField label="Tartib raqami" name="position" type="number" min={0} max={32767} defaultValue={item?.position ?? 0} hint="Kichigi yuqorida turadi" />
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button type="submit" loading={save.isPending}>Saqlash</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function CategoriesPage() {
  const queryClient = useQueryClient();
  const categories = useCategories();
  const brands = useBrands();
  const [dialog, setDialog] = useState<{ kind: Kind; item?: Item } | null>(null);
  const remove = useMutation({
    mutationFn: ({ kind, id }: { kind: Kind; id: number }) => api(`${kind}/${id}/`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const list = (kind: Kind, title: string, query: typeof categories | typeof brands, empty: string) => (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">{title}</h2>
        <Button variant="secondary" onClick={() => setDialog({ kind })}><Plus size={18} /> Qo&apos;shish</Button>
      </div>
      <DataState query={query} empty={query.data?.length === 0 && empty}>
        <ul className="glass divide-y divide-line rounded-card">
          {(query.data as Item[] | undefined)?.map((item) => (
            <li key={item.id} className="flex items-center justify-between px-4 py-1 text-sm" style={{ paddingLeft: `${1 + (item.depth ?? 0) * 1.5}rem` }}>
              {item.name}
              <span className="flex">
                <Button variant="ghost" icon aria-label={`${item.name}: tahrirlash`} onClick={() => setDialog({ kind, item })}><Pencil size={16} /></Button>
                <Button variant="ghost" icon aria-label={`${item.name}: o'chirish`} onClick={() => confirmThen(`"${item.name}" o'chirilsinmi?`, () => remove.mutate({ kind, id: item.id }))}><Trash2 size={16} /></Button>
              </span>
            </li>
          ))}
        </ul>
      </DataState>
    </section>
  );

  return (
    <>
      <PageHeader title="Kategoriya va brend" />
      {remove.error && <div className="mb-4"><Alert>{remove.error.message}</Alert></div>}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        {list("categories", "Kategoriyalar", categories, "Kategoriya yo'q.")}
        {list("brands", "Brendlar", brands, "Hali brend qo'shilmagan.")}
      </div>
      {dialog && <ReferenceForm {...dialog} categories={categories.data ?? []} onClose={() => setDialog(null)} />}
    </>
  );
}
