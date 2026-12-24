"use client";

import { AlertTriangle, RotateCw } from "lucide-react";

import { Button } from "@/components/ui";

export default function StoreError({ reset, retry }: { reset?: () => void; retry?: () => void }) {
  const act = reset ?? retry ?? (() => window.location.reload());
  return (
    <div role="alert" className="glass mx-auto my-8 grid max-w-xl justify-items-center rounded-panel p-10 text-center sm:p-14">
      <span className="grid size-16 place-items-center rounded-2xl bg-danger-soft text-danger">
        <AlertTriangle size={28} aria-hidden />
      </span>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight">Sahifa ochilmadi</h1>
      <p className="mt-2 mb-6 text-sm text-muted">Serverda vaqtinchalik nosozlik yuz berdi. Birozdan so&apos;ng qayta urinib ko&apos;ring.</p>
      <Button className="rounded-full px-6" onClick={() => act()}>
        <RotateCw size={16} aria-hidden /> Qayta urinish
      </Button>
    </div>
  );
}
