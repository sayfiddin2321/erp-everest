import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import type { ReactNode } from "react";

import { TelegramBridge } from "@/features/telegram/bridge";
import { themeScript } from "@/features/theme/theme";
import { company } from "@/lib/format";

import "./globals.css";

const manrope = Manrope({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-manrope" });

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121315" },
  ],
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: { default: `${company} Mebel`, template: `%s | ${company}` },
  description: "Sifat. Stil. Ishonch. Ofis va uy uchun zamonaviy mebellar.",
  applicationName: `${company} ERP`,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: `${company} ERP`,
    statusBarStyle: "black-translucent",
  },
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
