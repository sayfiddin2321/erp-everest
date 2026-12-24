"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, BarChart3, Boxes, Building2, Lock, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";

import { Alert, Button, TextField } from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { CodeField } from "@/features/auth/two-factor";
import { Logo } from "@/features/store/header";
import { ThemeToggle } from "@/features/theme/theme";
import { ApiError, login } from "@/lib/api";

const pillars = [
  { icon: Building2, title: "Filiallar va omborlar", text: "Real vaqtda qoldiq, kirim, chiqim va ko'chirish nazorati" },
  { icon: BarChart3, title: "Savdo va moliya", text: "POS, onlayn buyurtmalar, kassa, foyda va eksport hisobotlar" },
  { icon: Boxes, title: "Yagona ekotizim", text: "Online Magazin va Telegram Mini App bilan avtomatik sinxronizatsiya" },
];

export default function LoginPage() {
  const { user, setUser } = useAuth();
  const router = useRouter();
  // Parol to'g'ri, endi ilova kodi kerak. Parol faqat shu sahifa xotirasida turadi.
  const [pending, setPending] = useState<{ username: string; password: string } | null>(null);
  const mutation = useMutation({
    mutationFn: ({ username, password, code }: { username: string; password: string; code?: string }) => login(username, password, code),
    onSuccess: setUser,
    onError: (error, { username, password }) => {
      if (error instanceof ApiError && error.code === "otp_required") setPending({ username, password });
    },
  });
  const error = mutation.error instanceof ApiError && mutation.error.code === "otp_required" ? null : mutation.error;

  useEffect(() => {
    if (user) router.replace("/erp/dashboard");
  }, [user, router]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name));
    mutation.mutate(pending ? { ...pending, code: text("code") } : { username: text("username"), password: text("password") });
  }

  return (
    <main className="grid min-h-dvh bg-canvas lg:grid-cols-[1.15fr_1fr]">
      {/* Left Architectural Brand Panel */}
      <section className="relative flex flex-col justify-between overflow-hidden bg-shell p-6 text-white sm:p-10 lg:p-12 max-lg:min-h-64">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/sahna/oqshom.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-[76%_50%] opacity-55" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-linear-to-t from-[#121315] via-[#121315]/75 to-[#121315]/55" />

        <div className="relative flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-3">
            <Logo />
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold tracking-wider text-white backdrop-blur-md uppercase">
            <ShieldCheck size={14} aria-hidden className="text-accent" /> Enterprise ERP
          </span>
        </div>

        <div className="relative my-8 max-w-lg max-lg:hidden">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/8 px-3.5 py-1 text-xs font-bold text-white/90 backdrop-blur-md">
            <span aria-hidden className="size-2 rounded-full bg-brand" />
            Sifat • Stil • Ishonch
          </div>
          <h2 className="mt-5 text-4xl leading-[1.1] font-extrabold tracking-tight text-white">
            Biznesingizni bitta <span className="text-accent">professional</span> paneldan boshqaring
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-white/75">
            EVEREST ERP — ofis mebellari tarmog&apos;i uchun filiallar, omborlar, savdo, moliya va onlayn buyurtmalarni boshqarish tizimi.
          </p>

          <ul className="mt-8 space-y-3">
            {pillars.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-3.5 rounded-card border border-white/10 bg-white/6 p-3.5 backdrop-blur-md">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/25 text-accent">
                  <Icon size={18} aria-hidden />
                </span>
                <div className="text-xs leading-relaxed">
                  <b className="block text-sm font-bold text-white">{title}</b>
                  <span className="text-white/70">{text}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/55 max-lg:hidden">
          © {new Date().getFullYear()} Everest Mebel • Himoyalangan ichki boshqaruv tizimi
        </p>
      </section>

      {/* Right Login Workspace (Light & Dark adaptive) */}
      <section className="relative flex flex-col justify-between p-5 sm:p-8 lg:p-12">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-xs font-bold text-ink transition-colors hover:border-edge hover:bg-subtle">
            <ArrowLeft size={15} aria-hidden /> Do&apos;konga qaytish
          </Link>
          <ThemeToggle className="border border-line bg-surface hover:border-edge hover:bg-subtle" />
        </div>

        <div className="mx-auto my-8 w-full max-w-md max-lg:-mt-16">
          <form method="post" onSubmit={submit} className="glass space-y-5 rounded-panel p-7 sm:p-8">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-extrabold text-accent-deep">
                {pending ? "2-bosqichli tasdiqlash" : "Xodimlar uchun kirish"}
              </span>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
                {pending ? "Tasdiqlash kodini kiriting" : "EVEREST ERP ga kirish"}
              </h1>
              <p className="mt-1.5 text-sm text-muted">
                {pending
                  ? "Authenticator ilovasidagi 6 xonali kod yoki zaxira kodni kiriting."
                  : "Ishchi hisobingiz login va paroli orqali tizimga kiring."}
              </p>
            </div>

            {error && <Alert>{error.message}</Alert>}

            {pending ? (
              <CodeField hint="Telefondagi ilova ko'rsatgan 6 raqam yoki zaxira kod" />
            ) : (
              <div className="space-y-4">
                <TextField
                  label="Login"
                  name="username"
                  placeholder="Masalan: direktor"
                  leading={<UserRound size={17} />}
                  autoComplete="username"
                  autoCapitalize="none"
                  required
                  autoFocus
                />
                <TextField
                  label="Parol"
                  name="password"
                  type="password"
                  placeholder="••••••••"
                  leading={<Lock size={17} />}
                  autoComplete="current-password"
                  required
                />
              </div>
            )}

            <Button type="submit" size="lg" loading={mutation.isPending} className="w-full rounded-full">
              {pending ? "Tasdiqlash" : "Tizimga kirish"} <ArrowRight size={17} aria-hidden />
            </Button>

            {pending && (
              <Button
                variant="ghost"
                className="w-full"
                onClick={() => {
                  setPending(null);
                  mutation.reset();
                }}
              >
                Orqaga qaytish
              </Button>
            )}
          </form>

          <p className="mt-5 text-center text-xs text-muted">
            Ruxsatlar va rollar Super Admin tomonidan boshqariladi.
          </p>
        </div>

        <div className="flex items-center justify-center gap-4 text-xs text-muted lg:justify-between">
          <Link href="/dizayn" className="font-semibold hover:text-accent">Dizayn tizimi</Link>
          <Link href="/tg" className="font-semibold hover:text-accent">Telegram Mini App</Link>
        </div>
      </section>
    </main>
  );
}
