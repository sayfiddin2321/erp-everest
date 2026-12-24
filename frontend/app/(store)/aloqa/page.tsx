import { Clock, MapPin, Phone, Send } from "lucide-react";
import type { Metadata } from "next";

import { phoneHref, TextPage } from "@/features/store/parts";
import { getInfo } from "@/lib/store";

export const metadata: Metadata = { title: "Aloqa", alternates: { canonical: "/aloqa" } };

export default async function Page() {
  const info = await getInfo();
  const known = info.phone || info.address || info.work_hours || info.telegram || info.instagram;

  return (
    <TextPage title="Aloqa">
      {known ? (
        <div className="grid gap-3.5 sm:grid-cols-2">
          {info.phone && (
            <a href={phoneHref(info.phone)} className="group flex items-start gap-3.5 rounded-card border border-line bg-canvas/65 p-4 transition-colors hover:border-brand">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"><Phone size={19} aria-hidden /></span>
              <div>
                <span className="block text-xs font-bold text-muted uppercase">Telefon</span>
                <b className="mt-0.5 block text-lg font-extrabold text-ink tabular-nums group-hover:text-accent">{info.phone}</b>
              </div>
            </a>
          )}
          {info.work_hours && (
            <div className="flex items-start gap-3.5 rounded-card border border-line bg-canvas/65 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"><Clock size={19} aria-hidden /></span>
              <div>
                <span className="block text-xs font-bold text-muted uppercase">Ish vaqti</span>
                <b className="mt-0.5 block text-sm font-bold text-ink">{info.work_hours}</b>
              </div>
            </div>
          )}
          {info.address && (
            <div className="flex items-start gap-3.5 rounded-card border border-line bg-canvas/65 p-4 sm:col-span-2">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"><MapPin size={19} aria-hidden /></span>
              <div>
                <span className="block text-xs font-bold text-muted uppercase">Asosiy manzil</span>
                <b className="mt-0.5 block text-sm font-bold text-ink">{info.address}</b>
              </div>
            </div>
          )}
          {(info.telegram || info.instagram) && (
            <div className="flex flex-wrap items-center gap-2.5 sm:col-span-2">
              {info.telegram && (
                <a href={info.telegram} rel="noopener" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-brand-press">
                  <Send size={15} aria-hidden /> Telegram
                </a>
              )}
              {info.instagram && (
                <a href={info.instagram} rel="noopener" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-canvas px-5 text-sm font-bold text-ink transition-colors hover:border-edge hover:bg-subtle">
                  Instagram
                </a>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted">Aloqa ma&apos;lumotlari tez orada qo&apos;shiladi.</p>
      )}

      {info.branches.length > 0 && (
        <section>
          <h2 className="mb-3.5 text-lg font-extrabold">Filiallarimiz</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {info.branches.map((branch) => (
              <li key={branch.id} className="flex items-start gap-3.5 rounded-card border border-line bg-canvas/65 p-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                  <MapPin size={18} aria-hidden />
                </span>
                <div className="min-w-0">
                  <b className="block text-sm font-extrabold">{branch.name}</b>
                  {branch.address && <span className="mt-0.5 block text-xs text-muted">{branch.address}</span>}
                  {branch.phone && (
                    <a href={phoneHref(branch.phone)} className="mt-1.5 inline-block text-xs font-bold text-accent tabular-nums hover:text-accent-deep">
                      {branch.phone}
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </TextPage>
  );
}
