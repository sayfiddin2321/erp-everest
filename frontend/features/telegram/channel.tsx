"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, RefreshCw, Save, ShieldCheck, Webhook } from "lucide-react";
import { type FormEvent, useState } from "react";

import { Alert, Badge, Button, DataState, TextArea, TextField } from "@/components/ui";
import { confirmThen } from "@/components/ui/confirm";
import { toast } from "@/components/ui/controls";
import { api, ApiError, newKey } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { BotStatus, ChannelPost, Page, Product, TelegramConfig } from "@/types/api";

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

function TelegramSettingsForm({ initial }: { initial: TelegramConfig }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState("");
  const [username, setUsername] = useState(initial.bot_username);
  const [appName, setAppName] = useState(initial.app_name);
  const [channel, setChannel] = useState(initial.channel);
  const [siteUrl, setSiteUrl] = useState(initial.site_url);

  const save = useMutation({
    mutationFn: (body: object) => api<TelegramConfig>("telegram/settings/", { method: "PATCH", body }),
    onSuccess: () => {
      setToken("");
      queryClient.invalidateQueries({ queryKey: ["telegram-settings"] });
      queryClient.invalidateQueries({ queryKey: ["telegram-status"] });
      toast("Telegram sozlamalari saqlandi");
    },
  });

  const setup = useMutation({
    mutationFn: () => api<BotStatus>("telegram/settings/setup/", { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["telegram-status"] });
      toast("Webhook, Do'kon tugmasi va buyruqlar muvaffaqiyatli ulandi");
    },
  });

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate({
      ...(token.trim() ? { bot_token: token.trim() } : {}),
      bot_username: username.trim().replace(/^@/, ""),
      app_name: appName.trim(),
      channel: channel.trim(),
      site_url: siteUrl.trim(),
    });
  }

  return (
    <form method="post" onSubmit={handleSave} className="space-y-4 border-b border-line pb-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold">Bot sozlamalari (istalgan payt almashtirish mumkin)</h3>
          <p className="text-xs text-muted">
            <code>@BotFather</code> tokeni, bot nomi va kanalni shu yerdan saqlang — serverni qayta yoqish shart emas.
          </p>
        </div>
        {initial.has_token ? (
          <Badge tone="success" dot>Token ulangan: {initial.token_preview}</Badge>
        ) : (
          <Badge tone="gold" dot>Token hali kiritilmagan</Badge>
        )}
      </div>

      {save.error && <Alert>{save.error instanceof ApiError ? save.error.detail : save.error.message}</Alert>}
      {setup.error && <Alert>{setup.error instanceof ApiError ? setup.error.detail : setup.error.message}</Alert>}
      {setup.isSuccess && (
        <p role="status" className="flex items-center gap-2 rounded-control bg-success-soft px-4 py-2.5 text-sm font-semibold text-success">
          <CheckCircle2 size={16} aria-hidden /> Bot webhook, &quot;Do&apos;kon&quot; menyu tugmasi va 5 ta buyruq ulandi.
        </p>
      )}

      <div className="grid gap-3.5 sm:grid-cols-2">
        <TextField
          label="TELEGRAM_BOT_TOKEN (@BotFather)"
          type="password"
          autoComplete="off"
          placeholder={initial.has_token ? `Hozirgi: ${initial.token_preview} (almashtirish uchun kiriting)` : "123456789:AAH..."}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          hint="O'zgartirmasangiz bo'sh qoldiring — eski token saqlanib qoladi"
        />
        <TextField
          label="TELEGRAM_BOT_USERNAME (@ belgisiz)"
          placeholder="everest_mebel_bot"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          hint="Masalan: everest_mebel_bot"
        />
        <TextField
          label="TELEGRAM_CHANNEL (@kanal yoki -100...)"
          placeholder="@everest_mebel"
          value={channel}
          onChange={(e) => setChannel(e.target.value)}
          hint="Botni kanalga Administrator (post joylash) qilib qo'shing"
        />
        <TextField
          label="TELEGRAM_APP_NAME (ixtiyoriy)"
          placeholder="dokon"
          value={appName}
          onChange={(e) => setAppName(e.target.value)}
          hint="BotFather → New App qisqa nomi (bo'sh qoldirsa ham ishlaydi)"
        />
        <div className="sm:col-span-2">
          <TextField
            label="Sayt HTTPS manzili (ixtiyoriy)"
            type="url"
            placeholder={initial.effective_site_url}
            value={siteUrl}
            onChange={(e) => setSiteUrl(e.target.value)}
            hint={`Bo'sh qoldirilsa server manzili ishlaydi: ${initial.effective_site_url}`}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="submit" className="rounded-full px-5" loading={save.isPending}>
          <Save size={15} aria-hidden /> Saqlash
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="rounded-full px-5"
          loading={setup.isPending}
          disabled={!initial.has_token && !token.trim()}
          onClick={() => setup.mutate()}
        >
          <Webhook size={15} aria-hidden /> Webhook va menyuni ulash
        </Button>
        {initial.has_token && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => confirmThen("Bazadagi bot tokeni o'chirilsinmi?", () => save.mutate({ clear_token: true }))}
          >
            Tokenni tozalash
          </Button>
        )}
      </div>
    </form>
  );
}

