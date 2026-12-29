"use client";

import { ArrowUpCircle, CheckCircle2, Database, Download, ExternalLink, Globe, Laptop, RefreshCw, Send, Smartphone } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Badge, PageHeader } from "@/components/ui";

export interface ReleasesManifest {
  updatedAt: string;
  android: {
    version: string;
    filename: string;
    url: string;
    fallbackUrl: string;
    notes: string;
  };
  windows: {
    version: string;
    setupFilename: string;
    setupUrl: string;
    portableFilename: string;
    portableUrl: string;
    fallbackUrl: string;
    notes: string;
  };
}

export type RuntimePlatform = "android" | "windows" | "telegram" | "web";

interface NativeEnv {
  platform: RuntimePlatform;
  version: string | null;
}

export function detectNativeEnv(): NativeEnv {
  if (typeof window === "undefined") return { platform: "web", version: null };
  const w = window as unknown as {
    EverestAndroid?: { getVersion?: () => string };
    everestDesktop?: { version?: string };
    Telegram?: { WebApp?: { initData?: string } };
  };
  if (w.EverestAndroid) {
    return { platform: "android", version: w.EverestAndroid.getVersion?.() || "1.0.0" };
  }
  if (w.everestDesktop) {
    return { platform: "windows", version: w.everestDesktop.version || "1.0.0" };
  }
  if (w.Telegram?.WebApp?.initData) {
    return { platform: "telegram", version: null };
  }
  return { platform: "web", version: null };
}

export function isNewerVersion(installed: string | null, latest: string | null): boolean {
  if (!installed || !latest) return false;
  const a = installed.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const b = latest.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (y > x) return true;
    if (y < x) return false;
  }
  return false;
}

async function headExists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD", cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

