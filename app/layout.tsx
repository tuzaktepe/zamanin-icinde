import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zamanın İçinde — Mobil Önizleme",
  description: "Önemli tarihleri, doğum günlerini ve resmî tatilleri takip eden mobil uygulama önizlemesi.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.png", shortcut: "/favicon.png", apple: "/apple-touch-icon.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="tr" suppressHydrationWarning><body>{children}</body></html>;
}
