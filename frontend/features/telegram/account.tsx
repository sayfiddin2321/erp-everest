"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Alert, Badge, Button, Checkbox, DataState } from "@/components/ui";
import { confirmThen } from "@/components/ui/confirm";
import { useAuth } from "@/features/auth/auth-provider";
import { api, unlinkTelegram } from "@/lib/api";
import type { TelegramLink } from "@/types/api";

const KEY = ["telegram-link"];

export function TelegramAccount() {
  const queryClient = useQueryClient();
  const { setUser } = useAuth();
  const link = useMutation({ mutationFn: () => api<{ url: string }>("telegram/link/", { method: "POST" }) });
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => api<TelegramLink>("telegram/link/"),
    // Havola berilgach, xodim Telegram'da bosishini kutamiz.
    refetchInterval: ({ state }) => (link.data && !state.data?.linked ? 3000 : false),
  });
  const save = useMutation({
    mutationFn: (muted: string[]) => api<TelegramLink>("telegram/link/", { method: "PATCH", body: { muted } }),
    onSuccess: (saved) => queryClient.setQueryData(KEY, saved),
  });
  const unlink = useMutation({
    mutationFn: unlinkTelegram,
    onSuccess: (user) => {
      setUser(user);
      link.reset();
      queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  const data = query.data;
  const error = link.error ?? save.error ?? unlink.error;

  function toggle(code: string, enabled: boolean) {
    const muted = data!.kinds.filter((kind) => (kind.code === code ? !enabled : !kind.enabled));
    save.mutate(muted.map((kind) => kind.code));
  }

  return (
    <section className="glass space-y-4 rounded-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Telegram</h2>
        {data?.linked && <Badge tone="success">Ulangan</Badge>}
      </div>
      {error && <Alert>{error.message}</Alert>}
      <DataState query={query}>
        {data && !data.configured ? (
          <p className="text-sm text-muted">Telegram bot hali ulanmagan. Uni Super Admin serverda sozlaydi.</p>
        ) : data?.linked ? (
          <>
            <p className="text-sm">Hisob: <b>{data.account}</b>. Mini App shu Telegram&apos;da parolsiz ochiladi.</p>
            {!data.can_message && <Alert>Bot sizga yozolmayapti. Telegram&apos;da botni ochib, Start tugmasini bosing.</Alert>}
            <fieldset disabled={save.isPending}>
              <legend className="mb-1 text-sm font-semibold">Qaysi xabarlar kelsin</legend>
              {data.kinds.map((kind) => <Checkbox key={kind.code} label={kind.label} checked={kind.enabled} onChange={(event) => toggle(kind.code, event.target.checked)} />)}
            </fieldset>
            <Button variant="secondary" loading={unlink.isPending} onClick={() => confirmThen("Telegram uzilsinmi? Boshqa qurilmalardagi seanslar ham yopiladi.", () => unlink.mutate())}>
              Telegram&apos;ni uzish
            </Button>
          </>
        ) : link.data ? (
          <>
            <p className="text-sm">Havolani oching va botda Start tugmasini bosing. U 10 daqiqa ishlaydi va faqat bir marta. Uni hech kimga yubormang.</p>
            <a href={link.data.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-control bg-brand px-5 text-sm font-semibold text-white">Telegram&apos;da ochish</a>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">Ulasangiz, xabarlar Telegram&apos;ga keladi va ERP Mini App&apos;da parolsiz ochiladi.</p>
            <Button loading={link.isPending} onClick={() => link.mutate()}>Telegram&apos;ni ulash</Button>
          </>
        )}
      </DataState>
    </section>
  );
}
