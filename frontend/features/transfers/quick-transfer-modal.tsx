"use client";

import { useMutation } from "@tanstack/react-query";
import { Minus, Plus, Send } from "lucide-react";
import { useState } from "react";

import { Alert, Button, Modal, SelectField, TextField } from "@/components/ui";
import { Picture } from "@/features/store/parts";
import { api, ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { OtherWarehouseStock, Transfer } from "@/types/api";

export interface QuickTransferTarget {
  variantId: number;
  displayName: string;
  sku: string;
  price: string;
  image: string | null;
  sources: OtherWarehouseStock[];
  initialSourceId?: number;
}

export interface DestinationOption {
  id: number;
  name: string;
}

export function QuickTransferModal({
  target,
  destinations,
  defaultNote = "Mijoz kutmoqda — tezkor so'rov",
  onClose,
  onSent,
}: {
  target: QuickTransferTarget;
  destinations: DestinationOption[];
  defaultNote?: string;
  onClose: () => void;
  onSent: (transfer: Transfer) => void;
}) {
  const [sourceId, setSourceId] = useState(String(target.initialSourceId ?? target.sources[0]?.warehouse ?? ""));
  const [destinationId, setDestinationId] = useState(String(destinations[0]?.id ?? ""));
  const chosen = target.sources.find((item) => String(item.warehouse) === sourceId) ?? target.sources[0];
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState(defaultNote);

  const send = useMutation({
    mutationFn: async () => {
      const created = await api<Transfer>("transfers/", {
        method: "POST",
        body: {
          source: chosen.warehouse,
          destination: Number(destinationId),
          note,
          items: [{ variant: target.variantId, quantity: qty }],
        },
      });
      return api<Transfer>(`transfers/${created.id}/submit/`, { method: "POST", body: {} });
    },
    onSuccess: onSent,
  });

  if (!chosen || !destinations.length) return null;

  return (
    <Modal title="Boshqa do'kondan mahsulot so'rash" onClose={onClose}>
      <form
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          send.mutate();
        }}
        className="space-y-4"
      >
        {send.error && <Alert>{send.error instanceof ApiError ? send.error.detail : send.error.message}</Alert>}

        <div className="flex items-center gap-3 rounded-card border border-line bg-canvas/60 p-3">
          <Picture src={target.image} alt="" className="h-14 w-18 shrink-0 rounded-lg bg-subtle" />
          <div className="min-w-0">
            <b className="block truncate text-sm font-extrabold">{target.displayName}</b>
            <span className="block text-xs text-muted">{target.sku} • {formatMoney(target.price)}</span>
          </div>
        </div>

        <SelectField
          label="Qaysi do'kondan / ombordan so'raladi"
          value={sourceId}
          onChange={(event) => {
            setSourceId(event.target.value);
            setQty(1);
          }}
        >
          {target.sources.map((item) => (
            <option key={item.warehouse} value={item.warehouse}>
              {item.warehouse_name} ({item.available} ta bor)
            </option>
          ))}
        </SelectField>

        {destinations.length === 1 ? (
          <div className="rounded-control border border-line bg-canvas/50 px-4 py-2.5 text-sm">
            <span className="text-xs text-muted">Qayerga keladi (mening omborim):</span>
            <b className="block font-bold">{destinations[0].name}</b>
          </div>
        ) : (
          <SelectField
            label="Qaysi omborimga kelsin"
            value={destinationId}
            onChange={(event) => setDestinationId(event.target.value)}
          >
            {destinations
              .filter((d) => String(d.id) !== sourceId)
              .map((dest) => (
                <option key={dest.id} value={dest.id}>
                  {dest.name}
                </option>
              ))}
          </SelectField>
        )}

        <div>
          <label className="mb-1.5 block text-sm font-semibold">So&apos;ralayotgan miqdor (maks. {chosen.available} ta)</label>
          <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface p-1">
            <Button variant="ghost" icon className="size-9 rounded-full" disabled={qty <= 1} onClick={() => setQty(Math.max(1, qty - 1))}>
              <Minus size={15} />
            </Button>
            <span className="min-w-10 text-center text-base font-extrabold tabular-nums">{qty}</span>
            <Button variant="ghost" icon className="size-9 rounded-full" disabled={qty >= chosen.available} onClick={() => setQty(Math.min(chosen.available, qty + 1))}>
              <Plus size={15} />
            </Button>
          </div>
        </div>

        <TextField label="Izoh" maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" className="rounded-full" onClick={onClose}>Bekor qilish</Button>
          <Button type="submit" className="rounded-full px-5" loading={send.isPending}>
            <Send size={15} aria-hidden /> So&apos;rovni yuborish
          </Button>
        </div>
      </form>
    </Modal>
  );
}
