"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";

import { Alert, Badge, Button, DataState, TextField } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { api, ApiError, confirmTwoFactor } from "@/lib/api";
import { company } from "@/lib/format";
import type { Me, TwoFactorSetup, TwoFactorStatus } from "@/types/api";

const KEY = ["two-factor"];

export function CodeField({ error, hint }: { error?: string; hint?: string }) {
  return <TextField label="Ilova kodi" name="code" autoComplete="one-time-code" autoCapitalize="none" maxLength={20} required autoFocus hint={hint} error={error} />;
}

const problem = (error: Error | null, ...fields: string[]) =>
  error && !fields.some((name) => error instanceof ApiError && error.field(name)) ? <Alert>{error.message}</Alert> : null;
const field = (error: Error | null, name: string) => (error instanceof ApiError ? error.field(name) : undefined);

/** Parol → QR kod → tasdiqlash → zaxira kodlar. */
function Setup({ enabled, onDone, onCancel }: { enabled: boolean; onDone: (user: Me) => void; onCancel?: () => void }) {
  const [saved, setSaved] = useState(false);
  const start = useMutation({
    mutationFn: (form: FormData) => api<TwoFactorSetup>("auth/2fa/", { method: "POST", body: { password: form.get("password"), code: form.get("code") ?? "" } }),
  });
  const confirm = useMutation({ mutationFn: (code: string) => confirmTwoFactor(code) });
  const submit = (run: (form: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    run(new FormData(event.currentTarget));
  };

  if (confirm.data) {
    const { user, recoveryCodes } = confirm.data;
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-control bg-success-soft px-4 py-3 text-sm text-success">Ikki bosqichli kirish yoqildi. Boshqa qurilmalardagi seanslar yopildi.</p>
        <h3 className="font-bold">Zaxira kodlar</h3>
        <p className="text-sm">Telefon yo&apos;qolsa, ilova kodi o&apos;rniga shulardan birini kiritasiz. Har biri bir marta ishlaydi va ular boshqa ko&apos;rsatilmaydi. Qog&apos;ozga yozib, telefondan alohida saqlang.</p>
        <ul className="grid grid-cols-2 gap-2 rounded-control bg-black/5 p-4 font-mono text-sm">
          {recoveryCodes.map((code) => <li key={code}>{code}</li>)}
        </ul>
        <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(recoveryCodes.join("\n")).then(() => setSaved(true))}>{saved ? "Nusxa olindi" : "Nusxa olish"}</Button>
        <Button onClick={() => onDone(user)} className="ml-3">Saqlab qo&apos;ydim</Button>
      </div>
    );
  }
  if (start.data) {
    const { secret, uri, qr } = start.data;
    return (
      <form method="post" key="confirm" onSubmit={submit((form) => confirm.mutate(String(form.get("code"))))} className="space-y-4">
        <p className="text-sm">Telefonda Google Authenticator yoki shunga o&apos;xshash ilovani oching va QR kodni skanerlang.</p>
        <svg viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} role="img" aria-label="Ilova uchun QR kod" shapeRendering="crispEdges" className="w-56 rounded-control bg-surface"><path d={qr.path} fill="#000" /></svg>
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Skanerlab bo&apos;lmayaptimi?</summary>
          <p>Kalitni ilovaga qo&apos;lda kiriting: <code className="break-all">{secret.match(/.{4}/g)?.join(" ")}</code></p>
          <a href={uri} className="inline-flex min-h-11 items-center font-semibold text-accent">Shu telefondagi ilovada ochish</a>
        </details>
        {problem(confirm.error, "code")}
        <CodeField error={field(confirm.error, "code")} hint="Ilova ko'rsatgan 6 raqam" />
        <Button type="submit" loading={confirm.isPending}>Tasdiqlash</Button>
      </form>
    );
  }
  return (
    <form method="post" key="start" onSubmit={submit(start.mutate)} className="space-y-4">
      {problem(start.error, "password", "code")}
      <TextField label="Joriy parol" name="password" type="password" autoComplete="current-password" required error={field(start.error, "password")} />
      {enabled && <CodeField error={field(start.error, "code")} hint="Hozirgi telefondagi kod yoki zaxira kod" />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={start.isPending}>Davom etish</Button>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Bekor qilish</Button>}
      </div>
    </form>
  );
}

function Disable({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const off = useMutation({
    mutationFn: (form: FormData) => api("auth/2fa/disable/", { method: "POST", body: { password: form.get("password"), code: form.get("code") } }),
    onSuccess: onDone,
  });
  return (
    <form method="post" onSubmit={(event) => { event.preventDefault(); off.mutate(new FormData(event.currentTarget)); }} className="space-y-4">
      {problem(off.error, "password", "code")}
      <TextField label="Joriy parol" name="password" type="password" autoComplete="current-password" required error={field(off.error, "password")} />
      <CodeField error={field(off.error, "code")} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={off.isPending}>O&apos;chirish</Button>
        <Button variant="ghost" onClick={onCancel}>Bekor qilish</Button>
      </div>
    </form>
  );
}

export function TwoFactorCard() {
  const { setUser } = useAuth();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"view" | "setup" | "disable">("view");
  const query = useQuery({ queryKey: KEY, queryFn: () => api<TwoFactorStatus>("auth/2fa/") });
  const data = query.data;
  const done = () => {
    setMode("view");
    void queryClient.invalidateQueries({ queryKey: KEY });
  };
  return (
    <section className="glass space-y-4 rounded-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Ikki bosqichli kirish</h2>
        {data?.enabled && <Badge tone="success">Yoqilgan</Badge>}
      </div>
      <DataState query={query}>
        {data && mode === "setup" ? (
          <Setup enabled={data.enabled} onCancel={() => setMode("view")} onDone={(user) => { setUser(user); done(); }} />
        ) : mode === "disable" ? (
          <Disable onDone={done} onCancel={() => setMode("view")} />
        ) : data?.enabled ? (
          <>
            <p className="text-sm">Kirishda paroldan keyin telefondagi ilova kodi so&apos;raladi. Zaxira kodlardan {data.recovery_left} tasi qolgan.</p>
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => setMode("setup")}>Telefon yoki kodlarni yangilash</Button>
              {!data.required && <Button variant="ghost" onClick={() => setMode("disable")}>O&apos;chirish</Button>}
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">Parolingizni bilib olgan odam ham telefoningizdagi kodsiz kira olmaydi.</p>
            <Button onClick={() => setMode("setup")}>Yoqish</Button>
          </>
        )}
      </DataState>
    </section>
  );
}

/** Super Admin birinchi kirganda: server boshqa bo'limlarni yopib turadi. */
export function TwoFactorGate({ onLogout }: { onLogout: () => void }) {
  const { setUser } = useAuth();
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <section className="glass w-full max-w-md space-y-5 rounded-card p-7">
        <div>
          <p className="font-bold text-accent">{company}</p>
          <h1 className="mt-1 text-2xl font-bold">Ikki bosqichli kirishni yoqing</h1>
          <p className="mt-2 text-sm text-muted">Super Admin hamma ma&apos;lumotni ko&apos;radi, shuning uchun parolga qo&apos;shimcha telefondagi ilova kodi ham kerak.</p>
        </div>
        <Setup enabled={false} onDone={setUser} />
        <Button variant="ghost" onClick={onLogout}>Chiqish</Button>
      </section>
    </main>
  );
}
