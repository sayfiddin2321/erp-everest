"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Download, FileSpreadsheet, Minus, Paperclip, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { useParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Alert, Badge, Button, DataState, Modal, PageHeader, SelectField, Table, TextArea, TextField } from "@/components/ui";
import { confirmThen } from "@/components/ui/confirm";
import { toast } from "@/components/ui/controls";
import { useAuth, useCan } from "@/features/auth/auth-provider";
import { api, ApiError, download, upload } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney, today } from "@/lib/format";
import type { DocumentItem, StockDocument } from "@/types/api";

import { type DocumentKind, documentKinds, reasons, statuses } from "./kinds";
import { useSuppliers } from "./use-warehouses";
import { VariantPicker } from "./variant-picker";

export function DocumentPage({ kind }: { kind: DocumentKind }) {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({
    queryKey: ["document", kind, id],
    queryFn: () => api<StockDocument>(`${documentKinds[kind].api}/${id}/`),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return (
    <DataState query={query}>
      {query.data && <Editor key={`${id}-${query.dataUpdatedAt}`} kind={kind} document={query.data} />}
    </DataState>
  );
}

type Line = Pick<DocumentItem, "variant" | "variant_name" | "sku" | "expected" | "landed_cost" | "cost"> & {
  quantity: string;
  price: string;
  actual: string;
};

const toLine = (item: DocumentItem): Line => ({
  ...item,
  quantity: String(item.quantity ?? ""),
  price: item.unit_price == null ? "" : String(Number(item.unit_price)),
  actual: item.actual == null ? "" : String(item.actual),
});

function Editor({ kind, document }: { kind: DocumentKind; document: StockDocument }) {
  const queryClient = useQueryClient();
  const isAdmin = useAuth().user?.role === "super_admin";
  const seesCost = useCan("cost.view");
  const draft = document.status === "draft";
  const suppliers = useSuppliers(kind === "purchases" && draft);
  const path = `${documentKinds[kind].api}/${document.id}/`;
  const [lines, setLines] = useState(() => document.items.map(toLine));
  const [head, setHead] = useState({
    note: document.note,
    supplier: String(document.supplier ?? ""),
    date: document.date ?? "",
    transport_cost: String(Number(document.transport_cost ?? 0)),
    other_cost: String(Number(document.other_cost ?? 0)),
    reason: document.reason ?? "",
  });
  const [dirty, setDirty] = useState(false);
  const [reversing, setReversing] = useState(false);
  const [importing, setImporting] = useState(false);

  const changeHead = (change: Partial<typeof head>) => {
    setHead({ ...head, ...change });
    setDirty(true);
  };
  const changeLines = (next: Line[]) => {
    setLines(next);
    setDirty(true);
  };
  const changeLine = (variant: number, change: Partial<Line>) =>
    changeLines(lines.map((line) => (line.variant === variant ? { ...line, ...change } : line)));

  const save = () => {
    const items = lines.map((line) => ({
      variant: line.variant,
      ...(kind === "counts" ? { actual: line.actual === "" ? null : Number(line.actual) } : { quantity: Number(line.quantity) }),
      ...(kind === "purchases" && seesCost && { unit_price: line.price === "" ? null : line.price }),
    }));
    const body = {
      note: head.note,
      items,
      ...(kind === "purchases" && { supplier: Number(head.supplier), date: head.date }),
      ...(kind === "purchases" && seesCost && { transport_cost: head.transport_cost || 0, other_cost: head.other_cost || 0 }),
      ...(kind === "writeoffs" && { reason: head.reason }),
    };
    return api(path, { method: "PATCH", body });
  };

  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => {
      for (const key of ["document", "documents", "stock", "audit"]) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const run = (name: string) =>
    action.mutate(async () => {
      if (dirty && name === "confirm") await save();
      setDirty(false);
      await api(`${path}${name}/`, { method: "POST" });
      if (name === "confirm") toast("Hujjat tasdiqlandi");
      if (name === "cancel") toast("Qoralama bekor qilindi");
    });
  const error = action.error instanceof ApiError ? action.error : null;
  const canConfirm = { purchases: seesCost, writeoffs: true, counts: isAdmin }[kind];
  const status = statuses[document.status];

  const goods = lines.reduce((sum, line) => sum + Number(line.price || 0) * Number(line.quantity || 0), 0);
  const total = goods + Number(head.transport_cost || 0) + Number(head.other_cost || 0);
  const costHead = !seesCost ? [] : kind === "purchases" ? ["Birlik narxi, so'm", draft ? "Summa" : "To'liq tannarx"] : draft ? [] : ["Tannarx"];
  const columns = [
    "Mahsulot",
    ...(kind === "counts" ? ["Tizimda", "Sanaldi", "Farq"] : ["Miqdor"]),
    ...costHead,
    ...(draft ? [<span key="x" className="sr-only">Amallar</span>] : []),
  ];

  function submit(event: FormEvent) {
    event.preventDefault();
    action.mutate(async () => {
      await save();
      setDirty(false);
      toast("Qoralama saqlandi");
    });
  }

  return (
    <>
      <form method="post" onSubmit={submit}>
        <PageHeader
          title={`${documentKinds[kind].title} ${document.number}`}
          subtitle={`${document.warehouse_name} • ${document.created_by_name}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {draft && dirty && <Badge tone="gold" dot>Saqlanmagan</Badge>}
              {draft && (
                <>
                  <Button variant="ghost" className="rounded-full" disabled={action.isPending} onClick={() => confirmThen("Qoralama bekor qilinsinmi?", () => run("cancel"))}>
                    Bekor qilish
                  </Button>
                  <Button type="submit" variant="secondary" className="rounded-full" loading={action.isPending}>
                    Saqlash
                  </Button>
                  {canConfirm && (
                    <Button
                      className="rounded-full px-5"
                      loading={action.isPending}
                      disabled={!lines.length}
                      onClick={(event) => {
                        if (event.currentTarget.form?.reportValidity()) confirmThen("Tasdiqlansinmi? Keyin tahrirlab bo'lmaydi, faqat storno qilinadi.", () => run("confirm"));
                      }}
                    >
                      <Check size={16} aria-hidden /> Tasdiqlash
                    </Button>
                  )}
                </>
              )}
              {document.status === "confirmed" && isAdmin && (
                <Button variant="secondary" className="rounded-full" onClick={() => setReversing(true)}>Storno qilish</Button>
              )}
            </div>
          }
        />
        <div className="space-y-5">
          {action.error && <Alert>{error?.field("items") ?? action.error.message}</Alert>}

          {/* Draft rejimida mahsulot qidirish eng tepada turadi: skanerlash va qo'shish 1 soniyada */}
          {draft && (
            <div className="glass flex flex-wrap items-end gap-3 rounded-panel p-4 sm:p-5">
              <div className="min-w-0 flex-1 basis-72">
                <VariantPicker
                  onPick={(variant) => {
                    const present = lines.find((line) => line.variant === variant.id);
                    if (present) {
                      const field = kind === "counts" ? "actual" : "quantity";
                      changeLine(variant.id, { [field]: String(Number(present[field] || 0) + 1) });
                    } else {
                      changeLines([...lines, { variant: variant.id, variant_name: variant.display_name, sku: variant.sku, quantity: "1", price: "", actual: kind === "counts" ? "1" : "" }]);
                    }
                  }}
                />
              </div>
              {kind === "purchases" && (
                <Button variant="secondary" className="rounded-full" disabled={dirty || action.isPending} title={dirty ? "Avval saqlang" : undefined} onClick={() => setImporting(true)}>
                  <FileSpreadsheet size={16} aria-hidden /> Excel dan yuklash
                </Button>
              )}
              {kind === "counts" && (
                <Button variant="secondary" className="rounded-full" disabled={dirty || action.isPending} title={dirty ? "Avval saqlang" : undefined} onClick={() => run("refresh")}>
                  <RefreshCw size={17} /> Qoldiqni yangilash
                </Button>
              )}
            </div>
          )}

          {lines.length ? (
            <Table head={columns}>
              {lines.map((line) => {
                const difference = line.actual === "" || line.expected === undefined ? null : Number(line.actual) - line.expected;
                const qtyVal = Number(line.quantity || 0);
                return (
                  <tr key={line.variant}>
                    <td className="min-w-44">
                      <span className="font-bold">{line.variant_name}</span>
                      <span className="block text-xs text-muted">{line.sku}</span>
                    </td>
                    {kind === "counts" ? (
                      <>
                        <td className="tabular-nums">{line.expected ?? "Saqlangach chiqadi"}</td>
                        <td className="w-36 min-w-28"><Cell editable={draft} label={`${line.variant_name}: sanaldi`} value={line.actual} min={0} onChange={(actual) => changeLine(line.variant, { actual })} /></td>
                        <td className={`font-bold tabular-nums ${difference ? (difference > 0 ? "text-success" : "text-danger") : ""}`}>{difference === null ? "" : difference > 0 ? `+${difference}` : difference}</td>
                      </>
                    ) : (
                      <td className="w-40 min-w-36">
                        {draft ? (
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" icon className="size-9 rounded-full" aria-label="Kamaytirish" disabled={qtyVal <= 1} onClick={() => changeLine(line.variant, { quantity: String(Math.max(1, qtyVal - 1)) })}>
                              <Minus size={14} />
                            </Button>
                            <div className="w-18">
                              <Cell editable required label={`${line.variant_name}: miqdor`} value={line.quantity} min={1} onChange={(quantity) => changeLine(line.variant, { quantity })} />
                            </div>
                            <Button variant="ghost" icon className="size-9 rounded-full" aria-label="Ko'paytirish" onClick={() => changeLine(line.variant, { quantity: String(qtyVal + 1) })}>
                              <Plus size={14} />
                            </Button>
                          </div>
                        ) : (
                          <span className="font-bold tabular-nums">{line.quantity}</span>
                        )}
                      </td>
                    )}
                    {kind === "purchases" && seesCost && (
                      <>
                        <td className="w-48 min-w-36">
                          {draft ? (
                            <Cell editable step="any" label={`${line.variant_name}: birlik narxi`} value={line.price} min={0} onChange={(price) => changeLine(line.variant, { price })} />
                          ) : (
                            <span className="tabular-nums">{formatMoney(line.price)}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap font-bold tabular-nums">{formatMoney(draft ? Number(line.price || 0) * Number(line.quantity || 0) : (line.landed_cost ?? 0))}</td>
                      </>
                    )}
                    {kind !== "purchases" && seesCost && !draft && <td className="whitespace-nowrap tabular-nums">{line.cost == null ? "" : formatMoney(line.cost)}</td>}
                    {draft && (
                      <td className="w-12">
                        <Button variant="ghost" icon className="size-9 rounded-full text-muted hover:bg-danger-soft hover:text-danger" aria-label={`${line.variant_name}: qatorni olib tashlash`} onClick={() => changeLines(lines.filter((other) => other.variant !== line.variant))}>
                          <Trash2 size={16} />
                        </Button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </Table>
          ) : (
            <p className="glass rounded-panel p-8 text-center text-sm text-muted">
              {kind === "counts" ? "Bu omborda mahsulot yo'q. Topilganini yuqoridan qo'shing." : "Yuqoridagi qidiruvdan mahsulot qo'shing yoki shtrix-kodni skanerlang."}
            </p>
          )}

          {kind === "purchases" && seesCost && (
            <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-panel px-5 py-4">
              <span className="text-sm font-semibold text-muted">{lines.length} xil mahsulot</span>
              <p className="text-xl font-extrabold tabular-nums">Jami: {formatMoney(total)}</p>
            </div>
          )}

          {/* Hujjat ma'lumotlari va qo'shimcha xarajatlar */}
          <section className="glass rounded-panel p-5 sm:p-6">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
              <Info label="Holati"><Badge tone={status.tone} dot>{status.label}</Badge></Info>
              <Info label="Ombor">{document.warehouse_name}</Info>
              <Info label="Yaratdi">{document.created_by_name}, {formatDateTime(document.created_at)}</Info>
              {document.confirmed_at && <Info label="Tasdiqladi">{document.confirmed_by_name}, {formatDateTime(document.confirmed_at)}</Info>}
              {document.reversed_at && <Info label="Storno qildi">{document.reversed_by_name}, {formatDateTime(document.reversed_at)}. Sabab: {document.reversal_reason}</Info>}
              {kind === "counts" && <Info label="Kategoriya">{document.category_name ?? "Butun ombor"}</Info>}
              {!draft && document.supplier_name && <Info label="Yetkazib beruvchi">{document.supplier_name}</Info>}
              {!draft && document.date && <Info label="Kelgan sana">{formatDate(document.date)}</Info>}
              {!draft && document.reason && <Info label="Sabab">{reasons[document.reason]}</Info>}
              {!draft && document.transport_cost !== undefined && <Info label="Transport">{formatMoney(document.transport_cost)}</Info>}
              {!draft && document.other_cost !== undefined && <Info label="Boshqa xarajat">{formatMoney(document.other_cost)}</Info>}
              {!draft && document.note && <Info label="Izoh">{document.note}</Info>}
            </dl>

            {draft && (
              <details open={Boolean(head.note || Number(head.transport_cost) > 0 || Number(head.other_cost) > 0)} className="group mt-5 rounded-card border border-line/80 bg-canvas/50 px-4 py-3">
                <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-extrabold tracking-wide text-muted uppercase">
                  <span>Hujjat rekvizitlari (Yetkazib beruvchi, Sana, Transport, Izoh)</span>
                  <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-4 grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {kind === "purchases" && (
                    <>
                      <SelectField label="Yetkazib beruvchi" required value={head.supplier} onChange={(e) => changeHead({ supplier: e.target.value })} error={error?.field("supplier")}>
                        {!suppliers.data?.some((s) => String(s.id) === head.supplier) && <option value={head.supplier}>{document.supplier_name}</option>}
                        {suppliers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </SelectField>
                      <TextField label="Kelgan sana" type="date" required max={today()} value={head.date} onChange={(e) => changeHead({ date: e.target.value })} error={error?.field("date")} />
                      {seesCost && (
                        <>
                          <TextField label="Transport, so'm" type="number" min={0} step="any" value={head.transport_cost} onChange={(e) => changeHead({ transport_cost: e.target.value })} hint="Tannarxga taqsimlanadi" />
                          <TextField label="Boshqa xarajat, so'm" type="number" min={0} step="any" value={head.other_cost} onChange={(e) => changeHead({ other_cost: e.target.value })} hint="Tannarxga taqsimlanadi" />
                        </>
                      )}
                    </>
                  )}
                  {kind === "writeoffs" && (
                    <SelectField label="Sabab" value={head.reason} onChange={(e) => changeHead({ reason: e.target.value })}>
                      {Object.entries(reasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </SelectField>
                  )}
                  <div className="sm:col-span-2 xl:col-span-4">
                    <TextArea label="Izoh" rows={2} maxLength={2000} value={head.note} onChange={(e) => changeHead({ note: e.target.value })} />
                  </div>
                </div>
              </details>
            )}
          </section>

          {draft && !canConfirm && (
            <p className="text-xs font-medium text-muted">
              {kind === "counts" ? "Sanab bo'lgach saqlang, farqni Super Admin tasdiqlaydi." : "Miqdorlarni saqlang, narxni kiritish va tasdiqlashni ruxsati bor xodim qiladi."}
            </p>
          )}
          {document.attachments && <Attachments document={document} path={path} dirty={dirty} canOpen={seesCost} />}
        </div>
      </form>
      {reversing && (
        <ReverseDialog
          onClose={() => setReversing(false)}
          onSubmit={(reason) => {
            setReversing(false);
            action.mutate(() => api(`${path}reverse/`, { method: "POST", body: { reason } }));
          }}
        />
      )}
      {importing && kind === "purchases" && (
        <PurchaseImportModal
          documentId={document.id}
          seesCost={seesCost}
          onClose={() => setImporting(false)}
          onDone={() => {
            setImporting(false);
            for (const key of ["document", "documents"]) queryClient.invalidateQueries({ queryKey: [key] });
          }}
        />
      )}
    </>
  );
}

function PurchaseImportModal({
  documentId,
  seesCost,
  onClose,
  onDone,
}: {
  documentId: number;
  seesCost: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const send = useMutation({
    mutationFn: (file: File) => upload(`purchases/${documentId}/import-items/`, file),
    onSuccess: () => {
      toast("Mahsulotlar Kirim hujjatiga qo'shildi");
      onDone();
    },
  });
  const errors = (() => {
    if (!(send.error instanceof ApiError)) return send.error ? [send.error.message] : [];
    const field = send.error.fields.file;
    return Array.isArray(field) ? field.map(String) : [send.error.detail];
  })();

  return (
    <Modal title="Kirim uchun Excel / CSV yuklash" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-canvas/65 p-4">
          <div>
            <b className="block font-extrabold">1. Namuna faylni yuklab oling</b>
            <span className="text-xs text-muted">SKU yoki shtrix-kod, miqdor va kelish narxini yozib yuklang.</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="rounded-full"
            loading={downloading}
            onClick={async () => {
              setDownloading(true);
              try {
                await download("purchases/import-template/", "kirim_namuna.xlsx");
              } finally {
                setDownloading(false);
              }
            }}
          >
            <Download size={14} aria-hidden /> Namuna (.xlsx)
          </Button>
        </div>

        <div className="overflow-x-auto rounded-card border border-line">
          <table className="w-full text-left text-xs [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
            <thead className="border-b border-line bg-canvas text-[0.7rem] font-bold text-muted uppercase">
              <tr>
                <th>SKU yoki Shtrix-kod *</th>
                <th>Miqdor *</th>
                {seesCost && <th>Kelish narxi (so&apos;m)</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70 tabular-nums">
              <tr><td className="font-semibold">MB-000001</td><td>5</td>{seesCost && <td>2400000</td>}</tr>
              <tr><td className="font-semibold">MB-000002</td><td>10</td>{seesCost && <td>1150000</td>}</tr>
            </tbody>
          </table>
        </div>

        <label className={`flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-line bg-canvas/50 p-5 text-center transition-colors hover:border-brand ${send.isPending ? "pointer-events-none opacity-60" : ""}`}>
          <span className="grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent"><FileSpreadsheet size={22} aria-hidden /></span>
          <span className="font-bold">{send.isPending ? "Yuklanmoqda..." : "Excel (.xlsx) yoki CSV faylni tanlang"}</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-1.5 text-xs font-bold text-white"><Upload size={13} aria-hidden /> Fayl tanlash</span>
          <input
            type="file"
            accept=".xlsx,.csv"
            className="sr-only"
            disabled={send.isPending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) send.mutate(file);
            }}
          />
        </label>

        {errors.length > 0 && (
          <Alert>
            <ul className="list-disc space-y-0.5 pl-4 text-xs">
              {errors.map((m, i) => <li key={i}>{m}</li>)}
            </ul>
          </Alert>
        )}

        <div className="flex justify-end">
          <Button variant="secondary" className="rounded-full" onClick={onClose}>Yopish</Button>
        </div>
      </div>
    </Modal>
  );
}

export function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs font-semibold text-muted">{label}</dt><dd className="mt-0.5 font-bold">{children}</dd></div>;
}

export function Cell({ editable, label, value, onChange, step = 1, ...props }: { editable: boolean; label: string; value: string; min: number; max?: number; step?: number | "any"; required?: boolean; onChange: (value: string) => void }) {
  if (!editable) return <span className="tabular-nums">{value}</span>;
  return <input {...props} type="number" step={step} inputMode={step === "any" ? "decimal" : "numeric"} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className="control min-h-9 px-2.5 text-center tabular-nums" />;
}

export function ReverseDialog({ text = "Qoldiq hujjatdan oldingi holatga qaytadi. Hujjat va harakatlar tarixda qoladi.", onClose, onSubmit }: { text?: string; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Modal title="Storno qilish" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">{text}</p>
        <TextField label="Sabab" maxLength={255} value={reason} onChange={(event) => setReason(event.target.value)} autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Yopish</Button>
          <Button disabled={!reason.trim()} onClick={() => onSubmit(reason.trim())}>Storno qilish</Button>
        </div>
      </div>
    </Modal>
  );
}

function Attachments({ document, path, dirty, canOpen }: { document: StockDocument; path: string; dirty: boolean; canOpen: boolean }) {
  const queryClient = useQueryClient();
  const action = useMutation({
    mutationFn: ({ run }: { run: () => Promise<unknown>; reload?: boolean }) => run(),
    onSuccess: (_, { reload }) => reload && queryClient.invalidateQueries({ queryKey: ["document"] }),
  });
  const message = action.error instanceof ApiError ? (action.error.field("file") ?? action.error.message) : null;
  const locked = dirty || action.isPending;
  return (
    <section className="glass rounded-panel p-5 sm:p-6">
      <h2 className="text-base font-extrabold">Ilova fayllari</h2>
      {message && <div className="mt-3"><Alert>{message}</Alert></div>}
      <ul className="mt-2">
        {document.attachments?.map((file) => (
          <li key={file.id} className="flex min-h-11 items-center gap-2 text-sm">
            <Paperclip size={16} className="shrink-0 text-muted" />
            {canOpen ? <button type="button" className="truncate font-semibold hover:text-accent" onClick={() => action.mutate({ run: () => download(`${path}attachments/${file.id}/`, file.name) })}>{file.name}</button> : <span className="truncate">{file.name}</span>}
            {document.status === "draft" && (
              <Button variant="ghost" icon disabled={locked} aria-label={`${file.name}: o'chirish`} onClick={() => confirmThen("Fayl o'chirilsinmi?", () => action.mutate({ reload: true, run: () => api(`${path}attachments/${file.id}/`, { method: "DELETE" }) }))}><Trash2 size={16} /></Button>
            )}
          </li>
        ))}
      </ul>
      <label className={`mt-2 inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-xs font-bold focus-within:outline-2 focus-within:outline-accent ${locked ? "opacity-55" : "cursor-pointer hover:border-edge hover:bg-subtle"}`}>
        <Upload size={15} /> Fayl yuklash
        <input
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          className="sr-only"
          disabled={locked}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) action.mutate({ reload: true, run: () => upload(`${path}attachments/`, file) });
          }}
        />
      </label>
      <p className="mt-2 text-xs text-muted">{dirty ? "Fayl yuklashdan oldin hujjatni saqlang." : "PDF, JPG yoki PNG, 10 MB gacha."}</p>
    </section>
  );
}
