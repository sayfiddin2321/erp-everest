"use client";

import { Hash, MapPin, Phone, Search } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { Alert, Badge, Button, TextField } from "@/components/ui";
import { orderStatuses as staffStatuses } from "@/features/orders/statuses";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { TrackedOrder } from "@/types/store";

interface Ticket {
  number: string;
  phone: string;
}

const orderStatuses = { ...staffStatuses, new: { ...staffStatuses.new, label: "Qabul qilindi" } };
const KEY = "everest-last-order";

/** Faqat shu oyna yopilguncha: umumiy kompyuterda telefon raqami qolib ketmaydi. */
export function rememberOrder(ticket: Ticket) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(ticket));
  } catch {
    // Xotira yopiq bo'lsa mijoz raqamni o'zi kiritadi.
  }
}

function lastOrder(): Ticket | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

export function Tracking() {
  const [ticket, setTicket] = useState<Ticket>({ number: "", phone: "" });
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (body: Ticket) => {
    setLoading(true);
    setError(null);
    try {
      setOrder(await api<TrackedOrder>("store/orders/track/", { method: "POST", body }));
      rememberOrder(body);
    } catch (reason) {
      setOrder(null);
      const missing = reason instanceof ApiError && reason.status === 404;
      setError(missing ? "Bunday buyurtma topilmadi. Raqam va telefonni tekshiring." : reason instanceof ApiError ? reason.detail : "Xatolik yuz berdi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const saved = lastOrder();
    if (saved) {
      setTicket(saved);
      void load(saved);
    }
  }, [load]);

  function submit(event: FormEvent) {
    event.preventDefault();
    void load(ticket);
  }
  return (
    <div className="space-y-6">
      <form method="post" onSubmit={submit} className="glass grid items-end gap-4 rounded-panel p-6 sm:grid-cols-[1fr_1fr_auto]">
        <TextField label="Buyurtma raqami" leading={<Hash size={16} />} required maxLength={20} placeholder="BU-000001" value={ticket.number} onChange={(event) => setTicket({ ...ticket, number: event.target.value })} />
        <TextField label="Telefon raqamingiz" leading={<Phone size={16} />} type="tel" autoComplete="tel" required maxLength={30} placeholder="+998 90 123 45 67" value={ticket.phone} onChange={(event) => setTicket({ ...ticket, phone: event.target.value })} />
        <Button type="submit" loading={loading} className="rounded-full px-6">
          <Search size={16} aria-hidden /> Tekshirish
        </Button>
      </form>
      {error && <Alert>{error}</Alert>}
      {order && <OrderResult order={order} />}
    </div>
  );
}

export function OrderResult({ order }: { order: TrackedOrder }) {
  const status = orderStatuses[order.status];
  return (
    <section aria-label="Buyurtma" className="glass rounded-panel p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <span className="text-xs font-bold tracking-wider text-muted uppercase">Buyurtma</span>
          <h2 className="text-2xl font-extrabold tabular-nums">{order.number}</h2>
        </div>
        <Badge tone={status.tone} dot>{status.label}</Badge>
      </div>
      <ol className="mt-5 space-y-3.5 border-l-2 border-line pl-5 text-sm">
        {order.events.map((event, index) => (
          <li key={index} className="relative before:absolute before:top-1.5 before:-left-[1.625rem] before:size-2.5 before:rounded-full before:bg-edge last:before:bg-brand last:before:ring-4 last:before:ring-accent-soft">
            <span className="font-bold">{orderStatuses[event.status].label}</span>
            <time dateTime={event.created_at} className="ml-2 text-xs text-muted tabular-nums">{formatDateTime(event.created_at)}</time>
          </li>
        ))}
      </ol>
      <ul className="mt-6 divide-y divide-line border-y border-line text-sm">
        {order.items.map((item) => (
          <li key={item.name} className="flex justify-between gap-4 py-3">
            <span className="font-medium">{item.name} <span className="text-muted">× {item.quantity} dona</span></span>
            <span className="font-bold whitespace-nowrap tabular-nums">{formatMoney(item.total)}</span>
          </li>
        ))}
        {Number(order.service_fee) > 0 && (
          <li className="flex justify-between gap-4 py-3">
            <span className="text-muted">Yetkazib berish va yig&apos;ish</span>
            <span className="font-bold whitespace-nowrap tabular-nums">{formatMoney(order.service_fee)}</span>
          </li>
        )}
      </ul>
      <div className="mt-4 flex items-baseline justify-between gap-4">
        <span className="text-sm font-bold text-muted">Umumiy summa</span>
        <span className="text-xl font-extrabold tabular-nums">{formatMoney(order.total)}</span>
      </div>
      {order.pickup && (
        <p className="mt-4 flex items-center gap-2 rounded-control bg-canvas px-4 py-3 text-sm">
          <MapPin size={16} aria-hidden className="shrink-0 text-accent" />
          <span>Olib ketish joyi: <b>{order.pickup.name}</b>{order.pickup.address && `, ${order.pickup.address}`}</span>
        </p>
      )}
    </section>
  );
}
