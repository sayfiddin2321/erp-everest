import { ArrowRight, Compass } from "lucide-react";
import Link from "next/link";

import { linkButton, linkSecondary } from "@/features/store/styles";

export default function NotFound() {
  return (
    <div className="glass mx-auto my-8 grid max-w-xl justify-items-center rounded-panel p-10 text-center sm:p-14">
      <span className="grid size-16 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Compass size={30} aria-hidden />
      </span>
      <p className="mt-4 text-xs font-extrabold tracking-widest text-accent uppercase">Xato 404</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Sahifa topilmadi</h1>
      <p className="mt-2 text-sm text-muted">Mahsulot sotuvdan olingan yoki kiritilgan havola noto&apos;g&apos;ri bo&apos;lishi mumkin.</p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link href="/katalog" className={linkButton}>
          Katalogga o&apos;tish <ArrowRight size={17} aria-hidden />
        </Link>
        <Link href="/" className={linkSecondary}>Bosh sahifa</Link>
      </div>
    </div>
  );
}
