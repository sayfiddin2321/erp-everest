"use client";

import { ArrowUpCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { detectNativeEnv, isNewerVersion, useReleases } from "./apps-center";

/** Faqat Android APK yoki Windows Desktop'da eski versiya o'rnatilgan bo'lsa ko'rinadi. */
export function AppUpdateBanner() {
  const [env, setEnv] = useState<{ platform: string; version: string | null }>({ platform: "web", version: null });
  const releases = useReleases();

  useEffect(() => {
    setEnv(detectNativeEnv());
  }, []);

  if (env.platform !== "android" && env.platform !== "windows") return null;
  const latest = env.platform === "android" ? releases.data?.android.version ?? null : releases.data?.windows.version ?? null;
  if (!isNewerVersion(env.version, latest)) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-panel border border-brand/35 bg-accent-soft px-4 py-2.5 text-xs font-bold text-accent">
      <span className="flex items-center gap-2">
        <ArrowUpCircle size={16} aria-hidden />
        EVEREST ilovasining yangi versiyasi chiqdi (v{latest})
      </span>
      <Link href="/erp/apps" className="rounded-full bg-brand px-3.5 py-1 text-white">
        Yangilash
      </Link>
    </div>
  );
}
