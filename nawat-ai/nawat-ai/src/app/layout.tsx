import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-code",
  display: "swap",
});

export const metadata: Metadata = {
  title: "نواة AI — منصتك الخاصة للذكاء الاصطناعي والبرمجة والصور",
  description:
    "منصة ذكاء اصطناعي شخصية متكاملة تجمع شات Claude، المساعد البرمجي الشبيه بـ Claude Code / Codex مع معاينة حية، واستوديو صور Nano Banana 2.1.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#12100e",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" className={`${plexArabic.variable} ${jetbrainsMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
