import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import type { ReactNode } from "react";

import { TelegramBridge } from "@/features/telegram/bridge";
import { themeScript } from "@/features/theme/theme";
import { company } from "@/lib/format";

import "./globals.css";

const manrope = Manrope({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-manrope" });

export const viewport: Viewport = { themeColor: "#ffffff", viewportFit: "cover" };

export const metadata: Metadata = {
  title: { default: `${company} Mebel`, template: `%s | ${company}` },
  description: "Sifat. Stil. Ishonch. Ofis va uy uchun zamonaviy mebellar.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="uz" data-theme="light" className={manrope.variable} suppressHydrationWarning>
      <body className="min-h-dvh font-sans antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <TelegramBridge />
        {children}
      </body>
    </html>
  );
}
