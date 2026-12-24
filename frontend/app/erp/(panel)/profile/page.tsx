"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { FormEvent } from "react";

import { Alert, Button, PageHeader, TextField } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { TwoFactorCard } from "@/features/auth/two-factor";
import { TelegramAccount } from "@/features/telegram/account";
import { ApiError, changePassword } from "@/lib/api";

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (form: FormData) => changePassword(String(form.get("current")), String(form.get("password"))),
    onSuccess: (me) => {
      setUser(me);
      queryClient.invalidateQueries({ queryKey: ["telegram-link"] });
    },
  });
  const error = mutation.error instanceof ApiError ? mutation.error : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    mutation.mutate(new FormData(form), { onSuccess: () => form.reset() });
  }

  return (
    <>
      <PageHeader title="Profil" />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <dl className="glass grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded-card p-6 text-sm">
          <dt className="text-muted">F.I.Sh.</dt>
          <dd className="font-semibold">{user?.full_name || "Kiritilmagan"}</dd>
          <dt className="text-muted">Login</dt>
          <dd className="font-semibold">{user?.username}</dd>
          <dt className="text-muted">Telefon</dt>
          <dd className="font-semibold">{user?.phone || "Kiritilmagan"}</dd>
          {user?.role === "employee" && (
            <>
              <dt className="text-muted">Ish joyi</dt>
              <dd className="font-semibold">
                {user.assignments
                  .map((a) => [a.branch_name, a.warehouse_name].filter(Boolean).join(" / "))
                  .join(", ") || "Biriktirilmagan"}
              </dd>
            </>
          )}
        </dl>
        <form method="post" onSubmit={submit} className="glass space-y-4 rounded-card p-6">
          <h2 className="text-lg font-bold">Parolni almashtirish</h2>
          {error && !Object.keys(error.fields).length && <Alert>{error.message}</Alert>}
          {mutation.isSuccess && (
            <p role="status" className="rounded-control bg-success-soft px-4 py-3 text-sm text-success">
              Parol almashtirildi. Boshqa qurilmalardagi seanslar yopildi. Telegram ulangan bo&apos;lsa, uni qayta ulang.
            </p>
          )}
          <TextField label="Joriy parol" name="current" type="password" autoComplete="current-password" required error={error?.field("current_password")} />
          <TextField label="Yangi parol" name="password" type="password" autoComplete="new-password" minLength={8} required hint="Kamida 8 belgi" error={error?.field("password")} />
          <Button type="submit" loading={mutation.isPending}>
            Parolni almashtirish
          </Button>
        </form>
        <TwoFactorCard />
        <TelegramAccount />
      </div>
    </>
  );
}
