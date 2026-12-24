"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { keepOnly, useCart } from "@/lib/cart";
import { cents } from "@/lib/format";
import type { CartItem } from "@/types/store";

/** Savatdagi mahsulotlarning hozirgi narxi va holati. Sotuvdan chiqqani savatdan olinadi. */
export function useCartItems() {
  const lines = useCart();
  const [items, setItems] = useState<Map<number, CartItem> | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [removed, setRemoved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const variants = lines?.map((line) => line.variant).sort((a, b) => a - b).join();

  useEffect(() => {
    if (!variants) return;
    let current = true;
    const ids = variants.split(",").map(Number);
    api<CartItem[]>("store/cart/", { method: "POST", body: { items: ids.map((variant) => ({ variant, quantity: 1 })) } })
      .then((found) => {
        if (!current) return;
        setItems(new Map(found.map((item) => [item.variant, item])));
        setError(null);
        if (found.length < ids.length) {
          setRemoved(true);
          keepOnly(found.map((item) => item.variant));
        }
      })
      .catch((reason: Error) => current && setError(reason));
    return () => {
      current = false;
    };
  }, [variants, attempt]);

  const rows = (lines ?? []).flatMap((line) => {
    const item = items?.get(line.variant);
    return item ? [{ ...item, quantity: line.quantity }] : [];
  });
  return {
    rows,
    total: cents(rows.reduce((sum, row) => sum + Number(row.price) * row.quantity, 0)),
    loading: lines === null || rows.length < lines.length,
    empty: lines?.length === 0,
    error,
    removed,
    reload: useCallback(() => setAttempt((value) => value + 1), []),
  };
}
