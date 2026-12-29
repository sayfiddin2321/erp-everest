"use client";

import { useQuery } from "@tanstack/react-query";
import { FileText, Printer, ReceiptText } from "lucide-react";
import { useState } from "react";

import { Button, Modal } from "@/components/ui";
import { methods } from "@/features/finance/money";
import { api } from "@/lib/api";
import { company, formatDate, formatDateTime, formatMoney } from "@/lib/format";
import type { SaleDetail } from "@/types/api";
import type { StoreInfo } from "@/types/store";

type Format = "thermal" | "a4";

function esc(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function buildPrintHtml(sale: SaleDetail, format: Format, info?: StoreInfo): string {
  const brand = `${company.toUpperCase()} MEBEL`;
  const when = formatDateTime(sale.completed_at ?? sale.created_at);
  const activePayments = sale.payments.filter((p) => !p.reversed_at);

  if (format === "thermal") {
    const itemsHtml = sale.items
      .map(
        (item, idx) => `
      <div class="item">
        <div class="name">${idx + 1}. ${esc(item.variant_name)}</div>
        <div class="row muted">
          <span>${item.quantity} × ${esc(formatMoney(item.unit_price))}</span>
          <b class="ink">${esc(formatMoney(item.total))}</b>
        </div>
      </div>`,
      )
      .join("");

    const payHtml = activePayments
      .map(
        (p) => `<div class="row"><span>${esc(methods[p.method])}</span><span>${esc(formatMoney(p.amount))}</span></div>`,
      )
      .join("");

    return `<!doctype html><html lang="uz"><head><meta charset="utf-8"/><title>Chek ${esc(sale.number)}</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: #111; font-size: 12px; width: 72mm; }
  .center { text-align: center; }
  .brand { font-size: 16px; font-weight: 800; letter-spacing: 0.04em; }
  .slogan { font-size: 10px; color: #555; margin-top: 2px; }
  .hr { border-top: 1px dashed #444; margin: 8px 0; }
  .row { display: flex; justify-content: space-between; gap: 8px; margin: 3px 0; }
  .muted { color: #555; font-size: 11px; }
  .ink { color: #111; }
  .item { margin: 6px 0; }
  .name { font-weight: 600; }
  .total { font-size: 15px; font-weight: 800; margin-top: 4px; }
</style></head><body>
  <div class="center">
    <div class="brand">${esc(brand)}</div>
    <div class="slogan">Sifat. Stil. Ishonch.</div>
    ${info?.phone ? `<div class="muted">${esc(info.phone)}</div>` : ""}
    ${info?.address ? `<div class="muted">${esc(info.address)}</div>` : ""}
  </div>
  <div class="hr"></div>
  <div class="row"><span>Chek raqami:</span><b>${esc(sale.number)}</b></div>
  <div class="row"><span>Sana:</span><span>${esc(when)}</span></div>
  <div class="row"><span>Do'kon:</span><span>${esc(sale.warehouse_name)}</span></div>
  <div class="row"><span>Sotuvchi:</span><span>${esc(sale.created_by_name)}</span></div>
  ${sale.customer_name ? `<div class="row"><span>Xaridor:</span><span>${esc(sale.customer_name)}</span></div>` : ""}
  <div class="hr"></div>
  ${itemsHtml}
  <div class="hr"></div>
  ${Number(sale.discount) > 0 ? `<div class="row"><span>Summa:</span><span>${esc(formatMoney(sale.subtotal))}</span></div><div class="row"><span>Chegirma:</span><span>−${esc(formatMoney(sale.discount))}</span></div>` : ""}
  ${Number(sale.service_fee) > 0 ? `<div class="row"><span>Yetkazib berish:</span><span>${esc(formatMoney(sale.service_fee))}</span></div>` : ""}
  <div class="row total"><span>JAMI:</span><span>${esc(formatMoney(sale.total))}</span></div>
  <div class="hr"></div>
  ${payHtml || `<div class="row"><span>To'langan:</span><span>${esc(formatMoney(sale.paid))}</span></div>`}
  ${Number(sale.debt) > 0 ? `<div class="row"><b>Qolgan qarz:</b><b>${esc(formatMoney(sale.debt))}</b></div>` : ""}
  ${Number(sale.debt) > 0 && sale.due_date ? `<div class="row muted"><span>Qarz muddati:</span><span>${esc(formatDate(sale.due_date))}</span></div>` : ""}
  <div class="hr"></div>
  <div class="center muted">Xaridingiz uchun rahmat!<br/>Yana kutib qolamiz.</div>
</body></html>`;
  }

  const rowsHtml = sale.items
    .map(
      (item, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td><b>${esc(item.variant_name)}</b><div class="sku">${esc(item.sku)}</div></td>
      <td class="num">${item.quantity} dona</td>
      <td class="num">${esc(formatMoney(item.unit_price))}</td>
      <td class="num"><b>${esc(formatMoney(item.total))}</b></td>
    </tr>`,
    )
    .join("");

  return `<!doctype html><html lang="uz"><head><meta charset="utf-8"/><title>Nakladnoy ${esc(sale.number)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: #18191d; font-size: 13px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e51d2a; padding-bottom: 12px; margin-bottom: 18px; }
  .brand { font-size: 22px; font-weight: 800; letter-spacing: 0.02em; }
  .slogan { color: #e51d2a; font-size: 11px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; margin-top: 2px; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 24px; background: #f6f6f8; border: 1px solid #e7e7eb; border-radius: 10px; padding: 14px; margin-bottom: 18px; font-size: 12px; }
  .meta span { color: #686c75; display: block; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
  th, td { border: 1px solid #e0e1e6; padding: 8px 10px; text-align: left; }
  th { background: #f3f4f6; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #444; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .sku { font-size: 11px; color: #686c75; }
  .summary { width: 320px; margin-left: auto; border: 1px solid #e7e7eb; border-radius: 10px; padding: 12px 14px; }
  .srow { display: flex; justify-content: space-between; padding: 4px 0; }
  .stotal { border-top: 1px solid #d3d4da; margin-top: 6px; padding-top: 8px; font-size: 16px; font-weight: 800; }
  .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 44px; font-size: 12px; }
  .line { border-bottom: 1px solid #202124; height: 28px; margin-bottom: 6px; }
</style></head><body>
  <div class="top">
    <div>
      <div class="brand">${esc(brand)}</div>
      <div class="slogan">Sifat. Stil. Ishonch.</div>
      ${info?.phone ? `<div style="margin-top:6px;font-size:12px;">Tel: ${esc(info.phone)}</div>` : ""}
      ${info?.address ? `<div style="font-size:12px;color:#555;">${esc(info.address)}</div>` : ""}
    </div>
    <div style="text-align:right;">
      <div style="font-size:18px;font-weight:800;">SAVDO CHEKI / NAKLADNOY</div>
      <div style="font-size:14px;font-weight:700;color:#e51d2a;margin-top:4px;">${esc(sale.number)}</div>
      <div style="font-size:12px;color:#555;margin-top:2px;">${esc(when)}</div>
    </div>
  </div>
  <div class="meta">
    <div><span>Filial / Ombor</span><b>${esc(sale.warehouse_name)}</b></div>
    <div><span>Sotuvchi</span><b>${esc(sale.created_by_name)}</b></div>
    <div><span>Xaridor</span><b>${esc(sale.customer_name || "Ko'rsatilmagan")}</b></div>
    <div><span>Xaridor telefoni</span><b>${esc(sale.customer_phone || "—")}</b></div>
  </div>
  <table>
    <thead><tr><th style="width:36px;">№</th><th>Mahsulot nomi</th><th class="num">Miqdor</th><th class="num">Narxi</th><th class="num">Summa</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="summary">
    ${Number(sale.discount) > 0 ? `<div class="srow"><span>Mahsulotlar summasi:</span><span>${esc(formatMoney(sale.subtotal))}</span></div><div class="srow"><span>Chegirma:</span><span>−${esc(formatMoney(sale.discount))}</span></div>` : ""}
    ${Number(sale.service_fee) > 0 ? `<div class="srow"><span>Yetkazib berish:</span><span>${esc(formatMoney(sale.service_fee))}</span></div>` : ""}
    <div class="srow stotal"><span>JAMI TO'LOV:</span><span>${esc(formatMoney(sale.total))}</span></div>
    <div class="srow"><span>To'langan:</span><b>${esc(formatMoney(sale.paid))}</b></div>
    ${activePayments.map((p) => `<div class="srow" style="font-size:12px;color:#555;"><span>• ${esc(methods[p.method])}</span><span>${esc(formatMoney(p.amount))}</span></div>`).join("")}
    ${Number(sale.debt) > 0 ? `<div class="srow" style="color:#b3261e;font-weight:700;"><span>Qolgan qarz:</span><span>${esc(formatMoney(sale.debt))}</span></div>` : ""}
  </div>
  <div class="signs">
    <div><div class="line"></div>Topshirdi: <b>${esc(sale.created_by_name)}</b></div>
    <div><div class="line"></div>Qabul qildi: <b>${esc(sale.customer_name || "Xaridor")}</b></div>
  </div>
</body></html>`;
}

interface NativeWindows {
  EverestAndroid?: { printHtml?: (html: string, jobName: string) => void };
  everestDesktop?: { printHtml?: (html: string) => Promise<boolean> };
}

function printHtml(html: string, jobName: string) {
  const win = window as unknown as NativeWindows;
  if (win.EverestAndroid?.printHtml) {
    win.EverestAndroid.printHtml(html, jobName);
    return;
  }
  if (win.everestDesktop?.printHtml) {
    void win.everestDesktop.printHtml(html);
    return;
  }
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1500);
  };
}

