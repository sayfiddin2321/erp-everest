"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";

import { Alert, Badge, Button, DataState, TextArea } from "@/components/ui";
import { confirmThen } from "@/components/ui/confirm";
import { api, newKey } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { BotStatus, ChannelPost, Page, Product } from "@/types/api";

/** Javob yo'qolib qayta bosilsa ham kanalga ikkita post chiqmaydi. */
function usePost<T, V>(run: (value: V, key: string) => Promise<T>) {
  const queryClient = useQueryClient();
  const [key, setKey] = useState(newKey);
  return useMutation({
    mutationFn: (value: V) => run(value, key),
    onSuccess: () => {
      setKey(newKey());
      queryClient.invalidateQueries({ queryKey: ["channel-posts"] });
    },
  });
}

function State({ ok, error, name }: { ok: string; error: string; name: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="w-14 text-muted">{name}</span>
      {error ? <Badge tone="danger">{error}</Badge> : <Badge tone="success">{ok}</Badge>}
    </div>
  );
}

export function TelegramChannel() {
  const query = useQuery({ queryKey: ["telegram-status"], queryFn: () => api<BotStatus>("telegram/channel/status/") });
  const post = usePost((text: string, key) => api<{ pinned: boolean }>("telegram/channel/store/", { method: "POST", body: { text }, key }));
  const data = query.data;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("text"));
    confirmThen("Post kanalga chiqadi va barcha obunachilarga ko'rinadi. Joylansinmi?", () => post.mutate(text));
  }
  return (
    <section className="glass mt-5 space-y-4 rounded-card p-6">
      <h2 className="text-lg font-bold">Telegram bot va kanal</h2>
      <DataState query={query}>
        {data && !data.configured ? (
          <p className="text-sm text-muted">Bot hali ulanmagan. Token serverdagi <code>.env</code> fayliga yoziladi, tartibi README&apos;da.</p>
        ) : data && (
          <>
            <State name="Bot" ok={`@${data.bot}`} error={data.bot_error} />
            <State name="Kanal" ok={data.channel_title || data.channel} error={data.channel ? data.channel_error : "Manzil kiritilmagan"} />
            <p className="text-sm break-all">Mini App havolasi: <a href={data.app_link} className="font-semibold text-accent">{data.app_link}</a></p>
            {data.channel && (
              <form method="post" onSubmit={submit} className="space-y-3 border-t border-line pt-4">
                <TextArea label="Do'kon tugmasi bilan post" name="text" rows={3} maxLength={1000} required defaultValue="Mebellarimizni shu yerda ko'ring va buyurtma bering." hint="Post ostida &quot;Do'konni ochish&quot; tugmasi bo'ladi va post qadab qo'yiladi" />
                {post.error && <Alert>{post.error.message}</Alert>}
                {post.data && <p role="status" className="rounded-control bg-success-soft px-4 py-3 text-sm text-success">{post.data.pinned ? "Post joylandi va qadab qo'yildi." : "Post joylandi, lekin qadalmadi: botga xabarlarni tahrirlash huquqini bering yoki o'zingiz qadang."}</p>}
                <Button type="submit" loading={post.isPending}>Kanalga joylash</Button>
              </form>
            )}
          </>
        )}
      </DataState>
    </section>
  );
}

export function ProductChannelPosts({ product }: { product: Product }) {
  const query = useQuery({ queryKey: ["channel-posts", product.id], queryFn: () => api<Page<ChannelPost>>(`telegram/channel/?product=${product.id}`) });
  const post = usePost((_: void, key) => api<ChannelPost>(`telegram/channel/products/${product.id}/`, { method: "POST", key }));
  return (
    <section className="glass mt-6 rounded-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Telegram kanal</h2>
        <Button variant="secondary" loading={post.isPending} onClick={() => confirmThen("Mahsulot rasmi, nomi va narxi kanalga chiqadi. Joylansinmi?", () => post.mutate())}>Kanalga joylash</Button>
      </div>
      {post.error && <div className="mt-4"><Alert>{post.error.message}</Alert></div>}
      {post.isSuccess && <p role="status" className="mt-4 text-sm text-success">Kanalga joylandi.</p>}
      <ul className="mt-3 text-sm text-muted">
        {query.data?.results.slice(0, 5).map((item) => <li key={item.id} className="py-1 tabular-nums">{formatDateTime(item.created_at)}, {item.actor_name}</li>)}
        {query.data?.count === 0 && <li>Hali joylanmagan. Post ostidagi tugma aynan shu mahsulotni ochadi.</li>}
      </ul>
    </section>
  );
}
