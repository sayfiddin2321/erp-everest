"use client";

import { useSyncExternalStore } from "react";

/** Savat faqat brauzerda turadi. Narx saqlanmaydi: u har safar serverdan olinadi. */
export interface CartLine {
  variant: number;
  quantity: number;
}

const KEY = "everest-cart";
export const MAX_LINES = 50;
export const MAX_QUANTITY = 100;
const EMPTY: CartLine[] = [];
const listeners = new Set<() => void>();
let raw: string | null = null;
let lines: CartLine[] = EMPTY;

function parse(text: string | null): CartLine[] {
  try {
    const value: unknown = JSON.parse(text ?? "[]");
    if (!Array.isArray(value)) return EMPTY;
    return value.filter((line) => Number.isInteger(line?.variant) && Number.isInteger(line?.quantity) && line.quantity > 0);
  } catch {
    return EMPTY;
  }
}

function read(): CartLine[] {
  let text = raw;
  try {
    text = localStorage.getItem(KEY);
  } catch {
    // Xotira yopiq bo'lsa savat shu sahifa ochiq turguncha ishlaydi.
  }
  if (text !== raw) {
    raw = text;
    lines = parse(text);
  }
  return lines;
}

function write(next: CartLine[]) {
  raw = JSON.stringify(next);
  lines = next;
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // yuqoridagi izohga qarang
  }
  listeners.forEach((notify) => notify());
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
export const useCart = () => useSyncExternalStore<CartLine[] | null>(subscribe, read, () => null);

export function setQuantity(variant: number, quantity: number) {
  const current = read();
  const line = { variant, quantity: Math.min(Math.floor(quantity), MAX_QUANTITY) };
  if (line.quantity < 1) write(current.filter((other) => other.variant !== variant));
  else if (current.some((other) => other.variant === variant)) write(current.map((other) => (other.variant === variant ? line : other)));
  else if (current.length < MAX_LINES) write([...current, line]);
}

export const addToCart = (variant: number, quantity: number) =>
  setQuantity(variant, quantity + (read().find((line) => line.variant === variant)?.quantity ?? 0));

export const keepOnly = (variants: number[]) => write(read().filter((line) => variants.includes(line.variant)));
export const clearCart = () => write([]);
