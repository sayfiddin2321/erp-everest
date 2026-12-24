"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { type FormEvent, useDeferredValue, useState } from "react";

import { Alert, Button, Modal, TextArea, TextField } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { Customer, Page } from "@/types/api";

export function CustomerForm({ customer, onClose, onSaved }: { customer?: Customer; onClose: () => void; onSaved?: (customer: Customer) => void }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (body: object) => api<Customer>(customer ? `customers/${customer.id}/` : "customers/", { method: customer ? "PATCH" : "POST", body }),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      onSaved?.(saved);
      onClose();
    },
  });
  const error = save.error instanceof ApiError ? save.error : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(Object.fromEntries(new FormData(event.currentTarget)));
  }
  return (
    <Modal title={customer ? "Xaridorni tahrirlash" : "Yangi xaridor"} onClose={onClose}>
      <form method="post" onSubmit={submit} className="space-y-4">
        {save.error && <Alert>{save.error.message}</Alert>}
        <TextField label="Ismi yoki kompaniya nomi" name="name" required maxLength={150} defaultValue={customer?.name} error={error?.field("name")} />
        <TextField label="Telefon" name="phone" type="tel" required maxLength={30} placeholder="90 123 45 67" defaultValue={customer?.phone} error={error?.field("phone")} />
        <TextField label="Manzil" name="address" maxLength={255} defaultValue={customer?.address} />
        <TextArea label="Izoh" name="note" maxLength={2000} rows={2} defaultValue={customer?.note} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button type="submit" loading={save.isPending}>Saqlash</Button>
        </div>
      </form>
    </Modal>
  );
}

export type PickedCustomer = Pick<Customer, "id" | "name" | "phone" | "debt">;

export function CustomerPicker({ value, onChange }: { value: PickedCustomer | null; onChange: (customer: PickedCustomer | null) => void }) {
  const [text, setText] = useState("");
  const [creating, setCreating] = useState(false);
  const term = useDeferredValue(text.trim());
  const query = useQuery({
    queryKey: ["customers", "pick", term],
    queryFn: () => api<Page<Customer>>(`customers/?page_size=6&search=${encodeURIComponent(term)}`),
    enabled: term.length > 1,
  });
  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-surface/80 px-4 py-2 text-sm">
        <div>
          <p className="font-semibold">{value.name}</p>
          <p className="text-muted">{value.phone}{Number(value.debt) > 0 && <span className="text-danger">, qarzi {formatMoney(value.debt)}</span>}</p>
        </div>
        <Button variant="ghost" icon aria-label="Xaridorni olib tashlash" onClick={() => onChange(null)}><X size={18} /></Button>
      </div>
    );
  }
  return (
    <div className="relative">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField label="Xaridor" type="search" autoComplete="off" placeholder="Ism yoki telefon" value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => event.key === "Enter" && event.preventDefault()} />
        </div>
        <Button variant="secondary" icon aria-label="Yangi xaridor qo'shish" onClick={() => setCreating(true)}><Plus size={18} /></Button>
      </div>
      {term.length > 1 && text && query.data && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-control border border-line bg-surface shadow-xl">
          {query.data.results.map((customer) => (
            <li key={customer.id}>
              <button type="button" className="block min-h-11 w-full px-4 py-2 text-left text-sm hover:bg-accent-soft" onClick={() => { onChange(customer); setText(""); }}>
                <span className="font-semibold">{customer.name}</span><span className="block text-muted">{customer.phone}</span>
              </button>
            </li>
          ))}
          {!query.data.results.length && <li className="px-4 py-3 text-sm text-muted">Topilmadi. Yonidagi tugma bilan qo&apos;shing.</li>}
        </ul>
      )}
      {creating && <CustomerForm onClose={() => setCreating(false)} onSaved={onChange} />}
    </div>
  );
}
