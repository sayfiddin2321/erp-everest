"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Alert, Badge, Button, DataState, Modal, PageHeader, Table, TextArea, TextField } from "@/components/ui";
import { confirmThen } from "@/components/ui/confirm";
import { Cell, Info } from "@/features/inventory/document-page";
import { VariantPicker } from "@/features/inventory/variant-picker";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Transfer, TransferAction, TransferItem, TransferResolution, TransferStatus } from "@/types/api";

import { transferStatuses } from "./use-transfers";

const eventLabels: Record<string, string> = {
  create: "Yaratdi",
  submit: "Tasdiqqa yubordi",
  approve: "Tasdiqladi",
  reject: "Rad etdi",
  prepare: "Tayyorlay boshladi",
  send: "Jo'natdi",
  receive: "Qabul qildi",
  cancel: "Bekor qildi",
  resolve: "Farqni hal qildi",
};

const resolutionLabels: Record<TransferResolution, string> = {
  loss: "Zararga yozildi",
  return: "Jo'natuvchiga qaytarildi",
  accept: "Ortiqchasi qabul qilindi",
};

export function TransferPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({
    queryKey: ["transfer", id],
    queryFn: () => api<Transfer>(`transfers/${id}/`),
    // Kiritilayotgan sonlar ustidan yozilmasin.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return (
    <DataState query={query}>
      {query.data && <Editor key={`${id}-${query.dataUpdatedAt}`} transfer={query.data} />}
    </DataState>
  );
}

type Line = Pick<TransferItem, "variant" | "variant_name" | "sku" | "available"> & { quantity: string; item?: TransferItem };

