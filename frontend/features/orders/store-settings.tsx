"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent } from "react";

import { Alert, Button, DataState, PageHeader, TextArea, TextField } from "@/components/ui";
import { TelegramChannel } from "@/features/telegram/channel";
import { api, ApiError } from "@/lib/api";
import type { StoreSettings } from "@/types/store";

export function StoreSettingsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["store-settings"], queryFn: () => api<StoreSettings>("store-settings/") });
  const save = useMutation({
    mutationFn: (body: object) => api<StoreSettings>("store-settings/", { method: "PATCH", body }),
    onSuccess: (saved) => {
      queryClient.setQueryData(["store-settings"], saved);
      queryClient.invalidateQueries({ queryKey: ["audit"] });
    },
  });
  const error = save.error instanceof ApiError ? save.error : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(Object.fromEntries(new FormData(event.currentTarget)));
  }
  const data = query.data;
  return (
    <>
    <DataState query={query}>
      {data && (
        <form method="post" onSubmit={submit}>
          <PageHeader title="Do'kon sozlamalari" action={<Button type="submit" loading={save.isPending}>Saqlash</Button>} />
          <div className="space-y-5">
            {save.error && <Alert>{error?.detail ?? save.error.message}</Alert>}
            {save.isSuccess && <p role="status" className="rounded-control bg-success-soft px-4 py-3 text-sm text-success">Saqlandi. Saytda yarim daqiqa ichida ko&apos;rinadi.</p>}
            <section className="glass grid items-start gap-4 rounded-card p-6 sm:grid-cols-2">
              <TextField label="Telefon" name="phone" type="tel" maxLength={30} defaultValue={data.phone} error={error?.field("phone")} />
              <TextField label="Ish vaqti" name="work_hours" maxLength={120} placeholder="Har kuni 9:00-19:00" defaultValue={data.work_hours} />
              <div className="sm:col-span-2"><TextField label="Manzil" name="address" maxLength={255} defaultValue={data.address} /></div>
              <TextField label="Telegram havolasi" name="telegram" type="url" placeholder="https://t.me/..." defaultValue={data.telegram} error={error?.field("telegram")} />
              <TextField label="Instagram havolasi" name="instagram" type="url" placeholder="https://instagram.com/..." defaultValue={data.instagram} error={error?.field("instagram")} />
            </section>
            <section className="glass space-y-4 rounded-card p-6">
              <TextArea label="Biz haqimizda" name="about" rows={6} maxLength={10000} defaultValue={data.about} />
              <TextArea label="Yetkazib berish shartlari" name="delivery" rows={6} maxLength={10000} defaultValue={data.delivery} hint="Bo'sh qolsa, operator narx va muddatni aytishi yoziladi" />
              <TextArea label="Qaytarish shartlari" name="returns" rows={6} maxLength={10000} defaultValue={data.returns} />
            </section>
          </div>
        </form>
      )}
    </DataState>
    <TelegramChannel />
    </>
  );
}
