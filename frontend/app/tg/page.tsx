import type { Metadata } from "next";

import { MiniApp } from "@/features/telegram/mini-app";

export const metadata: Metadata = { title: "Telegram", robots: { index: false, follow: false } };

export default function Page() {
  return <MiniApp />;
}