function Editor({ transfer }: { transfer: Transfer }) {
  const queryClient = useQueryClient();
  const can = (action: TransferAction) => transfer.actions.includes(action);
  const draft = can("edit");
  const mode = draft ? "edit" : can("approve") ? "approve" : can("receive") ? "receive" : null;
  const path = `transfers/${transfer.id}/`;
  const [lines, setLines] = useState<Line[]>(() =>
    transfer.items.map((item) => ({
      ...item,
      item,
      // Kelgan son ataylab bo'sh: xodim sanab kiritishi kerak.
      quantity: mode === "receive" ? "" : String(item.quantity),
    })),
  );
  const [note, setNote] = useState(transfer.note);
  const [comment, setComment] = useState("");
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState<"reject" | "cancel" | null>(null);

  const change = (next: Line[]) => {
    setLines(next);
    setDirty(true);
  };
  const setQuantity = (variant: number, quantity: string) =>
    change(lines.map((line) => (line.variant === variant ? { ...line, quantity } : line)));

  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => {
      for (const key of ["transfer", "transfers", "stock", "audit"]) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const save = () =>
    api(path, {
      method: "PATCH",
      body: { note, items: lines.map((line) => ({ variant: line.variant, quantity: Number(line.quantity) })) },
    });
  const post = (name: TransferAction, body: object = {}) => api(`${path}${name}/`, { method: "POST", body });
  const run = (name: TransferAction, body?: object) => action.mutate(() => post(name, body));
  const error = action.error instanceof ApiError ? action.error : null;

  const wasSent = ["in_transit", "received"].includes(transfer.status);
  const sentLines = mode === "receive" ? lines.filter((line) => line.item?.approved_quantity) : lines;
  const quantities = () => sentLines.map((line) => ({ id: line.item?.id, quantity: Number(line.quantity) }));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "edit") action.mutate(save);
    if (mode === "approve") confirmThen("So'rov tasdiqlansinmi? Mahsulot omborda rezerv qilinadi.", () => run("approve", { items: quantities(), comment }));
    if (mode === "receive") {
      const differs = sentLines.some((line) => Number(line.quantity) !== line.item?.approved_quantity);
      const question = differs
        ? "Kelgan son jo'natilganidan farq qiladi. Farq Super Adminga yuboriladi. Davom etilsinmi?"
        : "Mahsulotlar qabul qilinsinmi? Ular omboringiz qoldig'iga qo'shiladi.";
      confirmThen(question, () => run("receive", { items: quantities(), comment }));
    }
  }

  const showAvailable = ["draft", "pending"].includes(transfer.status) && lines.some((line) => line.available != null);
  const showApproved = transfer.items.some((item) => item.approved_quantity !== null);
  const received = transfer.status === "received";
  const showCost = wasSent && transfer.items.some((item) => item.cost != null);
  const head = [
    "Mahsulot",
    ...(showAvailable ? ["Jo'natuvchida bor"] : []),
    // Telefonda sanash maydoni ekranga sig'ishi uchun qabulda bu ustun yashiriladi.
    ...(mode === "receive" ? [] : ["So'ralgan"]),
    ...(mode === "approve" ? ["Tasdiqlash"] : []),
    ...(showApproved ? [wasSent ? "Jo'natilgan" : "Tasdiqlangan"] : []),
    ...(mode === "receive" || received ? ["Kelgan"] : []),
    ...(received ? ["Farq"] : []),
    ...(showCost ? ["Tannarx"] : []),
    ...(draft ? [<span key="x" className="sr-only">Amallar</span>] : []),
  ];
  const status = transferStatuses[transfer.status];
  const busy = action.isPending;

  return (
    <>
      <form method="post" onSubmit={submit}>
        <PageHeader
          title={`Ko'chirish ${transfer.number}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {draft && dirty && <span role="status" className="text-sm text-accent">Saqlanmagan o&apos;zgarishlar bor</span>}
              {can("cancel") && <Button variant="ghost" disabled={busy} onClick={() => setAsking("cancel")}>Bekor qilish</Button>}
              {can("reject") && <Button variant="secondary" disabled={busy} onClick={() => setAsking("reject")}>Rad etish</Button>}
              {draft && <Button type="submit" variant="secondary" loading={busy}>Saqlash</Button>}
              {can("submit") && (
                <Button
                  loading={busy}
                  disabled={!lines.length}
                  onClick={(event) => {
                    if (!event.currentTarget.form?.reportValidity()) return;
                    action.mutate(async () => {
                      if (dirty) await save();
                      setDirty(false);
                      return post("submit");
                    });
                  }}
                >
                  Tasdiqqa yuborish
                </Button>
              )}
              {can("approve") && <Button type="submit" loading={busy}>Tasdiqlash</Button>}
              {can("prepare") && <Button variant="secondary" loading={busy} onClick={() => run("prepare")}>Tayyorlashni boshlash</Button>}
              {can("send") && (
                <Button loading={busy} onClick={() => confirmThen("Mahsulot yo'lga chiqdimi? U ombor qoldig'idan chiqariladi, keyin bekor qilib bo'lmaydi.", () => run("send"))}>Jo&apos;natish</Button>
              )}
              {mode === "receive" && <Button type="submit" loading={busy}>Qabul qilish</Button>}
            </div>
          }
        />
        <div className="space-y-5">
          {action.error && <Alert>{error?.field("items") ?? action.error.message}</Alert>}
          <TransferStepper status={transfer.status} />
          <section className="glass rounded-card p-6">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
              <Info label="Holati"><Badge tone={status.tone}>{status.label}</Badge></Info>
              <Info label="Qayerdan">{transfer.source_name}</Info>
              <Info label="Qayerga">{transfer.destination_name}</Info>
              <Info label="Yaratdi">{transfer.created_by_name}</Info>
              {!draft && transfer.note && <Info label="Izoh">{transfer.note}</Info>}
            </dl>
            {draft && (
              <div className="mt-5 border-t border-line pt-5">
                <TextArea label="Izoh" rows={2} maxLength={2000} value={note} onChange={(e) => { setNote(e.target.value); setDirty(true); }} />
              </div>
            )}
          </section>

          {draft && (
            <VariantPicker
              onPick={(variant) => {
                const present = lines.find((line) => line.variant === variant.id);
                if (present) setQuantity(variant.id, String(Number(present.quantity || 0) + 1));
                else change([...lines, { variant: variant.id, variant_name: variant.display_name, sku: variant.sku, available: null, quantity: "1" }]);
              }}
            />
          )}

          {lines.length ? (
            <Table head={head}>
              {lines.map((line) => {
                const { item } = line;
                const input = (label: string, max?: number) => (
                  <Cell editable required min={draft ? 1 : 0} max={max} label={`${line.variant_name}: ${label}`} value={line.quantity} onChange={(quantity) => setQuantity(line.variant, quantity)} />
                );
                return (
                  <tr key={line.variant}>
                    <td className="min-w-32 sm:min-w-48"><span className="font-semibold">{line.variant_name}</span><span className="block text-muted">{line.sku}</span></td>
                    {showAvailable && <td className={`tabular-nums ${line.available !== null && line.available < Number(line.quantity) ? "font-bold text-danger" : ""}`}>{line.available ?? "Saqlangach chiqadi"}</td>}
                    {mode !== "receive" && <td className={draft ? "w-36 min-w-28" : "tabular-nums"}>{draft ? input("miqdor") : item?.quantity}</td>}
                    {mode === "approve" && <td className="w-36 min-w-28">{input("tasdiqlash", item?.quantity)}</td>}
                    {showApproved && <td className="tabular-nums">{item?.approved_quantity}</td>}
                    {mode === "receive" && <td className="w-36 min-w-28">{item?.approved_quantity ? input("kelgan") : ""}</td>}
                    {received && <td className="tabular-nums">{item?.received_quantity}</td>}
                    {received && (
                      <td className="min-w-52">
                        {item && <Difference item={item} canResolve={can("resolve")} busy={busy} onResolve={(resolution) => run("resolve", { item: item.id, resolution })} />}
                      </td>
                    )}
                    {showCost && <td className="whitespace-nowrap tabular-nums">{item?.cost != null && formatMoney(item.cost)}</td>}
                    {draft && (
                      <td className="w-12"><Button variant="ghost" icon aria-label={`${line.variant_name}: qatorni olib tashlash`} onClick={() => change(lines.filter((other) => other.variant !== line.variant))}><Trash2 size={16} /></Button></td>
                    )}
                  </tr>
                );
              })}
            </Table>
          ) : (
            <p className="glass rounded-card p-8 text-center text-muted">{draft ? "Yuqoridagi qidiruvdan mahsulot qo'shing." : "Mahsulot yo'q."}</p>
          )}
          {mode === "receive" && <p className="text-sm text-muted">Mahsulotni sanab, amalda kelgan sonini kiriting. Kelmagan bo&apos;lsa 0 yozing.</p>}
          {mode === "approve" && <p className="text-sm text-muted">Kamroq son yozib qisman tasdiqlash mumkin. 0 yozilgan mahsulot jo&apos;natilmaydi.</p>}
          {(mode === "approve" || mode === "receive") && <TextField label="Izoh" maxLength={400} value={comment} onChange={(e) => setComment(e.target.value)} />}

          <section className="glass rounded-card p-6">
            <h2 className="text-lg font-bold">Tarix</h2>
            <ol className="mt-3 space-y-2 text-sm">
              {transfer.events.map((event) => (
                <li key={event.id} className="flex flex-wrap gap-x-3">
                  <time dateTime={event.created_at} className="text-muted tabular-nums">{formatDateTime(event.created_at)}</time>
                  <span className="font-semibold">{eventLabels[event.action] ?? event.action}</span>
                  <span>{event.actor_name}</span>
                  {event.comment && <span className="basis-full text-muted">{event.comment}</span>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </form>
      {asking && (
        <CommentDialog
          kind={asking}
          onClose={() => setAsking(null)}
          onSubmit={(text) => {
            setAsking(null);
            run(asking, { comment: text });
          }}
        />
      )}
    </>
  );
}

function Difference({ item, canResolve, busy, onResolve }: { item: TransferItem; canResolve: boolean; busy: boolean; onResolve: (resolution: TransferResolution) => void }) {
  if (!item.difference) return <span className="text-muted">Yo&apos;q</span>;
  const shortage = item.difference < 0;
  const ask = (resolution: TransferResolution, question: string) => confirmThen(question, () => onResolve(resolution));
  return (
    <>
      <b className={`tabular-nums ${shortage ? "text-danger" : "text-accent"}`}>{shortage ? item.difference : `+${item.difference}`}</b>
      {item.resolution && (
        <span className="block text-muted">
          {resolutionLabels[item.resolution]}{item.loss_cost != null && `: ${formatMoney(item.loss_cost)}`}
        </span>
      )}
      {!item.resolution && !canResolve && <span className="block text-muted">Super Admin qarori kutilmoqda</span>}
      {!item.resolution && canResolve && (
        <span className="mt-1.5 flex flex-wrap gap-2">
          {shortage ? (
            <Button variant="secondary" disabled={busy} onClick={() => ask("loss", "Yetishmagan mahsulot zararga yozilsinmi?")}>Zararga yozish</Button>
          ) : (
            <Button variant="secondary" disabled={busy} onClick={() => ask("accept", "Ortiqcha mahsulot jo'natuvchi qoldig'idan qabul qiluvchiga o'tkazilsinmi?")}>Qabul qilish</Button>
          )}
          <Button variant="secondary" disabled={busy} onClick={() => ask("return", "Mahsulot jo'natuvchi omborda hisoblansinmi?")}>Jo&apos;natuvchiga qaytarish</Button>
        </span>
      )}
    </>
  );
}

function TransferStepper({ status }: { status: TransferStatus }) {
  if (status === "rejected" || status === "cancelled") return null;
  const steps: { key: TransferStatus[]; label: string }[] = [
    { key: ["draft"], label: "Qoralama" },
    { key: ["pending"], label: "So'rov yuborildi" },
    { key: ["approved", "preparing"], label: "Tasdiqlandi" },
    { key: ["in_transit"], label: "Yo'lda" },
    { key: ["received"], label: "Qabul qilindi" },
  ];
  const current = steps.findIndex((step) => step.key.includes(status));
  return (
    <ol className="glass grid grid-cols-5 gap-2 rounded-panel p-3.5 text-center text-xs">
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={step.label} className="flex flex-col items-center gap-1.5">
            <span
              className={`grid size-7 place-items-center rounded-full text-xs font-extrabold tabular-nums transition-colors ${
                done
                  ? "bg-success text-white"
                  : active
                    ? "bg-brand text-white shadow-brand"
                    : "bg-subtle text-muted"
              }`}
            >
              {done ? "✓" : index + 1}
            </span>
            <span className={`leading-tight ${active ? "font-extrabold text-ink" : done ? "font-semibold text-success" : "text-muted"}`}>
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function CommentDialog({ kind, onClose, onSubmit }: { kind: "reject" | "cancel"; onClose: () => void; onSubmit: (text: string) => void }) {
  const [text, setText] = useState("");
  const required = kind === "reject";
  const title = required ? "So'rovni rad etish" : "Ko'chirishni bekor qilish";
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-4">
        <TextField label={required ? "Sabab" : "Sabab (ixtiyoriy)"} maxLength={400} value={text} onChange={(event) => setText(event.target.value)} autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Yopish</Button>
          <Button disabled={required && !text.trim()} onClick={() => onSubmit(text.trim())}>{required ? "Rad etish" : "Bekor qilish"}</Button>
        </div>
      </div>
    </Modal>
  );
}