export function ReceiptModal({ sale, onClose }: { sale: SaleDetail; onClose: () => void }) {
  const [format, setFormat] = useState<Format>("thermal");
  const info = useQuery({ queryKey: ["store-info"], queryFn: () => api<StoreInfo>("store/info/"), staleTime: 300_000 });
  const activePayments = sale.payments.filter((p) => !p.reversed_at);

  return (
    <Modal title={`Savdo cheki — ${sale.number}`} onClose={onClose}>
      <div className="space-y-4">
        {/* Format tanlash */}
        <div className="grid grid-cols-2 gap-2 rounded-full border border-line bg-canvas p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setFormat("thermal")}
            className={`flex min-h-9 items-center justify-center gap-1.5 rounded-full transition-colors ${format === "thermal" ? "bg-brand text-white shadow-xs" : "text-muted hover:text-ink"}`}
          >
            <ReceiptText size={15} aria-hidden /> Kassa cheki (80mm)
          </button>
          <button
            type="button"
            onClick={() => setFormat("a4")}
            className={`flex min-h-9 items-center justify-center gap-1.5 rounded-full transition-colors ${format === "a4" ? "bg-brand text-white shadow-xs" : "text-muted hover:text-ink"}`}
          >
            <FileText size={15} aria-hidden /> A4 Nakladnoy
          </button>
        </div>

        {/* Chek jonli ko'rinishi */}
        <div className={`mx-auto rounded-card border border-line bg-white p-5 text-[#202124] shadow-sm ${format === "thermal" ? "max-w-xs text-xs" : "text-sm"}`}>
          <div className={format === "thermal" ? "text-center" : "flex items-start justify-between border-b-2 border-[#e51d2a] pb-3"}>
            <div>
              <b className="block text-base font-extrabold tracking-wide uppercase">{company} MEBEL</b>
              <span className="text-[0.6875rem] font-semibold text-[#686c75]">Sifat. Stil. Ishonch.</span>
              {info.data?.phone && <span className="block text-[0.7rem] text-[#686c75]">{info.data.phone}</span>}
            </div>
            {format === "a4" && (
              <div className="text-right">
                <b className="block text-sm font-extrabold text-[#e51d2a]">{sale.number}</b>
                <span className="text-xs text-[#686c75] tabular-nums">{formatDateTime(sale.completed_at ?? sale.created_at)}</span>
              </div>
            )}
          </div>

          <div className="my-3 space-y-1 border-y border-dashed border-[#c8cad0] py-2.5 text-xs">
            <div className="flex justify-between gap-2"><span className="text-[#686c75]">Raqam:</span><b className="tabular-nums">{sale.number}</b></div>
            <div className="flex justify-between gap-2"><span className="text-[#686c75]">Sana:</span><span className="tabular-nums">{formatDateTime(sale.completed_at ?? sale.created_at)}</span></div>
            <div className="flex justify-between gap-2"><span className="text-[#686c75]">Do&apos;kon:</span><span>{sale.warehouse_name}</span></div>
            <div className="flex justify-between gap-2"><span className="text-[#686c75]">Sotuvchi:</span><span>{sale.created_by_name}</span></div>
            {sale.customer_name && <div className="flex justify-between gap-2"><span className="text-[#686c75]">Xaridor:</span><b>{sale.customer_name}</b></div>}
          </div>

          <ul className="space-y-2">
            {sale.items.map((item, idx) => (
              <li key={item.id} className="space-y-0.5">
                <span className="block font-bold">{idx + 1}. {item.variant_name}</span>
                <div className="flex justify-between text-[#686c75] tabular-nums">
                  <span>{item.quantity} × {formatMoney(item.unit_price)}</span>
                  <b className="text-[#202124]">{formatMoney(item.total)}</b>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-3 space-y-1 border-t border-dashed border-[#c8cad0] pt-2.5 tabular-nums">
            {Number(sale.discount) > 0 && (
              <div className="flex justify-between text-[#686c75]"><span>Chegirma:</span><span>−{formatMoney(sale.discount)}</span></div>
            )}
            <div className="flex justify-between text-base font-extrabold"><span>JAMI:</span><span>{formatMoney(sale.total)}</span></div>
            {activePayments.map((p) => (
              <div key={p.id} className="flex justify-between text-xs text-[#686c75]">
                <span>{methods[p.method]}</span>
                <span>{formatMoney(p.amount)}</span>
              </div>
            ))}
            {Number(sale.debt) > 0 && (
              <div className="flex justify-between text-xs font-bold text-[#b3261e]">
                <span>Qolgan qarz:</span>
                <span>{formatMoney(sale.debt)}</span>
              </div>
            )}
          </div>
          <p className="mt-3 border-t border-dashed border-[#c8cad0] pt-2 text-center text-[0.7rem] text-[#686c75]">
            Xaridingiz uchun rahmat!
          </p>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" className="rounded-full" onClick={onClose}>Yopish</Button>
          <Button className="rounded-full px-6" onClick={() => printHtml(buildPrintHtml(sale, format, info.data), `Chek ${sale.number}`)}>
            <Printer size={16} aria-hidden /> Chop etish
          </Button>
        </div>
      </div>
    </Modal>
  );
}
