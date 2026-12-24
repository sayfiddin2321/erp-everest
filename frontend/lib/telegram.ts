"use client";

import { useSyncExternalStore } from "react";

/** Telegram beradigan `window.Telegram.WebApp` ning biz ishlatadigan qismi. */
interface WebApp {
  initData: string;
  initDataUnsafe: { start_param?: string; user?: { first_name?: string; last_name?: string; allows_write_to_pm?: boolean } };
  ready(): void;
  expand(): void;
  isVersionAtLeast(version: string): boolean;
  colorScheme: "light" | "dark";
  onEvent(name: "themeChanged", callback: () => void): void;
  offEvent(name: "themeChanged", callback: () => void): void;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  requestContact(callback: (sent: boolean, event?: { responseUnsafe?: { contact?: { phone_number?: string } } }) => void): void;
  requestWriteAccess(callback: (allowed: boolean) => void): void;
  BackButton: { show(): void; hide(): void; onClick(callback: () => void): void; offClick(callback: () => void): void };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

const SCRIPT = "https://telegram.org/js/telegram-web-app.js";
const STAFF_KEY = "everest-telegram-staff";
const listeners = new Set<() => void>();
let loading: Promise<WebApp | null> | null = null;
let app: WebApp | null = null;

/** Telegram ma'lumotni manzilning # qismida beradi, uning skripti esa oyna yopilguncha eslab qoladi. */
function opened(): boolean {
  try {
    return location.hash.includes("tgWebAppData=") || (sessionStorage.getItem("__telegram__initParams") ?? "").includes("tgWebAppData");
  } catch {
    return false;
  }
}

/** Skript faqat Telegram ichida yuklanadi: oddiy sayt mehmoni uchinchi tomonga so'rov yubormaydi. */
export function loadTelegram(): Promise<WebApp | null> {
  if (!opened()) return Promise.resolve(null);
  loading ??= new Promise<WebApp | null>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => {
      const loaded = window.Telegram?.WebApp;
      app = loaded?.initData ? loaded : null;
      listeners.forEach((notify) => notify());
      resolve(app);
    };
    script.onerror = () => {
      loading = null;
      reject(new Error("Telegram bilan aloqa yo'q. Internetni tekshiring."));
    };
    document.head.append(script);
  });
  return loading;
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** Telegram oynasining tepasi ham ilova rangida bo'ladi. Rang kodi 6.9 dan qabul qilinadi. */
export function paintTelegram(app: WebApp, dark: boolean) {
  if (!app.isVersionAtLeast("6.9")) return;
  app.setHeaderColor(dark ? "#1c1e22" : "#ffffff");
  app.setBackgroundColor(dark ? "#121315" : "#f6f6f8");
}

export const telegramData = () => app?.initData;
export const useTelegram = () => useSyncExternalStore(subscribe, () => app, () => null);

/** Faqat havolani ko'rsatish uchun. ERP'ga kirishni har safar server hal qiladi. */
export function rememberStaff(staff: boolean) {
  try {
    if (staff) sessionStorage.setItem(STAFF_KEY, "1");
    else sessionStorage.removeItem(STAFF_KEY);
  } catch {
    // Xotira yopiq bo'lsa ERP havolasi ko'rinmaydi, xolos.
  }
  listeners.forEach((notify) => notify());
}

function isStaff(): boolean {
  try {
    return app !== null && sessionStorage.getItem(STAFF_KEY) === "1";
  } catch {
    return false;
  }
}

export const useTelegramStaff = () => useSyncExternalStore(subscribe, isStaff, () => false);
