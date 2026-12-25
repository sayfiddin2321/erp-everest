"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { useState } from "react";

import { Alert, Button, Modal } from "@/components/ui";
import { toast } from "@/components/ui/controls";
import { ApiError, download, upload } from "@/lib/api";

interface ImportResult {
  created_products: number;
  created_variants: number;
  updated_variants: number;
  categories_created: number;
  total_rows: number;
}

const sampleRows = [
  ["Rahbar stoli Executive", "Rahbar stollari", "4500000", "3990000", "Yong'oq", "MDF / Shpon", "EV-DESK-001", "Everest"],
  ["Rahbar stoli Executive", "Rahbar stollari", "4500000", "3990000", "Qora eman", "MDF / Shpon", "EV-DESK-002", "Everest"],
  ["Ofis kreslosi Pro", "Ofis kreslolari", "1990000", "", "Qora", "Eko-charm", "EV-CHR-001", "Everest"],
];

export function ProductImportModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [downloading, setDownloading] = useState(false);

  const send = useMutation({
    mutationFn: (file: File) => upload<ImportResult>("products/import/", file),
    onSuccess: (data) => {
      setResult(data);
      for (const key of ["products", "categories", "brands", "stock"]) queryClient.invalidateQueries({ queryKey: [key] });
      toast(`Import yakunlandi: ${data.total_rows} qator qayta ishlandi`);
    },
  });

  const errorList = (() => {
    if (!(send.error instanceof ApiError)) return send.error ? [send.error.message] : [];
    const field = send.error.fields.file;
    if (Array.isArray(field)) return field.map(String);
    return [send.error.detail];
  })();

  async function downloadTemplate() {
    setDownloading(true);
    try {
      await download("products/import-template/", "mahsulotlar_namuna.xlsx");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Modal title="Mahsulotlarni Excel / CSV dan import qilish" onClose={onClose}>
      <div className="space-y-5 text-sm">
        {/* 1-qadam: Namuna faylni yuklash */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-canvas/65 p-4">
          <div className="min-w-0">
            <b className="block font-extrabold">1-qadam: Tayyor namuna faylni yuklab oling</b>
            <span className="text-xs text-muted">Ustunlar va namuna qatorlar tayyorlangan. O&apos;sha faylni to&apos;ldirib yuklang.</span>
          </div>
          <Button variant="secondary" size="sm" className="rounded-full" loading={downloading} onClick={downloadTemplate}>
            <Download size={15} aria-hidden /> Namuna (.xlsx)
          </Button>
        </div>

        {/* 2-qadam: Ekranda ko'rinadigan namuna jadval */}
        <div>
          <p className="mb-2 text-xs font-extrabold tracking-wider text-muted uppercase">2-qadam: Jadval tuzilishi namunasi</p>
          <div className="overflow-x-auto rounded-card border border-line">
            <table className="w-full text-left text-xs [&_td]:px-2.5 [&_td]:py-2 [&_th]:px-2.5 [&_th]:py-2">
              <thead className="border-b border-line bg-canvas text-[0.7rem] font-bold text-muted uppercase">
                <tr>
                  <th>Nomi *</th>
                  <th>Kategoriya *</th>
                  <th>Tavsiya narx *</th>
                  <th>Onlayn narx</th>
                  <th>Rang</th>
                  <th>Material</th>
                  <th>SKU</th>
                  <th>Brend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {sampleRows.map((row, idx) => (
                  <tr key={idx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className={`whitespace-nowrap ${cIdx === 0 ? "font-semibold" : cIdx === 2 || cIdx === 3 ? "tabular-nums" : "text-muted"}`}>
                        {cell || "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="mt-2.5 space-y-1 text-xs text-muted">
            <li>• <b className="text-ink">* Majburiy ustunlar:</b> Nomi, Kategoriya va Tavsiya narx (faqat raqam).</li>
            <li>• <b className="text-ink">Bir nechta rang:</b> bir xil Nomi va Kategoriya yozilsa, bitta mahsulotning variantlari bo&apos;lib qo&apos;shiladi.</li>
            <li>• <b className="text-ink">Narx yangilash:</b> mavjud SKU kiritilsa, o&apos;sha variant yangilanadi; yo&apos;q kategoriya/brend o&apos;zi yaratiladi.</li>
          </ul>
        </div>

        {/* 3-qadam: Fayl yuklash */}
        <div>
          <p className="mb-2 text-xs font-extrabold tracking-wider text-muted uppercase">3-qadam: Faylni yuklang</p>
          <label className={`flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-line bg-canvas/50 p-6 text-center transition-colors hover:border-brand ${send.isPending ? "pointer-events-none opacity-60" : ""}`}>
            <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
              <FileSpreadsheet size={24} aria-hidden />
            </span>
            <span className="font-bold text-ink">{send.isPending ? "Yuklanmoqda va tekshirilmoqda..." : "Excel (.xlsx) yoki CSV faylni tanlang"}</span>
            <span className="text-xs text-muted">10 MB gacha • 2 000 qatorgacha • Xato bo&apos;lsa hech narsa buzilmaydi</span>
            <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-xs font-bold text-white">
              <Upload size={14} aria-hidden /> Fayl tanlash
            </span>
            <input
              type="file"
              accept=".xlsx,.csv"
              className="sr-only"
              disabled={send.isPending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) {
                  setResult(null);
                  send.mutate(file);
                }
              }}
            />
          </label>
        </div>

        {errorList.length > 0 && (
          <Alert>
            <span className="block font-bold">Import bajarilmadi — faylni tuzatib qayta yuklang:</span>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs">
              {errorList.map((msg, i) => <li key={i}>{msg}</li>)}
            </ul>
          </Alert>
        )}

        {result && (
          <div className="rounded-card border border-success/25 bg-success-soft p-4 text-success">
            <p className="flex items-center gap-2 font-extrabold">
              <CheckCircle2 size={18} aria-hidden /> Import muvaffaqiyatli yakunlandi!
            </p>
            <ul className="mt-2 grid grid-cols-2 gap-2 text-xs font-semibold tabular-nums">
              <li>Jami qatorlar: {result.total_rows}</li>
              <li>Yangi mahsulotlar: {result.created_products}</li>
              <li>Yangi variantlar: {result.created_variants}</li>
              <li>Yangilangan variantlar: {result.updated_variants}</li>
            </ul>
          </div>
        )}

        <div className="flex justify-end">
          <Button variant="secondary" className="rounded-full" onClick={onClose}>Yopish</Button>
        </div>
      </div>
    </Modal>
  );
}
