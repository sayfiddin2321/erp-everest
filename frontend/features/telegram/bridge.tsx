"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { hasChosenTheme, setTheme, useTheme } from "@/features/theme/theme";
import { loadTelegram, paintTelegram, useTelegram } from "@/lib/telegram";

const ROOTS = ["/", "/tg", "/erp/dashboard", "/erp/login"];

/** Telegram ichida: sahifa yangilansa ham ulanish tiklanadi, "Orqaga" tugmasi Telegram'niki. */
export function TelegramBridge() {
  const app = useTelegram();
  const router = useRouter();
  const pathname = usePathname();
  const theme = useTheme();
  useEffect(() => {
    loadTelegram().catch(() => {}); // xatoni /tg sahifasi ko'rsatadi
  }, []);
  useEffect(() => {
    if (!app) return;
    // Sayt Telegram mavzusiga ergashadi, foydalanuvchi o'zi boshqasini tanlamaguncha.
    const follow = () => {
      if (!hasChosenTheme()) setTheme(app.colorScheme, false);
    };
    follow();
    app.onEvent("themeChanged", follow);
    return () => app.offEvent("themeChanged", follow);
  }, [app]);
  useEffect(() => {
    if (app && theme) paintTelegram(app, theme === "dark");
  }, [app, theme]);
  useEffect(() => {
    if (!app || ROOTS.includes(pathname)) return;
    const back = () => router.back();
    app.BackButton.onClick(back);
    app.BackButton.show();
    return () => {
      app.BackButton.offClick(back);
      app.BackButton.hide();
    };
  }, [app, pathname, router]);
  return null;
}