export function useReleases() {
  const [data, setData] = useState<ReleasesManifest | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/downloads/releases.json", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<ReleasesManifest>) : null))
      .then((json) => {
        if (active && json) setData(json);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return { data };
}

const platformLabels: Record<RuntimePlatform, string> = {
  android: "Android APK ilovasi",
  windows: "Windows Desktop ilovasi",
  telegram: "Telegram Mini App",
  web: "Web brauzer",
};

export function AppsCenter({ compactHeader = false }: { compactHeader?: boolean }) {
  const [env, setEnv] = useState<NativeEnv>({ platform: "web", version: null });
  const [filesReady, setFilesReady] = useState({ apk: false, setup: false, portable: false });
  const releases = useReleases();
  const data = releases.data;

  useEffect(() => {
    setEnv(detectNativeEnv());
  }, []);

  useEffect(() => {
    if (!data) return;
    let active = true;
    Promise.all([
      headExists(data.android.url),
      headExists(data.windows.setupUrl),
      headExists(data.windows.portableUrl),
    ]).then(([apk, setup, portable]) => {
      if (active) setFilesReady({ apk, setup, portable });
    });
    return () => {
      active = false;
    };
  }, [data]);

  const latestForCurrent =
    env.platform === "android"
      ? data?.android.version ?? null
      : env.platform === "windows"
        ? data?.windows.version ?? null
        : null;
  const hasUpdate = isNewerVersion(env.version, latestForCurrent);

  return (
    <div className="space-y-6">
      {!compactHeader ? (
        <PageHeader
          title="Ilovalar va yangilanishlar"
          subtitle="Android APK (Play Market'siz), Windows Desktop (.exe), Telegram Mini App va Web — barchasi bitta baza va bitta API da"
          action={
            <Badge tone="sky" dot>
              Hozirgi qurilma: {platformLabels[env.platform]}{env.version ? ` v${env.version}` : ""}
            </Badge>
          }
        />
      ) : (
        <header className="space-y-2">
          <Badge tone="accent" dot>EVEREST MEBEL — 4 ta platforma, 1 ta baza</Badge>
          <h1 className="text-3xl font-extrabold tracking-tight">Ilovalarni yuklab olish</h1>
          <p className="max-w-2xl text-sm text-muted">
            Xodimlar va menejerlar uchun Android APK va Windows Desktop dasturlari. Play Market shart emas — yuklab olib darhol ishlatish mumkin.
          </p>
        </header>
      )}

      {/* Yangilanish xabarnomasi (agar o'rnatilgan APK/Desktop eski bo'lsa) */}
      {hasUpdate && data && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-brand/35 bg-accent-soft p-4 text-sm">
          <span className="flex items-center gap-2.5 font-bold text-accent">
            <ArrowUpCircle size={20} aria-hidden />
            Yangi versiya chiqdi: v{latestForCurrent} (sizda v{env.version})
          </span>
          <a
            href={
              env.platform === "android"
                ? filesReady.apk
                  ? data.android.url
                  : data.android.fallbackUrl
                : filesReady.setup
                  ? data.windows.setupUrl
                  : data.windows.fallbackUrl
            }
            download={env.platform === "android" ? filesReady.apk : filesReady.setup}
            target={env.platform === "android" ? (filesReady.apk ? undefined : "_blank") : filesReady.setup ? undefined : "_blank"}
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-5 text-xs font-extrabold text-white shadow-brand transition-colors hover:bg-brand-press"
          >
            <Download size={15} aria-hidden /> Hozir yangilash
          </a>
        </div>
      )}

      {/* Yagona baza va avtomatik yangilanish kafolati */}
      <section className="glass grid gap-4 rounded-panel p-5 sm:grid-cols-2">
        <div className="flex items-start gap-3.5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-success-soft text-success">
            <Database size={21} aria-hidden />
          </span>
          <div>
            <h2 className="text-sm font-extrabold">Hammasi bitta API va bitta PostgreSQL bazada</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Web, Telegram Bot / Mini App, Android APK va Windows Desktop — barchasi bitta markaziy serverga ulanadi. Bitta do&apos;konda qilingan sotuv yoki kirim shu soniyada barcha qurilmalarda ko&apos;rinadi.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3.5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-soft text-sky-deep">
            <RefreshCw size={21} aria-hidden />
          </span>
          <div>
            <h2 className="text-sm font-extrabold">Avtomatik yangilanish (qayta o&apos;rnatish shart emas)</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              ERP bo&apos;limlari, narxlar, hisobotlar va yangi funksiyalar server yangilanganda barcha APK va Desktop ilovalarda avtomatik yangilanadi. Faqat ilova qobig&apos;i yangilanganda shu sahifada ogohlantirish chiqadi.
            </p>
          </div>
        </div>
      </section>

      {/* Platforma kartalari */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Android APK */}
        <article className="glass flex flex-col justify-between rounded-panel p-6">
          <div>
            <div className="flex items-start justify-between gap-3">
              <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
                <Smartphone size={24} aria-hidden />
              </span>
              <Badge tone="success" dot>v{data?.android.version ?? "1.0.0"} • Play Market&apos;siz</Badge>
            </div>
            <h2 className="mt-4 text-lg font-extrabold">Android APK (Telefonlar uchun)</h2>
            <p className="mt-1.5 text-sm text-muted">
              {data?.android.notes ?? "Bitta serverga so'rovsiz ulanish, chek chop etish, Excel yuklab olish va Orqaga tugmasi."}
            </p>
            <ul className="mt-4 space-y-1.5 text-xs text-muted">
              <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-success" /> Kirishda server manzilini so&apos;ramaydi — darhol ERP ochiladi</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-success" /> Savdo chekini Wi-Fi / Bluetooth printer yoki PDF qilib chiqaradi</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-success" /> Excel eksport fayllarini telefonning <code className="font-bold">Downloads/EVEREST</code> papkasiga saqlaydi</li>
            </ul>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-line pt-4">
            {data && filesReady.apk ? (
              <a
                href={data.android.url}
                download={data.android.filename}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-extrabold text-white shadow-brand transition-colors hover:bg-brand-press"
              >
                <Download size={16} aria-hidden /> Everest-ERP.apk yuklab olish
              </a>
            ) : (
              <a
                href={data?.android.fallbackUrl ?? "https://github.com/sayfiddin2321/erp-everest/actions/workflows/build-apps.yml"}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-extrabold text-white shadow-brand transition-colors hover:bg-brand-press"
              >
                <ExternalLink size={16} aria-hidden /> GitHub&apos;dan APK yig&apos;ish / yuklab olish
              </a>
            )}
          </div>
        </article>

        {/* Windows Desktop */}
        <article className="glass flex flex-col justify-between rounded-panel p-6">
          <div>
            <div className="flex items-start justify-between gap-3">
              <span className="grid size-12 place-items-center rounded-2xl bg-sky-soft text-sky-deep">
                <Laptop size={24} aria-hidden />
              </span>
              <Badge tone="sky" dot>v{data?.windows.version ?? "1.0.0"} • Windows 10/11</Badge>
            </div>
            <h2 className="mt-4 text-lg font-extrabold">Windows Desktop (Kompyuter / Kassa)</h2>
            <p className="mt-1.5 text-sm text-muted">
              {data?.windows.notes ?? "Do'kon kassa kompyuterlari uchun alohida dastur, to'liq ekran (F11) va chek chop etish."}
            </p>
            <ul className="mt-4 space-y-1.5 text-xs text-muted">
              <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-success" /> Kirishda server manzilini so&apos;ramaydi — bitta yagona serverga ulanadi</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-success" /> 80mm kassa cheki va A4 nakladnoyni to&apos;g&apos;ridan-to&apos;g&apos;ri printerga chiqaradi</li>
              <li className="flex items-center gap-2"><CheckCircle2 size={14} className="shrink-0 text-success" /> <code className="font-bold">F11</code> — kassa to&apos;liq ekran rejimi, <code className="font-bold">Ctrl+Shift+S</code> — admin server sozlamasi</li>
            </ul>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-line pt-4">
            {data && filesReady.setup ? (
              <a
                href={data.windows.setupUrl}
                download={data.windows.setupFilename}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-extrabold text-white shadow-brand transition-colors hover:bg-brand-press"
              >
                <Download size={16} aria-hidden /> O&apos;rnatuvchi (Setup.exe)
              </a>
            ) : null}
            {data && filesReady.portable ? (
              <a
                href={data.windows.portableUrl}
                download={data.windows.portableFilename}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-sm font-bold text-ink transition-colors hover:border-edge hover:bg-subtle"
              >
                <Download size={16} aria-hidden /> O&apos;rnatishsiz (Portable.exe)
              </a>
            ) : null}
            {(!filesReady.setup && !filesReady.portable) && (
              <a
                href={data?.windows.fallbackUrl ?? "https://github.com/sayfiddin2321/erp-everest/actions/workflows/build-apps.yml"}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-extrabold text-white shadow-brand transition-colors hover:bg-brand-press"
              >
                <ExternalLink size={16} aria-hidden /> GitHub&apos;dan Windows EXE yuklab olish
              </a>
            )}
          </div>
        </article>

        {/* Telegram Mini App */}
        <article className="glass flex items-center justify-between gap-4 rounded-panel p-5">
          <div className="flex items-start gap-3.5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-soft text-sky-deep">
              <Send size={20} aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-extrabold">Telegram Mini App &amp; Bot</h2>
              <p className="mt-0.5 text-xs text-muted">Mijozlar va xodimlar uchun Telegram ichida 1 bosishda ishlaydi.</p>
            </div>
          </div>
          <Link href="/tg" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-extrabold transition-colors hover:border-edge hover:bg-subtle">
            Ochish
          </Link>
        </article>

        {/* Web & PWA */}
        <article className="glass flex items-center justify-between gap-4 rounded-panel p-5">
          <div className="flex items-start gap-3.5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold">
              <Globe size={20} aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-extrabold">Web + PWA (iPhone / Android / PC)</h2>
              <p className="mt-0.5 text-xs text-muted">Istalgan brauzerda ochiladi va &quot;Ekranga qo&apos;shish&quot; orqali ilova kabi o&apos;rnatiladi.</p>
            </div>
          </div>
          <Link href="/erp/login" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-extrabold transition-colors hover:border-edge hover:bg-subtle">
            ERP&apos;ga kirish
          </Link>
        </article>
      </div>
    </div>
  );
}
