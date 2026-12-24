"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

const KEY = "everest-theme";
/** Telefon brauzerining tepasi ham sahifa rangida bo'ladi. */
const chrome: Record<Theme, string> = { light: "#ffffff", dark: "#121315" };
const listeners = new Set<() => void>();

/** Sahifa chizilishidan oldin ishlaydi, shuning uchun mavzu miltillab almashmaydi. */
export const themeScript = `(function(){var t;try{t=localStorage.getItem("${KEY}")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=t==="dark"?"${chrome.dark}":"${chrome.light}"})()`;

const read = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

/** `remember: false`: Telegram bergan mavzu, foydalanuvchi tanlovi emas. */
export function setTheme(theme: Theme, remember = true) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", chrome[theme]);
  if (remember) {
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      // Xotira yopiq bo'lsa tanlov shu sahifa ochiq turguncha ishlaydi.
    }
  }
  listeners.forEach((notify) => notify());
}

/** Foydalanuvchi o'zi tanlagan bo'lsa Telegram mavzusi uni bosib ketmaydi. */
export function hasChosenTheme(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** Serverda null: mavzu faqat brauzerda ma'lum. */
export const useTheme = () => useSyncExternalStore<Theme | null>(subscribe, read, () => null);

export function ThemeToggle({ className = "" }: { className?: string }) {
  const dark = useTheme() === "dark";
  return (
    <button type="button" aria-label="Tungi mavzu" aria-pressed={dark} onClick={() => setTheme(dark ? "light" : "dark")} className={`grid size-11 shrink-0 place-items-center rounded-full transition-colors ${className}`}>
      <Moon size={20} aria-hidden className="dark:hidden" />
      <Sun size={20} aria-hidden className="hidden dark:block" />
    </button>
  );
}
