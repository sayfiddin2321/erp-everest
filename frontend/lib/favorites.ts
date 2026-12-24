"use client";

import { useSyncExternalStore } from "react";

/** Sevimlilar ham savat kabi faqat brauzerda turadi: mahsulot raqamlari ro'yxati. */
const KEY = "everest-favorites";
const MAX = 100;
const EMPTY: number[] = [];
const listeners = new Set<() => void>();
let raw: string | null = null;
let ids: number[] = EMPTY;

function read(): number[] {
  let text = raw;
  try {
    text = localStorage.getItem(KEY);
  } catch {
    // Xotira yopiq bo'lsa ro'yxat shu sahifa ochiq turguncha ishlaydi.
  }
  if (text !== raw) {
    raw = text;
    try {
      const value: unknown = JSON.parse(text ?? "[]");
      ids = Array.isArray(value) ? value.filter(Number.isInteger) : EMPTY;
    } catch {
      ids = EMPTY;
    }
  }
  return ids;
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

/** Serverda va birinchi chizishda null: hali noma'lum. */
export const useFavorites = () => useSyncExternalStore<number[] | null>(subscribe, read, () => null);

export function toggleFavorite(id: number) {
  const current = read();
  ids = current.includes(id) ? current.filter((other) => other !== id) : [id, ...current].slice(0, MAX);
  raw = JSON.stringify(ids);
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // yuqoridagi izohga qarang
  }
  listeners.forEach((notify) => notify());
}