export function TelegramChannel() {
  const settingsQuery = useQuery({
    queryKey: ["telegram-settings"],
    queryFn: () => api<TelegramConfig>("telegram/settings/"),
  });
  const query = useQuery({
    queryKey: ["telegram-status"],
    queryFn: () => api<BotStatus>("telegram/channel/status/"),
  });
  const post = usePost((text: string, key) => api<{ pinned: boolean }>("telegram/channel/store/", { method: "POST", body: { text }, key }));
  const data = query.data;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("text"));
    confirmThen("Post kanalga chiqadi va barcha obunachilarga ko'rinadi. Joylansinmi?", () => post.mutate(text));
  }

  return (
    <section className="glass mt-5 space-y-5 rounded-panel p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold">Telegram bot va kanal boshqaruvi</h2>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => { query.refetch(); settingsQuery.refetch(); }}>
            <RefreshCw size={14} aria-hidden /> Tekshirish
          </Button>
          <a
            href="/admin/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-ink transition-colors hover:border-edge hover:bg-subtle"
          >
            <ShieldCheck size={14} aria-hidden /> Django Admin
          </a>
        </div>
      </div>

      <DataState query={settingsQuery}>
        {settingsQuery.data && (
          <TelegramSettingsForm key={settingsQuery.dataUpdatedAt} initial={settingsQuery.data} />
        )}
      </DataState>

      <DataState query={query}>
        {data && !data.configured ? (
          <p className="text-sm text-muted">
            Yuqoridagi maydonlarga <code>@BotFather</code> tokeni va bot nomini kiriting, so&apos;ng <b>Saqlash</b> va <b>Webhook va menyuni ulash</b> tugmasini bosing.
          </p>
        ) : data && (
          <div className="space-y-3">
            <State name="Bot" ok={`@${data.bot}`} error={data.bot_error} />
            <State name="Kanal" ok={data.channel_title || data.channel} error={data.channel ? data.channel_error : "Manzil kiritilmagan"} />
            <p className="text-sm break-all">Mini App havolasi: <a href={data.app_link} target="_blank" rel="noreferrer" className="font-semibold text-accent">{data.app_link}</a></p>
            {data.channel && (
              <form method="post" onSubmit={submit} className="space-y-3 border-t border-line pt-4">
                <TextArea label="Do'kon tugmasi bilan post" name="text" rows={3} maxLength={1000} required defaultValue="Mebellarimizni shu yerda ko'ring va buyurtma bering." hint="Post ostida &quot;Do'konni ochish&quot; tugmasi bo'ladi va post qadab qo'yiladi" />
                {post.error && <Alert>{post.error.message}</Alert>}
                {post.data && <p role="status" className="rounded-control bg-success-soft px-4 py-3 text-sm text-success">{post.data.pinned ? "Post joylandi va qadab qo'yildi." : "Post joylandi, lekin qadalmadi: botga xabarlarni tahrirlash huquqini bering yoki o'zingiz qadang."}</p>}
                <Button type="submit" loading={post.isPending}>Kanalga joylash</Button>
              </form>
            )}
          </div>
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
